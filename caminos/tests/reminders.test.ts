import { describe, expect, it, vi } from "vitest";
import type { MentorContact } from "../../pool/src/index";
import type { Db } from "../../pool/src/db";
import { MailError } from "../src/mail";
import { MAX_MAILS_PER_PASS, inSendingHours, onMeetingCancelled, reminderGate, runReminders, type ReminderDeps } from "../src/reminders";

// Fakes for everything outside the module: no database, no mail provider. Names and addresses are invented. The links carry
// a marker per token kind (R = request, M = mentor page, V = meeting, X = cancel, Y = attend) so the tests can see which one a mail holds.
const db = {} as Db;
const MENTOR_EMAIL = "lucia.mentora@example.com";
const SEEKER_EMAIL = "pepe.buscador@example.com";
const contact = (c: Partial<MentorContact> = {}): MentorContact => ({
  email: MENTOR_EMAIL, firstName: "Lucía", sources: ["kit"], novaSource: false, optedOut: false, firstTime: false, contactOrigin: "We have your email from the survey.", ...c,
});
const AT = new Date("2026-12-13T09:00:00.000Z");
const WHEN = "2026-12-14T09:30:00.000Z";

function fakes(over: Partial<Record<keyof ReminderDeps, unknown>> = {}) {
  const order: string[] = [];
  const log = vi.fn();
  const deps = {
    dueIntroReminders: vi.fn(async () => [{ requestId: "r_1", mentorId: "m1", seekerId: "g-1", subject: "Pepe, from gestor to tecnología: a 30-minute chat?", message: "x" }]),
    claimIntroReminder: vi.fn(async (_db: Db, id: string) => { order.push(`claim intro ${id}`); return true; }),
    dueMeetingReminders: vi.fn(async () => [{ requestId: "r_2", mentorId: "m1", seekerId: "g-1", scheduledFor: WHEN }]),
    claimMeetingReminder: vi.fn(async (_db: Db, id: string) => { order.push(`claim meeting ${id}`); return true; }),
    dueRefreshes: vi.fn(async () => [{ personId: "m1" }]),
    claimRefresh: vi.fn(async (_db: Db, id: string) => { order.push(`claim refresh ${id}`); return true; }),
    mentorContact: vi.fn(async () => contact()),
    personOptedOut: vi.fn(async () => false),
    getSeeker: vi.fn(async () => ({ contact: { email: SEEKER_EMAIL, firstName: "Pepe" } })),
    requestLink: vi.fn(async (_db: Db, id: string, a: string) => `https://app.test/mentor/r/TOKR-${id}?a=${a}`),
    mentorLink: vi.fn(async () => "https://app.test/mentor/TOKM"),
    stopLink: vi.fn(async (_db: Db, id: string) => `https://app.test/mentor/r/TOKR-${id}/optout`),
    meetingLink: vi.fn(async (_db: Db, id: string) => `https://app.test/reunion/TOKV-${id}`),
    cancelLink: vi.fn(async (_db: Db, id: string, side: string) => `https://app.test/mentor/x/TOKX-${side}-${id}`),
    attendLink: vi.fn(async (_db: Db, id: string, side: string) => `https://app.test/mentor/y/TOKY-${side}-${id}`),
    profileLink: vi.fn(async () => "https://app.test/mentor/TOKM/profile"),
    freshLink: vi.fn(async () => "https://app.test/mentor/TOKM/fresh"),
    sendMail: vi.fn(async (m: { tag: string; to: string[] }) => { order.push(`send ${m.tag} ${m.to[0]}`); return { sent: 1, dryRun: 0 }; }),
    log,
    ...over,
  } as unknown as ReminderDeps & Record<keyof ReminderDeps, any>; // any: the tests read .mock off the fakes
  return { deps, order, log };
}
type Sent = { to: string[]; subject: string; text: string; html: string; tag: string; replyTo?: string };
const sent = (deps: { sendMail: { mock: { calls: unknown[][] } } }) => deps.sendMail.mock.calls.map((c) => c[0] as Sent);
const logged = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map((c) => String(c[0])).join("\n");
/** Only the intro reminders due: the other lists empty. */
const only = (which: "intro" | "meeting" | "refresh") => ({
  ...(which !== "intro" ? { dueIntroReminders: vi.fn(async () => []) } : {}),
  ...(which !== "meeting" ? { dueMeetingReminders: vi.fn(async () => []) } : {}),
  ...(which !== "refresh" ? { dueRefreshes: vi.fn(async () => []) } : {}),
});

describe("runReminders: intro reminder", () => {
  it("claims first, then sends one reminder to the mentor with the same answer links, no reply-to", async () => {
    const { deps, order } = fakes(only("intro"));
    const counts = await runReminders(db, deps, AT);
    expect(counts).toEqual({ intro: 1, meeting: 0, refresh: 0, skipped: 0, failed: 0 });
    expect(order).toEqual(["claim intro r_1", `send intro_reminder ${MENTOR_EMAIL}`]);
    const [m] = sent(deps);
    expect(m.to).toEqual([MENTOR_EMAIL]);
    expect(m).not.toHaveProperty("replyTo");
    expect(m.subject).toBe("Reminder: Pepe, from gestor to tecnología: a 30-minute chat?");
    expect(m.text).toContain("on behalf of Pepe");
    expect(m.text).toContain("TOKR-r_1?a=accept");
    expect(m.text).toContain("TOKR-r_1?a=decline");
    expect(m.text).toContain("TOKR-r_1/optout");
    expect(m.text).not.toContain("TOKM"); // not the first time: no onboarding link
    expect(deps.dueIntroReminders).toHaveBeenCalledWith(db, AT);
  });

  it("adds the onboarding link only for a mentor at their first mail", async () => {
    const { deps } = fakes({ ...only("intro"), mentorContact: vi.fn(async () => contact({ firstTime: true })) });
    await runReminders(db, deps, AT);
    expect(sent(deps)[0].text).toContain("https://app.test/mentor/TOKM");
  });

  it("sends nothing when another run already claimed it", async () => {
    const { deps } = fakes({ ...only("intro"), claimIntroReminder: vi.fn(async () => false) });
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 0, skipped: 0, failed: 0 });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(deps.mentorContact).not.toHaveBeenCalled();
  });

  it.each([
    ["no address", { email: null }],
    ["opted out", { optedOut: true }],
    ["a Nova source", { novaSource: true, sources: ["nova"] }],
  ])("is skipped (and still claimed: only one try) for a mentor with %s", async (_why, c) => {
    const { deps, order } = fakes({ ...only("intro"), mentorContact: vi.fn(async () => contact(c as Partial<MentorContact>)) });
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 0, skipped: 1, failed: 0 });
    expect(order).toEqual(["claim intro r_1"]);
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it("asks personOptedOut right before sending: an opt-out that landed after the due list stops the mail", async () => {
    const { deps, order } = fakes({ ...only("intro"), personOptedOut: vi.fn(async () => true) });
    expect(await runReminders(db, deps, AT)).toMatchObject({ intro: 0, skipped: 1, failed: 0 });
    expect(deps.personOptedOut).toHaveBeenCalledWith(db, "m1");
    expect(order).toEqual(["claim intro r_1"]);
  });

  it("a failed send is logged by its code only, counted, and not retried; the next pass finds the claim taken", async () => {
    const claims = new Set<string>();
    const { deps, log } = fakes({
      ...only("intro"),
      claimIntroReminder: vi.fn(async (_db: Db, id: string) => (claims.has(id) ? false : (claims.add(id), true))),
      sendMail: vi.fn(async () => { throw new MailError("zeptomail_TM_4001", `rejected ${MENTOR_EMAIL}`); }),
    });
    expect(await runReminders(db, deps, AT)).toMatchObject({ intro: 0, failed: 1 });
    expect(deps.sendMail).toHaveBeenCalledTimes(1);
    expect(logged(log)).toContain("zeptomail_TM_4001");
    expect(logged(log)).not.toContain(MENTOR_EMAIL);
    expect(await runReminders(db, deps, AT)).toMatchObject({ intro: 0, failed: 0 });
    expect(deps.sendMail).toHaveBeenCalledTimes(1); // never again
  });

  it("without the seeker's stored contact the mail says 'someone'", async () => {
    const { deps } = fakes({ ...only("intro"), getSeeker: vi.fn(async () => ({})) });
    await runReminders(db, deps, AT);
    expect(sent(deps)[0].text).toContain("on behalf of someone");
  });
});

describe("runReminders: meeting reminder", () => {
  it("claims once, then sends TWO separate mails, each to one person, with no reply-to", async () => {
    const { deps, order } = fakes(only("meeting"));
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 2, refresh: 0, skipped: 0, failed: 0 });
    expect(order).toEqual(["claim meeting r_2", `send meeting_reminder ${MENTOR_EMAIL}`, `send meeting_reminder ${SEEKER_EMAIL}`]);
    const [mentor, seeker] = sent(deps);
    expect(mentor.to).toEqual([MENTOR_EMAIL]);
    expect(seeker.to).toEqual([SEEKER_EMAIL]);
    expect(mentor).not.toHaveProperty("replyTo");
    expect(seeker).not.toHaveProperty("replyTo");
    // The mentor's copy: their cancel link, the stop link, the meeting link, and the seeker's name.
    expect(mentor.text).toContain("TOKX-mentor-r_2");
    expect(mentor.text).toContain("TOKY-mentor-r_2"); // "I'll be there": the mentor's own attendance link
    expect(mentor.html).toContain("TOKY-mentor-r_2");
    expect(mentor.text).toContain("TOKR-r_2/optout");
    expect(mentor.text).toContain("TOKV-r_2");
    expect(mentor.text).toContain("chat with Pepe");
    // The seeker's copy: their own cancel link and the meeting link, never a mentor link or a stop link.
    expect(seeker.text).toContain("TOKX-seeker-r_2");
    expect(seeker.text).toContain("TOKY-seeker-r_2"); // their own attendance link, which confirms only their side
    expect(seeker.html).toContain("TOKY-seeker-r_2");
    expect(seeker.text).toContain("TOKV-r_2");
    expect(seeker.text).toContain("chat with Lucía");
    for (const part of ["TOKR", "TOKM", "/mentor/r/", "optout", "TOKX-mentor", "TOKY-mentor", MENTOR_EMAIL]) {
      expect(seeker.text).not.toContain(part);
      expect(seeker.html).not.toContain(part);
    }
    expect(deps.cancelLink).toHaveBeenCalledWith(db, "r_2", "mentor");
    expect(deps.cancelLink).toHaveBeenCalledWith(db, "r_2", "seeker");
    expect(deps.attendLink).toHaveBeenCalledWith(db, "r_2", "mentor");
    expect(deps.attendLink).toHaveBeenCalledWith(db, "r_2", "seeker");
    expect(deps.stopLink).toHaveBeenCalledTimes(1); // only for the mentor's copy
    expect(deps.mentorLink).not.toHaveBeenCalled();
    expect(deps.requestLink).not.toHaveBeenCalled();
  });

  it("sends nothing when the claim is lost", async () => {
    const { deps } = fakes({ ...only("meeting"), claimMeetingReminder: vi.fn(async () => false) });
    expect(await runReminders(db, deps, AT)).toMatchObject({ meeting: 0, skipped: 0 });
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it.each([["opted out", { optedOut: true }], ["a Nova source", { novaSource: true }], ["no address", { email: null }]])(
    "a mentor with %s is not written to, and the seeker is not reminded of that call either (logged by code, both mails counted as skipped)",
    async (_w, c) => {
      const { deps, log } = fakes({ ...only("meeting"), mentorContact: vi.fn(async () => contact(c as Partial<MentorContact>)) });
      expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 0, skipped: 2, failed: 0 });
      expect(deps.sendMail).not.toHaveBeenCalled();
      expect(logged(log)).toContain("meeting reminder skipped: mentor_unreachable");
      expect(logged(log)).not.toContain(MENTOR_EMAIL);
    },
  );

  it("a seeker without a stored address (a demo account) only skips their copy", async () => {
    const { deps } = fakes({ ...only("meeting"), getSeeker: vi.fn(async () => ({})) });
    expect(await runReminders(db, deps, AT)).toMatchObject({ meeting: 1, skipped: 1 });
    expect(sent(deps)[0].to).toEqual([MENTOR_EMAIL]);
  });

  it("one copy failing does not stop the other, and nothing is retried", async () => {
    const sendMail = vi.fn(async (m: { to: string[] }) => { if (m.to[0] === MENTOR_EMAIL) throw new MailError("relay_http_500"); return { sent: 1, dryRun: 0 }; });
    const { deps, log } = fakes({ ...only("meeting"), sendMail });
    expect(await runReminders(db, deps, AT)).toMatchObject({ meeting: 1, failed: 1 });
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(logged(log)).toContain("relay_http_500");
  });

  it("an opt-out that lands after the due list stops the mentor's copy and the seeker's too", async () => {
    const { deps, log } = fakes({ ...only("meeting"), personOptedOut: vi.fn(async () => true) });
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 0, skipped: 2, failed: 0 });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(logged(log)).toContain("mentor_unreachable");
  });
});

describe("runReminders: profile refresh", () => {
  it("claims with the clock, then sends the two links and the person's stop link, no reply-to", async () => {
    const { deps, order } = fakes(only("refresh"));
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 1, skipped: 0, failed: 0 });
    expect(order).toEqual(["claim refresh m1", `send refresh ${MENTOR_EMAIL}`]);
    expect(deps.claimRefresh).toHaveBeenCalledWith(db, "m1", AT);
    const [m] = sent(deps);
    expect(m).not.toHaveProperty("replyTo");
    expect(m.subject).toBe("Is your path still up to date?");
    expect(m.html).toContain('href="https://app.test/mentor/TOKM/profile"');
    expect(m.html).toContain('href="https://app.test/mentor/TOKM/fresh"');
    expect(m.text).toContain("https://app.test/mentor/TOKM/optout");
  });

  it.each([["opted out", { optedOut: true }], ["a Nova source", { novaSource: true }], ["no address", { email: null }]])("skips a mentor with %s", async (_w, c) => {
    const { deps } = fakes({ ...only("refresh"), mentorContact: vi.fn(async () => contact(c as Partial<MentorContact>)) });
    expect(await runReminders(db, deps, AT)).toMatchObject({ refresh: 0, skipped: 1 });
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it("sends nothing when the claim is lost", async () => {
    const { deps } = fakes({ ...only("refresh"), claimRefresh: vi.fn(async () => false) });
    await runReminders(db, deps, AT);
    expect(deps.sendMail).not.toHaveBeenCalled();
  });
});

describe("runReminders: the whole pass", () => {
  it("counts everything and logs ONE line of counts, with no name, address or id", async () => {
    const { deps, log } = fakes();
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 1, meeting: 2, refresh: 1, skipped: 0, failed: 0 });
    expect(log).toHaveBeenCalledTimes(1);
    expect(logged(log)).toBe("[reminders] intro 1, meeting 2, refresh 1, skipped 0, failed 0");
  });

  it("a due list that cannot be read is logged by code and the other passes still run", async () => {
    const { deps, log } = fakes({ dueIntroReminders: vi.fn(async () => { throw Object.assign(new Error(`SELECT ... '${MENTOR_EMAIL}'`), { code: "ECONNREFUSED" }); }) });
    const counts = await runReminders(db, deps, AT);
    expect(counts).toMatchObject({ intro: 0, meeting: 2, refresh: 1, failed: 1 });
    expect(logged(log)).toContain("ECONNREFUSED");
    expect(logged(log)).not.toContain(MENTOR_EMAIL);
  });

  it("every mail leaves through sendMail with a tag, to exactly one address, and none has a reply-to", async () => {
    const { deps } = fakes();
    await runReminders(db, deps, AT);
    const mails = sent(deps);
    expect(mails.map((m) => m.tag).sort()).toEqual(["intro_reminder", "meeting_reminder", "meeting_reminder", "refresh"]);
    for (const m of mails) {
      expect(m.to).toHaveLength(1);
      expect(m).not.toHaveProperty("replyTo");
    }
  });

  it("nothing due: no mail, a line of zeros", async () => {
    const { deps, log } = fakes({ dueIntroReminders: vi.fn(async () => []), dueMeetingReminders: vi.fn(async () => []), dueRefreshes: vi.fn(async () => []) });
    expect(await runReminders(db, deps, AT)).toEqual({ intro: 0, meeting: 0, refresh: 0, skipped: 0, failed: 0 });
    expect(deps.sendMail).not.toHaveBeenCalled();
    expect(logged(log)).toContain("intro 0, meeting 0, refresh 0");
  });
});

describe("runReminders: sending hours (Madrid, 09:00 to 20:00 for intro reminders and refreshes only)", () => {
  const NIGHT = new Date("2026-12-13T22:00:00.000Z"); // 23:00 Madrid
  it("inSendingHours: 09:00 included, 20:00 excluded, winter and summer time", () => {
    const at = (iso: string) => inSendingHours(new Date(iso));
    expect([at("2026-12-13T07:59:00Z"), at("2026-12-13T08:00:00Z"), at("2026-12-13T18:59:00Z"), at("2026-12-13T19:00:00Z")]).toEqual([false, true, true, false]);
    expect([at("2026-07-01T06:59:00Z"), at("2026-07-01T07:00:00Z"), at("2026-07-01T17:59:00Z"), at("2026-07-01T18:00:00Z")]).toEqual([false, true, true, false]);
  });

  it("outside them an intro reminder and a refresh are neither read nor claimed (still due later), but a meeting reminder goes out", async () => {
    const { deps } = fakes();
    expect(await runReminders(db, deps, NIGHT)).toEqual({ intro: 0, meeting: 2, refresh: 0, skipped: 0, failed: 0 });
    expect(deps.dueIntroReminders).not.toHaveBeenCalled();
    expect(deps.claimIntroReminder).not.toHaveBeenCalled();
    expect(deps.dueRefreshes).not.toHaveBeenCalled();
    expect(deps.claimRefresh).not.toHaveBeenCalled();
    expect(sent(deps).map((m) => m.tag)).toEqual(["meeting_reminder", "meeting_reminder"]);
  });

  it("inside them everything runs", async () => {
    const { deps } = fakes();
    expect(await runReminders(db, deps, new Date("2026-12-13T08:00:00.000Z"))).toEqual({ intro: 1, meeting: 2, refresh: 1, skipped: 0, failed: 0 });
  });
});

describe("runReminders: the cap per pass", () => {
  const many = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
  it("sends at most 25 mails in all and claims nothing beyond that (the rest stays due for the next pass)", async () => {
    const { deps } = fakes({
      dueIntroReminders: vi.fn(async () => many(20, (i) => ({ requestId: `r_i${i}`, mentorId: "m1", seekerId: "g-1", subject: "s", message: "x" }))),
      dueMeetingReminders: vi.fn(async () => many(5, (i) => ({ requestId: `r_m${i}`, mentorId: "m1", seekerId: "g-1", scheduledFor: WHEN }))),
      dueRefreshes: vi.fn(async () => many(20, (i) => ({ personId: `p${i}` }))),
    });
    const counts = await runReminders(db, deps, AT);
    expect(MAX_MAILS_PER_PASS).toBe(25);
    expect(deps.sendMail).toHaveBeenCalledTimes(25);
    expect(counts).toEqual({ intro: 20, meeting: 4, refresh: 1, skipped: 0, failed: 0 }); // 20 + 2 meeting calls (4 mails) + 1; the 3rd call needs 2
    expect(deps.claimMeetingReminder).toHaveBeenCalledTimes(2);
    expect(deps.claimRefresh).toHaveBeenCalledTimes(1);
  });

  it("a meeting reminder (two mails) is not started with only one mail of room left", async () => {
    const { deps } = fakes({
      ...only("meeting"),
      dueMeetingReminders: vi.fn(async () => many(13, (i) => ({ requestId: `r_m${i}`, mentorId: "m1", seekerId: "g-1", scheduledFor: WHEN }))),
    });
    expect(await runReminders(db, deps, AT)).toMatchObject({ meeting: 24 });
    expect(deps.claimMeetingReminder).toHaveBeenCalledTimes(12);
  });

  it("failed sends count against the cap", async () => {
    const { deps } = fakes({
      ...only("intro"),
      dueIntroReminders: vi.fn(async () => many(40, (i) => ({ requestId: `r_i${i}`, mentorId: "m1", seekerId: "g-1", subject: "s", message: "x" }))),
      sendMail: vi.fn(async () => { throw new MailError("relay_http_500"); }),
    });
    expect(await runReminders(db, deps, AT)).toMatchObject({ intro: 0, failed: 25 });
    expect(deps.sendMail).toHaveBeenCalledTimes(25);
  });
});

describe("reminderGate: the timer is opt-in", () => {
  const ok = { REMINDERS: "on", PUBLIC_URL: "https://routes.example.app" };
  it("runs only with REMINDERS exactly 'on' (any case, trimmed)", () => {
    expect(reminderGate(ok)).toEqual({ run: true });
    expect(reminderGate({ ...ok, REMINDERS: "  ON " })).toEqual({ run: true });
    for (const v of [undefined, "", "off", "1", "true", "onn", "yes"]) {
      expect(reminderGate({ ...ok, REMINDERS: v }), String(v)).toMatchObject({ run: false });
    }
    expect(reminderGate({})).toMatchObject({ run: false });
  });

  it("refuses with a reason when POOL_NOW is set or PUBLIC_URL does not start with https://", () => {
    expect(reminderGate({ ...ok, POOL_NOW: "2026-12-12T00:00:00Z" })).toEqual({ run: false, reason: "not started: POOL_NOW is set" });
    for (const url of [undefined, "", "http://routes.example.app", "localhost:8787", "ftp://x"]) {
      expect(reminderGate({ ...ok, PUBLIC_URL: url }), String(url)).toEqual({ run: false, reason: "not started: PUBLIC_URL does not start with https://" });
    }
    expect(reminderGate({ ...ok, PUBLIC_URL: " HTTPS://routes.example.app " })).toEqual({ run: true });
  });
});

describe("onMeetingCancelled", () => {
  const c = { requestId: "r_2", mentorId: "m1", seekerId: "g-1", scheduledFor: WHEN };

  it("the mentor cancelled: the seeker is told kindly, with no mentor link of any kind and no reply-to", async () => {
    const { deps } = fakes();
    expect(await onMeetingCancelled({ ...c, by: "mentor" }, { ...deps, db })).toMatchObject({ meeting: 1, failed: 0 });
    const [m] = sent(deps);
    expect(m.to).toEqual([SEEKER_EMAIL]);
    expect(m).not.toHaveProperty("replyTo");
    expect(m.tag).toBe("meeting_cancelled");
    expect(m.text).toContain("Lucía can't make it to your chat on Monday 14 December, 10:30");
    expect(m.text).toContain("it isn't about you");
    for (const part of ["TOKR", "TOKM", "/mentor/", "optout", MENTOR_EMAIL]) {
      expect(m.text).not.toContain(part);
      expect(m.html).not.toContain(part);
    }
    expect(deps.stopLink).not.toHaveBeenCalled();
  });

  it("the mentor cancelled, a Nova profile: the seeker is told without a name", async () => {
    const { deps } = fakes({ mentorContact: vi.fn(async () => contact({ novaSource: true })) });
    await onMeetingCancelled({ ...c, by: "mentor" }, { ...deps, db });
    expect(sent(deps)[0].text).toContain("Your mentor can't make it");
    expect(sent(deps)[0].text).not.toContain("Lucía");
  });

  it("the seeker cancelled: the mentor is thanked, with the stop link, after the opt-out check", async () => {
    const { deps } = fakes();
    expect(await onMeetingCancelled({ ...c, by: "seeker" }, { ...deps, db })).toMatchObject({ meeting: 1 });
    const [m] = sent(deps);
    expect(m.to).toEqual([MENTOR_EMAIL]);
    expect(m).not.toHaveProperty("replyTo");
    expect(m.text).toContain("Pepe can't make it to your chat");
    expect(m.text).toContain("Thank you for offering your time");
    expect(m.text).toContain("TOKR-r_2/optout");
    expect(deps.personOptedOut).toHaveBeenCalledWith(db, "m1");
  });

  it.each([["opted out", { optedOut: true }], ["a Nova source", { novaSource: true }], ["no address", { email: null }]])("the mentor with %s is not written to", async (_w, x) => {
    const { deps } = fakes({ mentorContact: vi.fn(async () => contact(x as Partial<MentorContact>)) });
    expect(await onMeetingCancelled({ ...c, by: "seeker" }, { ...deps, db })).toMatchObject({ meeting: 0, skipped: 1 });
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it("a seeker without a stored address is skipped", async () => {
    const { deps } = fakes({ getSeeker: vi.fn(async () => ({})) });
    expect(await onMeetingCancelled({ ...c, by: "mentor" }, { ...deps, db })).toMatchObject({ meeting: 0, skipped: 1 });
    expect(deps.sendMail).not.toHaveBeenCalled();
  });

  it("a failed send is logged by code and never throws", async () => {
    const { deps, log } = fakes({ sendMail: vi.fn(async () => { throw new MailError("relay_unreachable"); }) });
    expect(await onMeetingCancelled({ ...c, by: "seeker" }, { ...deps, db })).toMatchObject({ failed: 1 });
    expect(logged(log)).toContain("relay_unreachable");
    expect(deps.sendMail).toHaveBeenCalledTimes(1);
  });
});
