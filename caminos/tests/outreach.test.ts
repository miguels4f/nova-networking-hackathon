import { describe, expect, it, vi } from "vitest";
import { RequestRefused, ScheduleError, type MentorContact } from "../../pool/src/index";
import type { Db } from "../../pool/src/db";
import { checkDraft, signDraft } from "../src/auth";
import { MailError } from "../src/mail";
import { approveSchedule, introDryRun, reportNoShow, requestIntro, seekerUpdatesView, type OutreachDeps } from "../src/outreach";

// Fakes for everything outside the module: no database, no relay. The addresses and names below are invented.
const db = {} as Db;
const MENTOR_EMAIL = "lucia.mentora@example.com";
const SEEKER_EMAIL = "pepe.buscador@example.com";
const contact = (c: Partial<MentorContact> = {}): MentorContact => ({
  email: MENTOR_EMAIL, firstName: "Lucía", sources: ["kit"], novaSource: false, optedOut: false, firstTime: false, contactOrigin: "We have your email from the survey.", ...c,
});

function fakes(over: Partial<OutreachDeps> = {}) {
  const log = vi.fn();
  const events: { type: string; personId?: string | null; data?: unknown }[] = [];
  const deps = {
    recordRequest: vi.fn(async () => "r_1"),
    mentorContact: vi.fn(async () => contact()),
    requestLink: vi.fn(async (_db: Db, id: string, a: string) => `https://app.test/mentor/r/tok-${id}?a=${a}`),
    mentorLink: vi.fn(async () => "https://app.test/mentor/tok-m"),
    stopLink: vi.fn(async (_db: Db, id: string) => `https://app.test/mentor/r/tok-${id}/optout`),
    meetingLink: vi.fn(async (_db: Db, id: string) => `https://app.test/reunion/tok-${id}`),
    seekerUpdates: vi.fn(async () => []),
    scheduleRequest: vi.fn(async () => ({ requestId: "r_1", mentorId: "m1", scheduledFor: "2026-12-13T15:00:00.000Z", already: false })),
    recordNoShow: vi.fn(async () => ({ ok: true, recorded: true })),
    logEvent: vi.fn(async (_db: Db, type: string, e: { personId?: string | null; data?: unknown } = {}) => { events.push({ type, ...e }); }),
    sendMail: vi.fn(async () => ({ sent: 1, dryRun: 0 })),
    log,
    ...over,
  } as unknown as OutreachDeps & Record<keyof OutreachDeps, any>; // any: the tests read .mock off the fakes
  return { deps, log, events };
}
const logged = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map((c) => String(c[0])).join("\n");

const PIC = "https://lh3.googleusercontent.com/a/ACg8ocJ_x=s96-c";
const seekerCard = { firstName: "Pepe", picture: PIC, line: "Gestor de banca · Madrid", studies: "Grado en ADE", destination: "Tecnología" };
const ask = {
  seekerId: "g-1", mentorId: "m1", subject: "Pepe, from gestor to tecnología: a 30-minute chat?", intro: "I'm the Routes agent, an AI assistant. Pepe would like to talk to you.",
  why: "I'm writing to you because you started as gestor.", ask: "Could you spare 30 minutes?", seeker: seekerCard, cited: [{ text: "Started as a gestor", field: "stages", value: "Gestor" }] };

describe("requestIntro", () => {
  it.each([
    ["unknown_mentor", "unavailable"], ["opted_out", "unavailable"], ["at_cap", "unavailable"], ["already_asked", "already_asked"], ["seeker_cap", "seeker_cap"],
  ] as const)("maps the refusal %s to %s and sends nothing", async (why, reason) => {
    const { deps } = fakes({ recordRequest: vi.fn(async () => { throw new RequestRefused(why); }) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: false, reason });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(deps.mentorContact).not.toHaveBeenCalled();
  });

  it("records the message and the cited reasons, then mails the mentor once with the answer links", async () => {
    const { deps, events } = fakes({ mentorContact: vi.fn(async () => contact({ firstTime: true })) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
    expect(deps.recordRequest).toHaveBeenCalledWith(db, { seekerId: "g-1", mentorId: "m1", message: [ask.subject, ask.intro, ask.why, ask.ask].join("\n\n"), cited: ask.cited });
    expect(deps.sendMail).toHaveBeenCalledTimes(1);
    const mail = deps.sendMail.mock.calls[0][0] as { to: string[]; tag: string; subject: string; text: string };
    expect(mail.to).toEqual([MENTOR_EMAIL]);
    expect(mail.tag).toBe("intro");
    expect(mail.subject).toBe(ask.subject);
    expect(mail.text).toContain("?a=accept");
    expect(mail.text).toContain("?a=decline");
    expect(mail.text).toContain("https://app.test/mentor/tok-m"); // first time: the onboarding link
    expect(mail.text).toContain("/optout");
    // The card goes to the mail: the seeker's first name and photo, as the seeker saw them in the chat.
    const html = (deps.sendMail.mock.calls[0][0] as { html: string }).html;
    expect(html).toContain(`<img src="${PIC}"`);
    expect(html).toContain("Wants to move into Tecnología");
    expect(mail.text).toContain("Pepe\nGestor de banca · Madrid\nGrado en ADE");
    expect(events).toEqual([{ type: "mail_sent", personId: "m1", data: { requestId: "r_1" } }]);
  });

  it("does not add the onboarding link for a mentor who is already ready", async () => {
    const { deps } = fakes();
    await requestIntro(db, ask, deps);
    expect(deps.mentorLink).not.toHaveBeenCalled();
  });

  it("a Nova source is never emailed, and the request still counts", async () => {
    const { deps, log, events } = fakes({ mentorContact: vi.fn(async () => contact({ novaSource: true, sources: ["nova"] })) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(logged(log)).toBe("[mail] not sent (intro): Nova profiles are never emailed during the hackathon");
    expect(events).toEqual([{ type: "mail_skipped", personId: "m1", data: { requestId: "r_1" } }]);
  });

  it.each([["no address", { email: null }], ["opted out", { optedOut: true }]])("%s: not sent, answer unchanged", async (_, c) => {
    const { deps, log, events } = fakes({ mentorContact: vi.fn(async () => contact(c)) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(logged(log)).toBe("[mail] not sent (intro): no reachable address");
    expect(events.map((e) => e.type)).toEqual(["mail_skipped"]);
  });

  it("a dry run is recorded as such and answers ok", async () => {
    const { deps, events } = fakes({ sendMail: vi.fn(async () => ({ sent: 0, dryRun: 1 })) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
    expect(events.map((e) => e.type)).toEqual(["mail_dry_run"]);
  });

  it("a mail failure, or any failure after the request was recorded, still answers ok and logs only a code", async () => {
    for (const boom of [new MailError("relay_unreachable"), new Error(`down: ${MENTOR_EMAIL}`)]) {
      const { deps, log, events } = fakes({ sendMail: vi.fn(async () => { throw boom; }) } as Partial<OutreachDeps>);
      expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
      expect(events.map((e) => e.type)).toEqual(["mail_failed"]);
      expect(logged(log)).not.toContain(MENTOR_EMAIL);
    }
    const { deps, log } = fakes({ mentorContact: vi.fn(async () => { throw Object.assign(new Error(`lookup ${MENTOR_EMAIL}`), { code: "ETIMEDOUT" }); }) } as Partial<OutreachDeps>);
    expect(await requestIntro(db, ask, deps)).toEqual({ ok: true, requestId: "r_1" });
    expect(logged(log)).toBe("[mail] not delivered (intro): ETIMEDOUT");
  });

  it("an unexpected error before the request exists is not hidden", async () => {
    const { deps } = fakes({ recordRequest: vi.fn(async () => { throw new Error("db down"); }) } as Partial<OutreachDeps>);
    await expect(requestIntro(db, ask, deps)).rejects.toThrow("db down");
  });

  it("puts no name or address in a log line or an event", async () => {
    const { deps, log, events } = fakes({ sendMail: vi.fn(async () => { throw new MailError("relay_rejected"); }) } as Partial<OutreachDeps>);
    await requestIntro(db, ask, deps);
    const all = logged(log) + JSON.stringify(events);
    expect(all).not.toContain(MENTOR_EMAIL);
    expect(all).not.toContain("Lucía");
    // Nor the seeker's name or picture.
    expect(all).not.toContain("Pepe");
    expect(all).not.toContain("googleusercontent");
    expect(JSON.stringify(deps.recordRequest.mock.calls)).not.toContain(PIC); // the pool keeps the text, not the picture URL
  });
});

describe("introDryRun", () => {
  const kitIds = new Set(["R001", "R002"]);
  it("is a dry run for a kit mentor or without a database: it logs the line, and the route answers ok", () => {
    for (const a of [{ mentorId: "R001", hasDatabase: true }, { mentorId: "p_abc", hasDatabase: false }, { mentorId: "R002", hasDatabase: false }]) {
      const log = vi.fn();
      expect(introDryRun({ ...a, kitIds }, log)).toBe(true);
      expect(log.mock.calls).toEqual([["[mail] dry run (intro): kit mentor or no database, nothing recorded"]]);
    }
  });
  it("is not one for a pool mentor with a database", () => {
    const log = vi.fn();
    expect(introDryRun({ mentorId: "p_abc", hasDatabase: true, kitIds }, log)).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });
});

// The times the pool adds to every update (for the notifications); null when it did not happen.
const T0 = { answeredAt: null, scheduledAt: null, cancelledAt: null, mentorConfirmedAt: null };

describe("seekerUpdatesView", () => {
  it("passes through only what seekerUpdates returns, with the first name and the link once scheduled", async () => {
    const updates = [
      { requestId: "r_1", mentorId: "m1", slots: ["2026-12-13T10:00:00.000Z", "2026-12-13T11:00:00.000Z"], scheduledFor: null, cancelledBy: null, ...T0, answeredAt: "2026-12-12" },
      { requestId: "r_2", mentorId: "m2", slots: [], scheduledFor: "2026-12-13T15:00:00.000Z", cancelledBy: null, ...T0, scheduledAt: "2026-12-12T09:00:00.000Z", mentorConfirmedAt: "2026-12-12T20:00:00.000Z" },
    ];
    const { deps } = fakes({ seekerUpdates: vi.fn(async () => updates), mentorContact: vi.fn(async (_db: Db, id: string) => contact({ firstName: id === "m1" ? "Lucía" : null })) } as Partial<OutreachDeps>);
    const view = await seekerUpdatesView(db, "g-1", deps);
    expect(view).toEqual([
      { requestId: "r_1", mentorFirstName: "Lucía", slots: updates[0].slots, proposal: updates[0].slots[0], scheduledFor: null, meetingUrl: null, cancelledBy: null, ...T0, answeredAt: "2026-12-12" },
      { requestId: "r_2", mentorFirstName: null, slots: [], proposal: null, scheduledFor: updates[1].scheduledFor, meetingUrl: "https://app.test/reunion/tok-r_2", cancelledBy: null, ...T0, scheduledAt: "2026-12-12T09:00:00.000Z", mentorConfirmedAt: "2026-12-12T20:00:00.000Z" },
    ]);
    expect(deps.meetingLink).toHaveBeenCalledTimes(1);
    for (const v of view) expect(Object.keys(v).sort()).toEqual(["answeredAt", "cancelledAt", "cancelledBy", "meetingUrl", "mentorConfirmedAt", "mentorFirstName", "proposal", "requestId", "scheduledAt", "scheduledFor", "slots"]);
  });

  it("keeps a cancelled call in the list with who cancelled it, and no time, slots or meeting link", async () => {
    const updates = [{ requestId: "r_1", mentorId: "m1", slots: ["2026-12-13T10:00:00.000Z"], scheduledFor: "2026-12-13T15:00:00.000Z", cancelledBy: "mentor" as const, ...T0, scheduledAt: "2026-12-10T09:00:00.000Z", cancelledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-12T08:00:00.000Z" }];
    const { deps } = fakes({ seekerUpdates: vi.fn(async () => updates) } as Partial<OutreachDeps>);
    expect(await seekerUpdatesView(db, "g-1", deps)).toEqual([
      { requestId: "r_1", mentorFirstName: "Lucía", slots: [], proposal: null, scheduledFor: null, meetingUrl: null, cancelledBy: "mentor", ...T0, scheduledAt: "2026-12-10T09:00:00.000Z", cancelledAt: "2026-12-12T10:00:00.000Z" },
    ]);
    expect(deps.meetingLink).not.toHaveBeenCalled();
  });

  it("returns nothing when there is nothing accepted, and never a Nova profile's name", async () => {
    const empty = fakes();
    expect(await seekerUpdatesView(db, "g-1", empty.deps)).toEqual([]);
    const nova = fakes({ seekerUpdates: vi.fn(async () => [{ requestId: "r_1", mentorId: "m1", slots: ["2026-12-13T10:00:00.000Z"], scheduledFor: null, cancelledBy: null, ...T0 }]), mentorContact: vi.fn(async () => contact({ novaSource: true })) } as Partial<OutreachDeps>);
    expect((await seekerUpdatesView(db, "g-1", nova.deps))[0].mentorFirstName).toBeNull();
  });
});

describe("approveSchedule", () => {
  const a = { seekerId: "g-1", requestId: "r_1", when: "2026-12-13T15:00:00.000Z", seekerContact: { email: SEEKER_EMAIL, firstName: "Pepe" } };

  it("mails TWO emails, each to exactly one person, with the date, the meeting link and the other one as reply-to", async () => {
    const { deps, events } = fakes();
    expect(await approveSchedule(db, a, deps)).toEqual({ ok: true, scheduledFor: "2026-12-13T15:00:00.000Z", meetingUrl: "https://app.test/reunion/tok-r_1" });
    expect(deps.sendMail).toHaveBeenCalledTimes(2);
    type Sent = { to: string[]; tag: string; text: string; html: string; replyTo?: string };
    const [toMentor, toSeeker] = deps.sendMail.mock.calls.map((c: unknown[]) => c[0] as Sent);
    expect(toMentor.to).toEqual([MENTOR_EMAIL]);
    expect(toMentor.replyTo).toBe(SEEKER_EMAIL);
    expect(toSeeker.to).toEqual([SEEKER_EMAIL]);
    expect(toSeeker.replyTo).toBe(MENTOR_EMAIL);
    for (const m of [toMentor, toSeeker]) {
      expect(m.tag).toBe("schedule");
      expect(m.text).toContain("https://app.test/reunion/tok-r_1");
      expect(m.text).toContain("Your 30-minute chat now has a date");
    }
    // Each copy names the other person. Neither carries a mentor token: the mentor's reply goes to the seeker quoting it.
    expect(toMentor.text).toContain("it will reach Pepe");
    expect(toMentor.text).not.toContain("/mentor/");
    expect(toMentor.html).not.toContain("/mentor/");
    expect(toMentor.text.startsWith("Routes\n\nHello Lucía,")).toBe(true);
    expect(toSeeker.text.startsWith("Routes\n\nHello Pepe,")).toBe(true);
    expect(toSeeker.text).toContain("it will reach Lucía");
    // The seeker never gets a mentor token: no /mentor/ url, no stop link, in text or html.
    expect(toSeeker.text).not.toContain("/mentor/");
    expect(toSeeker.html).not.toContain("/mentor/");
    expect(toSeeker.text).not.toContain("/optout");
    expect(toSeeker.html).not.toContain("/optout");
    expect(deps.stopLink).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: "mail_sent", personId: "m1", data: { requestId: "r_1" } }, { type: "mail_sent", personId: "m1", data: { requestId: "r_1" } }]);
  });

  it("a failure of one mail does not stop the other, and the log has codes only", async () => {
    let n = 0;
    const { deps, log, events } = fakes({ sendMail: vi.fn(async () => { if (n++ === 0) throw new MailError("relay_http_500"); return { sent: 1, dryRun: 0 }; }) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, a, deps)).toMatchObject({ ok: true });
    expect(deps.sendMail).toHaveBeenCalledTimes(2);
    expect((deps.sendMail.mock.calls[1][0] as { to: string[] }).to).toEqual([SEEKER_EMAIL]);
    expect(logged(log)).toBe("[mail] not delivered (schedule): relay_http_500");
    expect(events.map((e) => e.type)).toEqual(["mail_failed", "mail_sent"]);
    // The same when something before the mentor's send throws (the meeting link lookup is shared, so use the mentor's
    // contact lookup): the seeker's copy still goes and the log has the code only.
    const broken = fakes({ mentorContact: vi.fn(async () => { throw Object.assign(new Error(`lookup ${MENTOR_EMAIL}`), { code: "ETIMEDOUT" }); }) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, a, broken.deps)).toMatchObject({ ok: true });
    expect((broken.deps.sendMail.mock.calls[0][0] as { to: string[] }).to).toEqual([SEEKER_EMAIL]);
    expect(logged(broken.log)).toBe("[mail] not delivered (schedule): ETIMEDOUT");
    expect(logged(broken.log)).not.toContain(MENTOR_EMAIL);
  });

  it("does not mail again for a slot that was already approved", async () => {
    const { deps } = fakes({ scheduleRequest: vi.fn(async () => ({ requestId: "r_1", mentorId: "m1", scheduledFor: a.when, already: true })) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, a, deps)).toEqual({ ok: true, scheduledFor: a.when, meetingUrl: "https://app.test/reunion/tok-r_1" });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(deps.mentorContact).not.toHaveBeenCalled();
  });

  it.each(["not_found", "unavailable", "already_scheduled", "bad_slot", "seeker_cap"] as const)("a refusal (%s) comes back as its code and sends nothing", async (code) => {
    const { deps } = fakes({ scheduleRequest: vi.fn(async () => { throw new ScheduleError(code); }) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, a, deps)).toEqual({ ok: false, reason: code });
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it("leaves out a mentor who cannot be emailed and a seeker without an address", async () => {
    const nova = fakes({ mentorContact: vi.fn(async () => contact({ novaSource: true })) } as Partial<OutreachDeps>);
    await approveSchedule(db, a, nova.deps);
    expect(nova.deps.sendMail).toHaveBeenCalledTimes(1);
    const novaMail = nova.deps.sendMail.mock.calls[0][0] as { to: string[]; text: string; replyTo?: string };
    expect(novaMail.to).toEqual([SEEKER_EMAIL]);
    expect(novaMail.replyTo).toBeUndefined(); // nobody to reply to
    expect(novaMail.text).not.toContain("Lucía");
    expect(novaMail.text).not.toContain("responde a este email");
    expect(nova.deps.stopLink).not.toHaveBeenCalled();

    const demo = fakes();
    await approveSchedule(db, { ...a, seekerContact: undefined }, demo.deps);
    expect(demo.deps.sendMail).toHaveBeenCalledTimes(1);
    const demoMail = demo.deps.sendMail.mock.calls[0][0] as { to: string[]; text: string; replyTo?: string };
    expect(demoMail.to).toEqual([MENTOR_EMAIL]);
    expect(demoMail.replyTo).toBeUndefined();
    expect(demoMail.text).not.toContain("responde a este email");
    expect(demoMail.text).not.toContain("/mentor/"); // schedule mails never carry a mentor link

    const optedOut = fakes({ mentorContact: vi.fn(async () => contact({ optedOut: true })) } as Partial<OutreachDeps>);
    await approveSchedule(db, a, optedOut.deps);
    expect((optedOut.deps.sendMail.mock.calls.map((c: unknown[]) => (c[0] as { to: string[] }).to))).toEqual([[SEEKER_EMAIL]]);

    const nobody = fakes({ mentorContact: vi.fn(async () => contact({ email: null })) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, { ...a, seekerContact: null }, nobody.deps)).toMatchObject({ ok: true });
    expect(nobody.deps.sendMail).not.toHaveBeenCalled();
    expect(nobody.events.map((e) => e.type)).toEqual(["mail_skipped"]);
  });

  it("a mail failure is logged by code and the approval still succeeds", async () => {
    const { deps, log, events } = fakes({ sendMail: vi.fn(async () => { throw new MailError("relay_http_500"); }) } as Partial<OutreachDeps>);
    expect(await approveSchedule(db, a, deps)).toMatchObject({ ok: true });
    expect(logged(log)).toBe("[mail] not delivered (schedule): relay_http_500\n[mail] not delivered (schedule): relay_http_500");
    expect(events.map((e) => e.type)).toEqual(["mail_failed", "mail_failed"]);
  });
});

describe("signDraft and checkDraft", () => {
  const parts = ["g-1", "m1", "Subject", "Hello,\n\nText above", "Text below", JSON.stringify([{ text: "t", field: "f", value: "v" }])];

  it("accept the same parts and reject a changed one", () => {
    const sig = signDraft(parts);
    expect(checkDraft(parts, sig)).toBe(true);
    for (let i = 0; i < parts.length; i++) expect(checkDraft(parts.map((p, j) => (j === i ? p + " " : p)), sig)).toBe(false);
    expect(checkDraft(parts.map((p, j) => (j === 3 ? "Hello,\n\nOther text" : p)), sig)).toBe(false);
  });

  it("do not confuse where one part ends and the next starts", () => {
    expect(signDraft(["ab", "c"])).not.toBe(signDraft(["a", "bc"]));
  });

  it("reject a missing, malformed or foreign signature", () => {
    expect(checkDraft(parts, undefined)).toBe(false);
    expect(checkDraft(parts, "")).toBe(false);
    expect(checkDraft(parts, 42)).toBe(false);
    expect(checkDraft(parts, signDraft(parts).slice(1))).toBe(false);
    expect(checkDraft([...parts.slice(0, 5), undefined as unknown as string], signDraft(parts))).toBe(false);
  });
});

describe("reportNoShow", () => {
  it("hands the seeker's answer to the pool as it came, and returns the pool's verdict", async () => {
    const { deps } = fakes();
    expect(await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: false }, deps)).toEqual({ ok: true, recorded: true });
    expect(deps.recordNoShow).toHaveBeenCalledWith(db, { seekerId: "g-1", requestId: "r_1", joined: false });
    const no = fakes({ recordNoShow: vi.fn(async () => ({ ok: false, reason: "too_early" })) } as unknown as Partial<OutreachDeps>);
    expect(await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: true }, no.deps)).toEqual({ ok: false, reason: "too_early" });
    const joined = fakes({ recordNoShow: vi.fn(async () => ({ ok: true, recorded: false })) } as unknown as Partial<OutreachDeps>);
    expect(await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: true }, joined.deps)).toEqual({ ok: true, recorded: false });
    // what the pool says about a taken-back no or a call that evidently happened reaches the caller untouched
    const back = fakes({ recordNoShow: vi.fn(async () => ({ ok: true, recorded: false, withdrawn: true })) } as unknown as Partial<OutreachDeps>);
    expect(await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: true }, back.deps)).toEqual({ ok: true, recorded: false, withdrawn: true });
    const happened = fakes({ recordNoShow: vi.fn(async () => ({ ok: true, recorded: false, reason: "call_happened" })) } as unknown as Partial<OutreachDeps>);
    expect(await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: false }, happened.deps)).toEqual({ ok: true, recorded: false, reason: "call_happened" });
  });
  it("sends no mail and logs no event itself (the pool records the no-show)", async () => {
    const { deps, events, log } = fakes();
    await reportNoShow(db, { seekerId: "g-1", requestId: "r_1", joined: false }, deps);
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(events).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });
});
