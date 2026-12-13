import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completeness } from "../src/completeness";
import { all, get, getSecret, logEvent, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { attendLink, cancelLink, freshLink, makeToken, meetingLink, mentorLink, profileLink, readAttendToken, readCancelToken, readMeetingToken, requestLink } from "../src/links";
import { poolMentors } from "../src/mentors";
import {
  INTRO_REMINDER_DAYS,
  MEETING_MIN_BOOKED_HOURS,
  MEETING_REMINDER_HOURS,
  NO_SHOW_ASK_DAYS,
  NO_SHOW_DAYS,
  REFRESH_MONTHS,
  REFRESH_REASK_DAYS,
  cancelMeeting,
  claimIntroReminder,
  claimMeetingReminder,
  claimRefresh,
  confirmAttendance,
  dueIntroReminders,
  dueMeetingReminders,
  dueRefreshes,
  markRefreshed,
  recordNoShow,
  setOnMeetingCancelled,
} from "../src/reminders";
import { seekerUpdates } from "../src/requests";
import { optOut } from "../src/suppression";
import { handleMeeting, handleMentor } from "../src/web";
import { dbDescribe, memdb, mentorRow, onboard } from "./helpers";

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "http://example.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setOnMeetingCancelled(undefined);
});

// POOL_NOW in tests is 2026-12-12 (a Saturday, midnight UTC). Dec 14-15 are CET (+01:00).
const AT = new Date("2026-12-12T00:00:00Z");
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const CALL = "2026-12-15T09:00:00+01:00"; // 08:00 UTC
const CALL_AT = new Date(CALL);

type Reply = { handled: boolean; status: number; headers: Record<string, string>; body: string };

async function hit(db: Db, method: string, url: string, body = "", handler: typeof handleMentor = handleMentor): Promise<Reply> {
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url, headers: { "content-type": "application/x-www-form-urlencoded" } }) as unknown as http.IncomingMessage;
  const out: Reply = { handled: false, status: 0, headers: {}, body: "" };
  const res = {
    headersSent: false,
    writeHead(status: number, headers: Record<string, string>) {
      out.status = status;
      out.headers = headers;
      res.headersSent = true;
    },
    end(b?: string) {
      out.body = b ?? "";
    },
  };
  out.handled = await handler(req, res as unknown as http.ServerResponse, db);
  return out;
}
const pathOf = (link: string) => {
  const u = new URL(link);
  return u.pathname + u.search;
};
const title = (r: Reply) => /<title>(.*?)<\/title>/.exec(r.body)?.[1];
const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;
const form = (o: Record<string, string | string[]>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString();

/** Level B people (matching data complete, nothing confirmed): Person A, B, C. */
async function people(db: Db) {
  await importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("C")]);
  return { a: await idOf(db, "Person A"), b: await idOf(db, "Person B"), c: await idOf(db, "Person C") };
}

type Over = { seeker?: string; message?: string | null; status?: string; created?: string; scheduledFor?: string | null; scheduledAt?: string | null; cancelledAt?: string | null; mailed?: boolean };
let n = 0;
/** A request row written directly, so every time is exactly what the test says. */
async function request(db: Db, mentor: string, o: Over = {}): Promise<string> {
  const id = `r_t${++n}`;
  await run(
    db,
    "INSERT INTO pool_request (id, seeker_id, mentor_id, message, status, created_at, answered_at, scheduled_for, scheduled_at, cancelled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id,
    o.seeker ?? "s1",
    mentor,
    o.message === undefined ? "Hi\nsecond line" : o.message,
    o.status ?? "sent",
    o.created ?? "2026-12-12",
    o.status && o.status !== "sent" ? "2026-12-12" : null,
    o.scheduledFor ?? null,
    o.scheduledAt ?? null,
    o.cancelledAt ?? null,
  );
  // The intro went out (outreach.ts records it), unless the test says it did not.
  if (o.mailed !== false) await logEvent(db, "mail_sent", { personId: mentor, data: { requestId: id } });
  return id;
}
/** An accepted request with a call at CALL, booked 3 days before it by default. */
const booked = (db: Db, mentor: string, o: Over = {}) =>
  request(db, mentor, { status: "accepted", scheduledFor: CALL, scheduledAt: new Date(CALL_AT.getTime() - 3 * DAY).toISOString(), ...o });

const row = (db: Db, id: string) => get<Record<string, string | null>>(db, "SELECT * FROM pool_request WHERE id = ?", id);
const profileOf = (db: Db, id: string) => get<Record<string, string | null>>(db, "SELECT confirmed_at, refreshed_at, refresh_asked_at FROM pool_mentor_profile WHERE person_id = ?", id);
const events = async (db: Db, type: string) => (await all<{ person_id: string | null; data: string }>(db, "SELECT person_id, data FROM pool_event WHERE type = ? ORDER BY id", type)).map((e) => ({ person: e.person_id, data: JSON.parse(e.data) }));

describe("constants", () => {
  it("are the agreed ones", () => {
    expect([INTRO_REMINDER_DAYS, MEETING_REMINDER_HOURS, MEETING_MIN_BOOKED_HOURS, REFRESH_MONTHS, REFRESH_REASK_DAYS]).toEqual([2, 24, 36, 4, 30]);
  });
});

dbDescribe("intro reminders", () => {
  it("are due once the request is more than 2 dates old (48 to 72 hours after it), only while it is 'sent', with the first line as subject", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const old = await request(db, a, { created: "2026-12-09", message: "Hello Ana\nI would love a chat" });
    await request(db, b, { created: "2026-12-10" }); // exactly 2 dates ago: strict, so not yet (it is 48 h old at most)
    await request(db, c, { created: "2026-12-12" });
    await request(db, a, { created: "2026-12-01", status: "accepted" });
    await request(db, a, { created: "2026-12-01", status: "declined" });
    await request(db, a, { created: "2026-12-01", status: "expired" });
    expect(await dueIntroReminders(db, AT)).toEqual([{ requestId: old, mentorId: a, seekerId: "s1", subject: "Hello Ana", message: "Hello Ana\nI would love a chat" }]);
    expect((await dueIntroReminders(db, new Date("2026-12-13T00:00:00Z"))).length).toBe(2); // the 10th is due a day later
    expect((await dueIntroReminders(db, new Date("2026-12-12T23:59:00Z"))).length).toBe(1);
    expect(await dueIntroReminders(db, new Date("2026-12-08T23:00:00Z"))).toEqual([]);
  });

  it("only for a request whose intro really went out (a 'mail_sent' event holds its id)", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const sent = await request(db, a, { created: "2026-12-01" });
    const noEvent = await request(db, b, { created: "2026-12-01", mailed: false });
    const dryRun = await request(db, c, { created: "2026-12-01", mailed: false });
    await logEvent(db, "mail_dry_run", { personId: c, data: { requestId: dryRun } });
    await logEvent(db, "mail_failed", { personId: b, data: { requestId: noEvent } });
    await logEvent(db, "mail_sent", { personId: b, data: { requestId: "r_other" } }); // another request's mail
    expect((await dueIntroReminders(db, AT)).map((d) => d.requestId)).toEqual([sent]);
    await logEvent(db, "mail_sent", { personId: b, data: { requestId: noEvent } });
    expect((await dueIntroReminders(db, AT)).map((d) => d.requestId).sort()).toEqual([sent, noEvent].sort());
  });

  it("a request without a message has a null subject; a blank first line is skipped", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    await request(db, a, { created: "2026-12-01", message: null });
    await request(db, b, { created: "2026-12-01", message: "\n  Second\nThird" });
    const due = await dueIntroReminders(db, AT);
    expect(due.map((d) => d.subject).sort()).toEqual(["Second", null]);
  });

  it("never reaches a mentor who opted out", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    await request(db, a, { created: "2026-12-01" });
    const kept = await request(db, b, { created: "2026-12-01" });
    await optOut(db, { personId: a }, "stop_link");
    expect((await dueIntroReminders(db, AT)).map((d) => d.requestId)).toEqual([kept]);
  });

  it("the claim is single: one winner, then never due again, and never for an answered request", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const r = await request(db, a, { created: "2026-12-01" });
    const answered = await request(db, b, { created: "2026-12-01", status: "accepted" });
    const results = await Promise.all([claimIntroReminder(db, r), claimIntroReminder(db, r), claimIntroReminder(db, r)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await claimIntroReminder(db, r)).toBe(false);
    expect((await row(db, r))?.intro_reminded_at).toBe(AT.toISOString());
    expect(await dueIntroReminders(db, AT)).toEqual([]);
    expect(await dueIntroReminders(db, new Date("2027-06-01T00:00:00Z"))).toEqual([]);
    expect(await claimIntroReminder(db, answered)).toBe(false);
    expect(await claimIntroReminder(db, "r_nope")).toBe(false);
  });
});

dbDescribe("meeting reminders", () => {
  it("are due from 24 h before the call until it starts, not before", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const at = (ms: number) => new Date(CALL_AT.getTime() - ms);
    expect(await dueMeetingReminders(db, at(24 * HOUR + 60_000))).toEqual([]);
    expect(await dueMeetingReminders(db, at(24 * HOUR))).toEqual([{ requestId: r, mentorId: a, seekerId: "s1", scheduledFor: CALL }]);
    expect((await dueMeetingReminders(db, at(HOUR))).length).toBe(1);
    expect(await dueMeetingReminders(db, at(0))).toEqual([]);
    expect(await dueMeetingReminders(db, at(-HOUR))).toEqual([]);
  });

  it("skips a call booked less than 36 h before it (the booking mail is the reminder), and keeps one booked exactly 36 h before", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const late = await booked(db, a, { scheduledAt: new Date(CALL_AT.getTime() - 25 * HOUR).toISOString() });
    const justShort = await booked(db, a, { seeker: "s3", scheduledAt: new Date(CALL_AT.getTime() - 36 * HOUR + 60_000).toISOString() });
    const edge = await booked(db, b, { scheduledAt: new Date(CALL_AT.getTime() - 36 * HOUR).toISOString() });
    const early = await booked(db, c, { scheduledAt: new Date(CALL_AT.getTime() - 40 * HOUR).toISOString() });
    const due = (await dueMeetingReminders(db, new Date(CALL_AT.getTime() - 20 * HOUR))).map((d) => d.requestId).sort();
    expect(due).toEqual([edge, early].sort());
    expect(due).not.toContain(late);
    expect(due).not.toContain(justShort);
  });

  it("skips cancelled, unscheduled and not accepted requests; the claim is single", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const gone = await booked(db, a, { cancelledAt: "2026-12-13T10:00:00.000Z" });
    await request(db, b, { status: "sent" });
    await request(db, c, { status: "accepted" });
    const ok = await booked(db, b, { seeker: "s2" });
    const at = new Date(CALL_AT.getTime() - 5 * HOUR);
    expect((await dueMeetingReminders(db, at)).map((d) => d.requestId)).toEqual([ok]);
    expect((await Promise.all([claimMeetingReminder(db, ok), claimMeetingReminder(db, ok)])).filter(Boolean)).toHaveLength(1);
    expect(await dueMeetingReminders(db, at)).toEqual([]);
    expect(await claimMeetingReminder(db, gone)).toBe(false);
    expect(await claimMeetingReminder(db, "r_nope")).toBe(false);
  });

  it("orders the soonest call first", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const later = await booked(db, a, { scheduledFor: "2026-12-15T10:00:00+01:00" });
    const sooner = await booked(db, b, { seeker: "s2" });
    expect((await dueMeetingReminders(db, new Date(CALL_AT.getTime() - 5 * HOUR))).map((d) => d.requestId)).toEqual([sooner, later]);
  });
});

dbDescribe("cancelMeeting and the cancel link", () => {
  it("cancels for each side, once, and logs who", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const r1 = await booked(db, a);
    const r2 = await booked(db, b, { seeker: "s2" });
    expect(await cancelMeeting(db, r1, "mentor", AT)).toEqual({ cancelled: true, mentorId: a, seekerId: "s1", scheduledFor: CALL });
    expect(await cancelMeeting(db, r2, "seeker", AT)).toEqual({ cancelled: true, mentorId: b, seekerId: "s2", scheduledFor: CALL });
    expect(await row(db, r1)).toMatchObject({ cancelled_at: AT.toISOString(), cancelled_by: "mentor" });
    expect(await row(db, r2)).toMatchObject({ cancelled_by: "seeker" });
    expect(await events(db, "meeting_cancelled")).toEqual([
      { person: a, data: { requestId: r1, by: "mentor" } },
      { person: b, data: { requestId: r2, by: "seeker" } },
    ]);
    // the seeker keeps seeing the cancelled call, with who cancelled it and its time
    expect(await seekerUpdates(db, "s1", AT)).toMatchObject([{ requestId: r1, scheduledFor: CALL, cancelledBy: "mentor" }]);
    expect(await seekerUpdates(db, "s2", AT)).toMatchObject([{ requestId: r2, scheduledFor: CALL, cancelledBy: "seeker" }]);
  });

  it("a second cancel (by either side) changes nothing", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    await cancelMeeting(db, r, "mentor", AT);
    expect(await cancelMeeting(db, r, "seeker", new Date(AT.getTime() + HOUR))).toEqual({ cancelled: false, mentorId: a, seekerId: "s1", scheduledFor: CALL });
    expect(await cancelMeeting(db, r, "mentor", AT)).toMatchObject({ cancelled: false });
    expect(await row(db, r)).toMatchObject({ cancelled_at: AT.toISOString(), cancelled_by: "mentor" });
    expect(await events(db, "meeting_cancelled")).toHaveLength(1);
  });

  it("two cancels at once: one wins", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const out = await Promise.all([cancelMeeting(db, r, "mentor", AT), cancelMeeting(db, r, "seeker", AT)]);
    expect(out.filter((o) => o.cancelled)).toHaveLength(1);
    expect(await events(db, "meeting_cancelled")).toHaveLength(1);
  });

  it("refuses a call that has started or passed, one never scheduled, one not accepted and an unknown one", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const r = await booked(db, a);
    expect((await cancelMeeting(db, r, "seeker", CALL_AT)).cancelled).toBe(false); // starts right now
    expect((await cancelMeeting(db, r, "seeker", new Date(CALL_AT.getTime() + DAY))).cancelled).toBe(false);
    expect((await cancelMeeting(db, await request(db, b, { status: "accepted" }), "mentor", AT)).cancelled).toBe(false);
    expect((await cancelMeeting(db, await request(db, c, { status: "sent" }), "mentor", AT)).cancelled).toBe(false);
    expect(await cancelMeeting(db, "r_nope", "mentor", AT)).toEqual({ cancelled: false, mentorId: "", seekerId: "", scheduledFor: null });
    expect((await row(db, r))?.cancelled_at).toBeNull();
    expect(await events(db, "meeting_cancelled")).toEqual([]);
  });

  it("cancelLink is a signed x token for one request and one side", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const link = await cancelLink(db, r, "seeker");
    expect(link).toMatch(/^http:\/\/example\.test\/mentor\/x\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const token = link.split("/mentor/x/")[1];
    expect(await readCancelToken(db, token)).toEqual({ requestId: r, side: "seeker" });
    expect(await readCancelToken(db, (await cancelLink(db, r, "mentor")).split("/mentor/x/")[1])).toEqual({ requestId: r, side: "mentor" });
    // every other kind is no cancel token, and an x token is no other kind
    const secret = await getSecret(db);
    for (const kind of ["m", "r", "v"] as const) expect(await readCancelToken(db, makeToken(secret, kind, `seeker:${r}`))).toBeNull();
    expect(await readCancelToken(db, makeToken(secret, "x", r))).toBeNull(); // no side
    expect(await readCancelToken(db, makeToken("another-secret", "x", `seeker:${r}`))).toBeNull();
    expect(await readMeetingToken(db, token)).toBeNull();
  });
});

dbDescribe("the cancel page", () => {
  it("a GET only asks (nothing changes), shows the Madrid time and no contact, and the POST cancels and calls back", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const cb = vi.fn(async () => undefined);
    setOnMeetingCancelled(cb);
    const path = pathOf(await cancelLink(db, r, "seeker"));

    const get1 = await hit(db, "GET", path);
    expect(get1.status).toBe(200);
    expect(get1.body).toContain("Cancel your chat on Tuesday 15 December, 09:00?");
    expect(get1.body).toContain(`<form method="post" action="${path}">`);
    expect(get1.body.match(/<button/g)).toHaveLength(1);
    // The page CSS has an @media rule: the check for contact details reads the page without its style.
    expect(get1.body.replace(/<style[\s\S]*?<\/style>/, "")).not.toMatch(/@|mailto:|tel:|person a/i);
    expect(get1.headers["cache-control"]).toBe("no-store");
    await hit(db, "GET", path);
    expect((await row(db, r))?.cancelled_at).toBeNull();
    expect(cb).not.toHaveBeenCalled();

    const post = await hit(db, "POST", path);
    expect(post.status).toBe(200);
    expect(post.body).toContain("Done. We&#39;ve let the other person know.");
    expect(post.body.replace(/<style[\s\S]*?<\/style>/, "")).not.toMatch(/@|mailto:|tel:/);
    expect(cb).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledWith({ requestId: r, mentorId: a, seekerId: "s1", scheduledFor: CALL, by: "seeker" });
    expect(await row(db, r)).toMatchObject({ cancelled_by: "seeker" });

    // after the cancel, a GET and a second POST say it can no longer be cancelled, and nobody is told twice
    for (const method of ["GET", "POST"]) {
      const again = await hit(db, method, path);
      expect(again.status).toBe(200);
      expect(again.body).toContain("This chat can no longer be cancelled.");
    }
    expect(cb).toHaveBeenCalledOnce();
  });

  it("the mentor's link cancels as the mentor", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const cb = vi.fn(async () => undefined);
    setOnMeetingCancelled(cb);
    await hit(db, "POST", pathOf(await cancelLink(db, r, "mentor")));
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ by: "mentor" }));
    expect(await row(db, r)).toMatchObject({ cancelled_by: "mentor" });
  });

  it("a callback that fails is logged by code only and does not undo the cancel or fail the page", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setOnMeetingCancelled(async () => {
      throw Object.assign(new Error("smtp to ana@example.com failed"), { code: "ESOCKET" });
    });
    const post = await hit(db, "POST", pathOf(await cancelLink(db, r, "seeker")));
    expect(post.body).toContain("Done.");
    expect((await row(db, r))?.cancelled_by).toBe("seeker");
    expect(err).toHaveBeenCalledOnce();
    expect(String(err.mock.calls[0][0])).toBe("[mentor] cancel_callback ESOCKET");
    err.mockRestore();
  });

  it("works with no callback registered", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    expect((await hit(db, "POST", pathOf(await cancelLink(db, r, "seeker")))).body).toContain("Done.");
  });

  it("a past, unscheduled or unknown call says it can no longer be cancelled, and the POST changes nothing", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const past = await booked(db, a, { scheduledFor: "2026-12-11T09:00:00+01:00", scheduledAt: "2026-12-01T00:00:00.000Z" });
    const unscheduled = await request(db, b, { status: "accepted" });
    const cb = vi.fn(async () => undefined);
    setOnMeetingCancelled(cb);
    for (const id of [past, unscheduled, "r_unknown"]) {
      for (const method of ["GET", "POST"]) {
        const r = await hit(db, method, pathOf(await cancelLink(db, id, "seeker")));
        expect(r.status, `${method} ${id}`).toBe(200);
        expect(r.body).toContain("This chat can no longer be cancelled.");
      }
    }
    expect(cb).not.toHaveBeenCalled();
    expect((await row(db, past))?.cancelled_at).toBeNull();
  });

  it("an x token is a 404 on every other route, and every other kind is a 404 on /mentor/x/", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const secret = await getSecret(db);
    const x = (await cancelLink(db, r, "seeker")).split("/mentor/x/")[1];
    for (const url of [`/mentor/${x}`, `/mentor/${x}/profile`, `/mentor/${x}/fresh`, `/mentor/r/${x}?a=accept`, `/mentor/r/${x}/optout`, `/mentor/r/${x}/feedback`, `/mentor/${x}/optout`]) {
      expect((await hit(db, "GET", url)).status, url).toBe(404);
    }
    expect((await hit(db, "POST", `/mentor/${x}/optout`)).status).toBe(404);
    expect((await hit(db, "POST", `/mentor/r/${x}/answer`, form({ a: "decline" }))).status).toBe(404);
    expect((await hit(db, "GET", `/reunion/${x}`, "", handleMeeting)).status).toBe(404);
    for (const kind of ["m", "r", "v"] as const) {
      const bad = makeToken(secret, kind, kind === "m" ? a : r);
      expect((await hit(db, "GET", `/mentor/x/${bad}`)).status, kind).toBe(404);
      expect((await hit(db, "POST", `/mentor/x/${bad}`)).status, kind).toBe(404);
    }
    for (const url of ["/mentor/x", "/mentor/x/", "/mentor/x/nope", `/mentor/x/${x}/extra`, `/mentor/x/${x.slice(0, -3)}AAA`]) {
      expect((await hit(db, "GET", url)).status, url).toBe(404);
    }
    expect((await hit(db, "PUT", `/mentor/x/${x}`)).status).toBe(405);
    expect((await row(db, r))?.cancelled_at).toBeNull();
  });

  it("a cancelled chat says so on the meeting page, the live call and the mentor's request page", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const meeting = pathOf(await meetingLink(db, r));
    const mentorPage = pathOf(await requestLink(db, r, "accept"));
    expect((await hit(db, "GET", meeting, "", handleMeeting)).body).toContain("Join the call");
    await cancelMeeting(db, r, "seeker", AT);
    const pages: [string, typeof handleMentor][] = [
      [meeting, handleMeeting],
      [`${meeting}/llamada`, handleMeeting],
      [mentorPage, handleMentor],
      [mentorPage.replace("?a=accept", "/llamada"), handleMentor],
      [mentorPage.replace("?a=accept", "/feedback"), handleMentor],
    ];
    for (const [url, handler] of pages) {
      const reply = await hit(db, "GET", url, "", handler);
      expect(reply.status, url).toBe(200);
      expect(reply.body, url).toContain("This chat was cancelled.");
      expect(reply.body, url).not.toContain("Join the call");
    }
  });
});

dbDescribe("attendance confirmation (the double opt-in the day before)", () => {
  it("each side confirms only itself, once: a timestamp and one 'attendance_confirmed' event per side", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    expect(await confirmAttendance(db, r, "mentor", AT)).toEqual({ confirmed: true, already: false, mentorId: a, seekerId: "s1", scheduledFor: CALL });
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: AT.toISOString(), seeker_confirmed_at: null });
    const later = new Date(AT.getTime() + HOUR);
    expect(await confirmAttendance(db, r, "seeker", later)).toMatchObject({ confirmed: true, already: false });
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: AT.toISOString(), seeker_confirmed_at: later.toISOString() });
    expect(await events(db, "attendance_confirmed")).toEqual([
      { person: a, data: { requestId: r, by: "mentor" } },
      { person: a, data: { requestId: r, by: "seeker" } },
    ]);
  });

  it("is idempotent: a second press (or two at once) changes nothing and logs nothing", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const out = await Promise.all([confirmAttendance(db, r, "mentor", AT), confirmAttendance(db, r, "mentor", AT), confirmAttendance(db, r, "mentor", AT)]);
    expect(out.filter((o) => o.confirmed)).toHaveLength(1);
    expect(out.filter((o) => o.already)).toHaveLength(2);
    expect(await confirmAttendance(db, r, "mentor", new Date(AT.getTime() + DAY))).toMatchObject({ confirmed: false, already: true });
    expect((await row(db, r))?.mentor_confirmed_at).toBe(AT.toISOString());
    expect(await events(db, "attendance_confirmed")).toHaveLength(1);
  });

  it("only a scheduled, not cancelled, future call: anything else changes nothing", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const r = await booked(db, a);
    expect((await confirmAttendance(db, r, "mentor", CALL_AT)).confirmed).toBe(false); // starts right now
    expect((await confirmAttendance(db, r, "mentor", new Date(CALL_AT.getTime() + DAY))).confirmed).toBe(false);
    const gone = await booked(db, b, { seeker: "s2", cancelledAt: "2026-12-13T10:00:00.000Z" });
    expect(await confirmAttendance(db, gone, "seeker", AT)).toMatchObject({ confirmed: false, already: false });
    expect((await confirmAttendance(db, await request(db, c, { status: "accepted" }), "mentor", AT)).confirmed).toBe(false); // never scheduled
    expect((await confirmAttendance(db, await request(db, c, { seeker: "s3", status: "sent" }), "mentor", AT)).confirmed).toBe(false);
    expect(await confirmAttendance(db, "r_nope", "mentor", AT)).toEqual({ confirmed: false, already: false, mentorId: "", seekerId: "", scheduledFor: null });
    expect(await events(db, "attendance_confirmed")).toEqual([]);
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: null, seeker_confirmed_at: null });
  });

  it("the seeker's updates carry when the mentor confirmed (and when it was booked and answered), never the seeker's own confirmation", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    await confirmAttendance(db, r, "seeker", AT);
    expect(await seekerUpdates(db, "s1", AT)).toMatchObject([{ requestId: r, mentorConfirmedAt: null, answeredAt: "2026-12-12", scheduledAt: new Date(CALL_AT.getTime() - 3 * DAY).toISOString(), cancelledAt: null }]);
    await confirmAttendance(db, r, "mentor", new Date(AT.getTime() + HOUR));
    expect((await seekerUpdates(db, "s1", AT))[0].mentorConfirmedAt).toBe(new Date(AT.getTime() + HOUR).toISOString());
  });

  it("attendLink is a signed y token for one request and one side, and no other kind of token", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const link = await attendLink(db, r, "seeker");
    expect(link).toMatch(/^http:\/\/example\.test\/mentor\/y\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const token = link.split("/mentor/y/")[1];
    expect(await readAttendToken(db, token)).toEqual({ requestId: r, side: "seeker" });
    expect(await readAttendToken(db, (await attendLink(db, r, "mentor")).split("/mentor/y/")[1])).toEqual({ requestId: r, side: "mentor" });
    const secret = await getSecret(db);
    for (const kind of ["m", "r", "v", "x"] as const) expect(await readAttendToken(db, makeToken(secret, kind, `seeker:${r}`))).toBeNull();
    expect(await readAttendToken(db, makeToken(secret, "y", r))).toBeNull(); // no side
    expect(await readAttendToken(db, makeToken("another-secret", "y", `seeker:${r}`))).toBeNull();
    // and a y token is no other kind
    expect(await readCancelToken(db, token)).toBeNull();
    expect(await readMeetingToken(db, token)).toBeNull();
  });
});

dbDescribe("the attendance page", () => {
  it("a GET only asks: one button 'I'll be there', the Madrid time, no contact, and nothing changes; the POST confirms that side", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const path = pathOf(await attendLink(db, r, "seeker"));
    const get1 = await hit(db, "GET", path);
    expect(get1.status).toBe(200);
    expect(get1.body).toContain("Your chat is on Tuesday 15 December, 09:00");
    expect(get1.body).toContain(`<form method="post" action="${path}">`);
    expect(get1.body.match(/<button/g)).toHaveLength(1);
    expect(get1.body).toContain("I'll be there</button>");
    // The page CSS has an @media rule: the check for contact details reads the page without its style.
    expect(get1.body.replace(/<style[\s\S]*?<\/style>/, "")).not.toMatch(/@|mailto:|tel:|person a/i);
    expect(get1.headers["cache-control"]).toBe("no-store");
    await hit(db, "GET", path);
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: null, seeker_confirmed_at: null });
    expect(await events(db, "attendance_confirmed")).toEqual([]);

    const post = await hit(db, "POST", path);
    expect(post.status).toBe(200);
    expect(post.body).toContain("You&#39;re confirmed for Tuesday 15 December, 09:00");
    expect(post.body.replace(/<style[\s\S]*?<\/style>/, "")).not.toMatch(/@|mailto:|tel:/);
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: null, seeker_confirmed_at: AT.toISOString() }); // only the seeker's side
    // a second POST and a GET after it say the same thing, without a second event and without the button
    for (const method of ["POST", "GET"]) {
      const again = await hit(db, method, path);
      expect(again.status).toBe(200);
      expect(again.body).toContain("You&#39;re confirmed");
      expect(again.body).not.toContain("<form");
    }
    expect(await events(db, "attendance_confirmed")).toEqual([{ person: a, data: { requestId: r, by: "seeker" } }]);
  });

  it("the mentor's link confirms the mentor's side", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    await hit(db, "POST", pathOf(await attendLink(db, r, "mentor")));
    expect(await row(db, r)).toMatchObject({ mentor_confirmed_at: AT.toISOString(), seeker_confirmed_at: null });
  });

  it("a cancelled, past, unscheduled or unknown call says it can no longer be confirmed, and the POST changes nothing", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const past = await booked(db, a, { scheduledFor: "2026-12-11T09:00:00+01:00", scheduledAt: "2026-12-01T00:00:00.000Z" });
    const unscheduled = await request(db, b, { status: "accepted" });
    const cancelled = await booked(db, c, { cancelledAt: "2026-12-13T10:00:00.000Z" });
    for (const id of [past, unscheduled, cancelled, "r_unknown"]) {
      for (const method of ["GET", "POST"]) {
        const r = await hit(db, method, pathOf(await attendLink(db, id, "mentor")));
        expect(r.status, `${method} ${id}`).toBe(200);
        expect(r.body).toContain("This chat can no longer be confirmed.");
      }
    }
    expect(await events(db, "attendance_confirmed")).toEqual([]);
  });

  it("a y token is a 404 on every other route, and every other kind is a 404 on /mentor/y/", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const secret = await getSecret(db);
    const y = (await attendLink(db, r, "seeker")).split("/mentor/y/")[1];
    for (const url of [`/mentor/${y}`, `/mentor/${y}/profile`, `/mentor/${y}/fresh`, `/mentor/r/${y}?a=accept`, `/mentor/r/${y}/optout`, `/mentor/r/${y}/feedback`, `/mentor/x/${y}`]) {
      expect((await hit(db, "GET", url)).status, url).toBe(404);
    }
    expect((await hit(db, "POST", `/mentor/x/${y}`)).status).toBe(404); // a y token cannot cancel
    expect((await hit(db, "POST", `/mentor/${y}/optout`)).status).toBe(404);
    expect((await hit(db, "POST", `/mentor/r/${y}/answer`, form({ a: "decline" }))).status).toBe(404);
    expect((await hit(db, "GET", `/reunion/${y}`, "", handleMeeting)).status).toBe(404);
    for (const kind of ["m", "r", "v", "x"] as const) {
      const bad = makeToken(secret, kind, kind === "m" ? a : kind === "x" ? `seeker:${r}` : r);
      expect((await hit(db, "GET", `/mentor/y/${bad}`)).status, kind).toBe(404);
      expect((await hit(db, "POST", `/mentor/y/${bad}`)).status, kind).toBe(404);
    }
    for (const url of ["/mentor/y", "/mentor/y/", "/mentor/y/nope", `/mentor/y/${y}/extra`, `/mentor/y/${y.slice(0, -3)}AAA`]) {
      expect((await hit(db, "GET", url)).status, url).toBe(404);
    }
    expect((await hit(db, "PUT", `/mentor/y/${y}`)).status).toBe(405);
    expect(await events(db, "attendance_confirmed")).toEqual([]);
  });
});

dbDescribe("no-show tracking", () => {
  const AFTER = new Date(CALL_AT.getTime() + 35 * 60_000); // 5 minutes after the 30-minute slot is over
  it("constant: a no-show keeps the mentor out for 30 days", () => expect(NO_SHOW_DAYS).toBe(30));

  it("joined = false records no_show_by = 'mentor', no_show_at and one 'no_show' event; the first report counts, a repeat records nothing", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: true, recorded: true });
    expect(await row(db, r)).toMatchObject({ no_show_by: "mentor", no_show_at: AFTER.toISOString() });
    expect(await events(db, "no_show")).toEqual([{ person: a, data: { requestId: r, by: "mentor" } }]);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, new Date(AFTER.getTime() + HOUR))).toEqual({ ok: true, recorded: false });
    expect((await row(db, r))?.no_show_at).toBe(AFTER.toISOString());
    expect(await events(db, "no_show")).toHaveLength(1);
  });

  it("joined = true records nothing", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, AFTER)).toEqual({ ok: true, recorded: false });
    expect(await row(db, r)).toMatchObject({ no_show_by: null, no_show_at: null });
    expect(await events(db, "no_show")).toEqual([]);
  });

  it("two reports at once record once", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const out = await Promise.all([1, 2, 3].map(() => recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER)));
    expect(out.filter((o) => o.ok && o.recorded)).toHaveLength(1);
    expect(await events(db, "no_show")).toHaveLength(1);
  });

  it("only the seeker's own scheduled, not cancelled call, and only once its time has passed", async () => {
    const db = await memdb();
    const { a, b, c } = await people(db);
    const r = await booked(db, a);
    // before the slot is over (start + 30 minutes): too early, even in the middle of the call
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, new Date(CALL_AT.getTime() - 1))).toEqual({ ok: false, reason: "too_early" });
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, CALL_AT)).toEqual({ ok: false, reason: "too_early" });
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, new Date(CALL_AT.getTime() + 30 * 60_000 - 1))).toEqual({ ok: false, reason: "too_early" });
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, new Date(CALL_AT.getTime() + 10 * 60_000))).toEqual({ ok: false, reason: "too_early" });
    // another seeker's, a cancelled one, one never scheduled, one not accepted, an unknown one: always the same answer
    expect(await recordNoShow(db, { requestId: r, seekerId: "s2", joined: false }, AFTER)).toEqual({ ok: false, reason: "not_found" });
    const gone = await booked(db, b, { cancelledAt: "2026-12-13T10:00:00.000Z" });
    expect(await recordNoShow(db, { requestId: gone, seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: false, reason: "not_found" });
    const unscheduled = await request(db, c, { status: "accepted" });
    expect(await recordNoShow(db, { requestId: unscheduled, seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: false, reason: "not_found" });
    const sent = await request(db, c, { seeker: "s1", status: "sent" });
    expect(await recordNoShow(db, { requestId: sent, seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: false, reason: "not_found" });
    expect(await recordNoShow(db, { requestId: "r_nope", seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: false, reason: "not_found" });
    expect(await events(db, "no_show")).toEqual([]);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, new Date(CALL_AT.getTime() + 30 * 60_000))).toEqual({ ok: true, recorded: true }); // from the instant the slot is over
  });

  it("records nothing when either side left feedback for the call: it evidently happened", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    for (const [mentor, col] of [[a, "mentor_feedback"], [b, "seeker_feedback"]] as const) {
      const r = await booked(db, mentor);
      await run(db, "INSERT INTO pool_meeting (request_id, seeker_id, mentor_id, scheduled_for, room, booked_at) VALUES (?, 's1', ?, ?, 'room', ?)", r, mentor, CALL, AT.toISOString());
      expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER)).toEqual({ ok: true, recorded: true }); // a meeting row without feedback does not stop it
      await run(db, "UPDATE pool_request SET no_show_by = NULL, no_show_at = NULL WHERE id = ?", r);
      await run(db, `UPDATE pool_meeting SET ${col} = '{"rating":5}' WHERE request_id = ?`, r);
      expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER), col).toEqual({ ok: true, recorded: false, reason: "call_happened" });
      expect(await row(db, r), col).toMatchObject({ no_show_by: null, no_show_at: null });
    }
    expect(await events(db, "no_show")).toHaveLength(2);
  });

  it("after 7 days from the call start any answer is 'too_late' and nothing is recorded; a recent no can still be taken back", async () => {
    expect(NO_SHOW_ASK_DAYS).toBe(7);
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    const lastMoment = new Date(CALL_AT.getTime() + 7 * DAY - 1);
    const closed = new Date(CALL_AT.getTime() + 7 * DAY);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, lastMoment)).toEqual({ ok: true, recorded: false });
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, closed)).toEqual({ ok: false, reason: "too_late" });
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, closed)).toEqual({ ok: false, reason: "too_late" });
    expect(await row(db, r)).toMatchObject({ no_show_by: null, no_show_at: null });
    expect(await events(db, "no_show")).toEqual([]);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, lastMoment)).toEqual({ ok: true, recorded: true }); // still inside the window
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, new Date(closed.getTime() + HOUR))).toEqual({ ok: true, recorded: false, withdrawn: true }); // the undo window is its own
    // not_found and too_early keep their order before too_late
    expect(await recordNoShow(db, { requestId: r, seekerId: "s2", joined: false }, closed)).toEqual({ ok: false, reason: "not_found" });
  });

  it("joined = true within 24 hours after a recorded no-show clears it (event 'no_show_withdrawn'); later it changes nothing, and a new no is possible again", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const r = await booked(db, a);
    await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER);
    expect(await poolMentors(db).then((m) => m.map((x) => x.id))).not.toContain(a);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s2", joined: true }, new Date(AFTER.getTime() + HOUR))).toEqual({ ok: false, reason: "not_found" }); // only the same seeker
    expect(await row(db, r)).toMatchObject({ no_show_by: "mentor" });
    const undo = new Date(AFTER.getTime() + 24 * HOUR); // exactly 24 hours later still counts
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, undo)).toEqual({ ok: true, recorded: false, withdrawn: true });
    expect(await row(db, r)).toMatchObject({ no_show_by: null, no_show_at: null });
    expect(await events(db, "no_show_withdrawn")).toEqual([{ person: a, data: { requestId: r, by: "seeker" } }]);
    expect(await poolMentors(db).then((m) => m.map((x) => x.id))).toContain(a);
    expect(await recordNoShow(db, { requestId: r, seekerId: "s1", joined: true }, undo)).toEqual({ ok: true, recorded: false }); // nothing left to withdraw
    expect(await events(db, "no_show_withdrawn")).toHaveLength(1);
    // after 24 hours the no stands
    const r2 = await booked(db, a, { seeker: "s1" });
    await recordNoShow(db, { requestId: r2, seekerId: "s1", joined: false }, AFTER);
    expect(await recordNoShow(db, { requestId: r2, seekerId: "s1", joined: true }, new Date(AFTER.getTime() + 24 * HOUR + 1))).toEqual({ ok: true, recorded: false });
    expect(await row(db, r2)).toMatchObject({ no_show_by: "mentor" });
  });

  it("the export leaves out a mentor with a no-show in the last 30 days, and takes them back after", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const ids = async () => (await poolMentors(db)).map((m) => m.id).sort();
    expect(await ids()).toEqual([a, b, await idOf(db, "Person C")].sort());
    const r = await booked(db, a);
    await run(db, "UPDATE pool_request SET no_show_by = 'mentor', no_show_at = ? WHERE id = ?", AT.toISOString(), r);
    expect(await ids()).toEqual([b, await idOf(db, "Person C")].sort());
    // POOL_NOW is 12 Dec 00:00 UTC: a report 29 days old still counts, one 31 days old no longer does
    await run(db, "UPDATE pool_request SET no_show_at = ? WHERE id = ?", new Date(AT.getTime() - 29 * DAY).toISOString(), r);
    expect(await ids()).toEqual([b, await idOf(db, "Person C")].sort());
    await run(db, "UPDATE pool_request SET no_show_at = ? WHERE id = ?", new Date(AT.getTime() - 31 * DAY).toISOString(), r);
    expect(await ids()).toEqual([a, b, await idOf(db, "Person C")].sort());
  });

  it("another seeker's request to that mentor does not bring them back, and one no-show by a seeker does not hide anyone else", async () => {
    const db = await memdb();
    const { a, b } = await people(db);
    const r = await booked(db, a);
    await recordNoShow(db, { requestId: r, seekerId: "s1", joined: false }, AFTER);
    await booked(db, a, { seeker: "s2" });
    const exported = (await poolMentors(db)).map((m) => m.id);
    expect(exported).not.toContain(a);
    expect(exported).toContain(b);
  });
});

/** Confirms the mentor on the B page and says when (a date, as the store keeps it). */
async function signedUp(db: Db, name: string, confirmed: string): Promise<string> {
  const id = await onboard(db, name);
  await run(db, "UPDATE pool_mentor_profile SET confirmed_at = ? WHERE person_id = ?", confirmed, id);
  return id;
}

dbDescribe("profile refresh", () => {
  it("is due 4 months after the last confirmation, not before", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    expect(await dueRefreshes(db, new Date("2026-12-12T00:00:00Z"))).toEqual([{ personId: a }]);
    expect(await dueRefreshes(db, new Date("2026-12-11T23:59:59Z"))).toEqual([]);
    expect(await dueRefreshes(db, new Date("2027-03-01T00:00:00Z"))).toEqual([{ personId: a }]);
  });

  it("clamps the month: 31 Oct is 30 Jun four months earlier", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-06-30");
    expect(await dueRefreshes(db, new Date("2026-10-31T00:00:00Z"))).toEqual([{ personId: a }]);
    expect(await dueRefreshes(db, new Date("2026-10-29T00:00:00Z"))).toEqual([]);
  });

  it("is asked again after 30 days, and not again within them", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    expect(await claimRefresh(db, a, AT)).toBe(true);
    expect((await profileOf(db, a))?.refresh_asked_at).toBe(AT.toISOString());
    expect(await dueRefreshes(db, AT)).toEqual([]);
    expect(await claimRefresh(db, a, AT)).toBe(false);
    expect(await dueRefreshes(db, new Date(AT.getTime() + 29 * DAY + 23 * HOUR))).toEqual([]);
    expect(await claimRefresh(db, a, new Date(AT.getTime() + 29 * DAY))).toBe(false);
    const month = new Date(AT.getTime() + REFRESH_REASK_DAYS * DAY);
    expect(await dueRefreshes(db, month)).toEqual([{ personId: a }]);
    expect(await claimRefresh(db, a, month)).toBe(true);
    expect(await dueRefreshes(db, month)).toEqual([]);
    expect(await dueRefreshes(db, new Date(month.getTime() + 2 * DAY))).toEqual([]);
    expect(await dueRefreshes(db, new Date(month.getTime() + 30 * DAY))).toEqual([{ personId: a }]); // and so on, every month
  });

  it("the claim has one winner, and is refused when the mentor is not due", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    const fresh = await signedUp(db, "Person B", "2026-11-01");
    expect((await Promise.all([claimRefresh(db, a, AT), claimRefresh(db, a, AT), claimRefresh(db, a, AT)])).filter(Boolean)).toHaveLength(1);
    expect(await claimRefresh(db, fresh, AT)).toBe(false);
    expect((await profileOf(db, fresh))?.refresh_asked_at).toBeNull();
    expect(await claimRefresh(db, "p_nope", AT)).toBe(false);
  });

  it("markRefreshed restarts the 4 months and the asking, and logs the event", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    await claimRefresh(db, a, AT);
    const later = new Date(AT.getTime() + 3 * DAY);
    await markRefreshed(db, a, later);
    expect(await profileOf(db, a)).toMatchObject({ confirmed_at: "2026-08-12", refreshed_at: later.toISOString() });
    expect(await events(db, "profile_refreshed")).toEqual([{ person: a, data: {} }]);
    expect(await dueRefreshes(db, new Date(AT.getTime() + 40 * DAY))).toEqual([]); // the 4 months start at the refresh
    expect(await dueRefreshes(db, new Date("2027-04-11T00:00:00Z"))).toEqual([]);
    // due again 4 months after the refresh; the old ask is older than the last confirmation, so it does not hold the mail back
    const again = new Date("2027-04-15T00:00:00Z");
    expect(await dueRefreshes(db, again)).toEqual([{ personId: a }]);
    expect(await claimRefresh(db, a, again)).toBe(true);
  });

  it("never reaches a mentor who opted out, one who never signed up, or a person with no profile", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("C"), mentorRow("D")]);
    const out = await signedUp(db, "Person A", "2026-01-01");
    const ok = await signedUp(db, "Person B", "2026-01-01");
    const unconfirmed = await idOf(db, "Person C");
    await optOut(db, { personId: out }, "stop_link");
    expect(await dueRefreshes(db, AT)).toEqual([{ personId: ok }]);
    expect(await claimRefresh(db, unconfirmed, AT)).toBe(false);
    await markRefreshed(db, unconfirmed, AT); // nothing to refresh: no event
    await markRefreshed(db, await idOf(db, "Person D"), AT);
    expect(await events(db, "profile_refreshed")).toEqual([]);
  });

  it("a profile whose answers came from the kit (confirmed_at null) is never due", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-01-01");
    await run(db, "UPDATE pool_mentor_profile SET confirmed_at = NULL WHERE person_id = ?", a);
    expect(await dueRefreshes(db, AT)).toEqual([]);
    expect(await claimRefresh(db, a, AT)).toBe(false);
  });

  it("profileLink and freshLink are the mentor's own page plus a path", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const own = await mentorLink(db, a);
    expect(await profileLink(db, a)).toBe(`${own}/profile`);
    expect(await freshLink(db, a)).toBe(`${own}/fresh`);
  });
});

dbDescribe("the refresh pages", () => {
  it("/fresh: a GET only asks (one button, nothing changes); the POST refreshes and thanks with a link to the profile", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    const path = pathOf(await freshLink(db, a));
    const base = path.replace("/fresh", "");
    const page = await hit(db, "GET", path);
    expect(page.status).toBe(200);
    expect(page.body).toContain("Is your path still current?");
    expect(page.body).toContain("Yes, it's still current");
    expect(page.body).toContain(`<form method="post" action="${base}/fresh">`);
    await hit(db, "GET", path);
    expect((await profileOf(db, a))?.refreshed_at).toBeNull();
    expect(await events(db, "profile_refreshed")).toEqual([]);

    const post = await hit(db, "POST", path);
    expect(post.status).toBe(200);
    expect(post.body).toContain("Thanks!");
    expect(post.body).toContain("Your profile stays as it is.");
    expect(post.body).toContain(`href="${base}/profile"`);
    expect((await profileOf(db, a))?.refreshed_at).toBe(AT.toISOString());
    expect(await events(db, "profile_refreshed")).toHaveLength(1);
    expect(await dueRefreshes(db, AT)).toEqual([]);
  });

  it("sends someone who never signed up, or who has missing data (level C), to their usual page; opted out sees the opt-out page", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("B1"),
      mentorRow("C1", { name: "Carla Ruiz", emails: ["carla@example.com"], city: undefined, stages: undefined, current: { title: "Forward Deployed Engineer", area: "Tecnología", company: "Acme Corp", companyKind: "Empresa de software de IA" } }),
      mentorRow("O1"),
    ]);
    const b = await idOf(db, "Person B1");
    const c = await idOf(db, "Carla Ruiz");
    expect((await completeness(db, c)).level).toBe("C");
    await run(db, "INSERT INTO pool_mentor_profile (person_id, confirmed_at) VALUES (?, '2026-08-12')", c); // confirmed, yet level C
    for (const id of [b, c]) {
      const path = pathOf(await freshLink(db, id));
      const own = path.replace("/fresh", "");
      for (const [method, p] of [["GET", path], ["GET", `${own}/profile`], ["POST", path]] as const) {
        const r = await hit(db, method, p);
        expect(r.status, `${method} ${p}`).toBe(303);
        expect(r.headers.location).toBe(own);
      }
      expect((await profileOf(db, id))?.refreshed_at ?? null).toBeNull();
    }
    const o = await signedUp(db, "Person O1", "2026-08-12");
    await optOut(db, { personId: o }, "stop_link");
    const path = pathOf(await freshLink(db, o));
    for (const p of [path, path.replace("/fresh", "/profile")]) {
      const r = await hit(db, "GET", p);
      expect(r.status).toBe(200);
      expect(r.body).toContain("We will not write to you");
    }
    const post = await hit(db, "POST", path); // the same as every other POST of an opted-out person: back to their page
    expect(post.status).toBe(303);
    expect(post.headers.location).toBe(path.replace("/fresh", ""));
    expect((await profileOf(db, o))?.refreshed_at).toBeNull();
  });

  it("/profile shows the B form prefilled with the heading 'Review your profile' for a ready mentor, and a GET changes nothing", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    expect((await completeness(db, a)).level).toBe("ready");
    const path = pathOf(await profileLink(db, a));
    const base = path.replace("/profile", "");
    const page = await hit(db, "GET", path);
    expect(page.status).toBe(200);
    expect(title(page)).toBe("Routes: review your profile");
    expect(page.body).toContain("<h1>Review your profile</h1>");
    expect(page.body).toContain("What we already know about you");
    expect(page.body).toContain(`<form method="post" action="${base}/profile">`);
    expect(page.body).toContain('value="Pasar de datos a consultoria"');
    expect(page.body).toMatch(/value="Preparar entrevistas" checked/);
    expect(page.body).toMatch(/name="callsPerMonth" value="2" checked/);
    expect(page.body).toMatch(/name="audience" value="anyone" checked/);
    const before = await profileOf(db, a);
    await hit(db, "GET", path);
    expect(await profileOf(db, a)).toEqual(before);
    expect(await events(db, "profile_refreshed")).toEqual([]);
  });

  it("POST /profile saves as the B confirm does and refreshes; wrong answers save nothing and do not refresh", async () => {
    const db = await memdb();
    await people(db);
    const a = await signedUp(db, "Person A", "2026-08-12");
    const path = pathOf(await profileLink(db, a));
    const base = path.replace("/profile", "");

    const bad = await hit(db, "POST", path, form({ topic: "", callsPerMonth: "2", audience: ["anyone"] })); // nothing to help with
    expect(bad.status).toBe(303);
    expect(bad.headers.location).toBe(`${path}?m=invalid`);
    expect((await profileOf(db, a))?.refreshed_at).toBeNull();
    expect((await hit(db, "GET", `${path}?m=invalid`)).body).toContain("Check your answers");

    const ok = await hit(db, "POST", path, form({ helpTypes: ["Preparar entrevistas", "Revisar CV, portfolio o perfil"], topic: "Un nuevo camino", callsPerMonth: "3", audience: ["anyone", "same_city"] }));
    expect(ok.status).toBe(303);
    expect(ok.headers.location).toBe(`${base}?m=saved`);
    expect(await get(db, "SELECT calls_per_month, topic, audience FROM pool_mentor_profile WHERE person_id = ?", a)).toMatchObject({ calls_per_month: 3, topic: "Un nuevo camino", audience: '["anyone","same_city"]' });
    expect(await profileOf(db, a)).toMatchObject({ refreshed_at: AT.toISOString() });
    expect(await events(db, "profile_refreshed")).toHaveLength(1);
    expect(await dueRefreshes(db, new Date("2027-04-11T00:00:00Z"))).toEqual([]);
  });

  it("answers 404 to another kind of token or a bad one, and 405 to a wrong method", async () => {
    const db = await memdb();
    const { a } = await people(db);
    const secret = await getSecret(db);
    const r = await booked(db, a);
    for (const url of [`/mentor/${makeToken(secret, "r", r)}/fresh`, `/mentor/${makeToken(secret, "v", r)}/profile`, "/mentor/nope/fresh", "/mentor/nope/profile"]) {
      expect((await hit(db, "GET", url)).status, url).toBe(404);
      expect((await hit(db, "POST", url)).status, url).toBe(404);
    }
    const own = pathOf(await mentorLink(db, a));
    expect((await hit(db, "PUT", `${own}/fresh`)).status).toBe(405);
  });
});
