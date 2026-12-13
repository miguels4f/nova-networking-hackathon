import mysql from "mysql2/promise";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSlot, proposeSlots } from "../src/booking";
import { all, get, openDb, poolOptions, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { mentorContact } from "../src/outreach";
import {
  PAIR_WINDOW_DAYS,
  RequestRefused,
  SEEKER_CAP,
  SEEKER_WINDOW_DAYS,
  ScheduleError,
  SlotError,
  MAX_SLOTS,
  acceptRequest,
  declineRequest,
  mentorBookedTimes,
  recordRequest,
  scheduleRequest,
  seekerMeetingsInWindow,
  seekerUpdates,
  setRequestStatus,
} from "../src/requests";
import { optOut } from "../src/suppression";
import { dbDescribe, freshDatabase, memdb, mentorRow, onboard } from "./helpers";

afterEach(() => vi.unstubAllEnvs());

// POOL_NOW in tests is 2026-12-12, a Saturday (midnight UTC). Monday 14 Dec is CET (+01:00).
const NOW = new Date("2026-12-12T10:00:00+01:00");
const MON_9 = "2026-12-14T09:00:00+01:00";
const MON_9_30 = "2026-12-14T09:30:00+01:00";
const MON_10 = "2026-12-14T10:00:00+01:00";
const DAY = 24 * 60 * 60_000;
const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;
const rejected = async (p: Promise<unknown>) => ((await p.then(() => null, (e: unknown) => e)) as { reason?: string; code?: string; message?: string } | null);

/** Mentors A, B, C: complete enough to receive requests and not onboarded (cap 1 each). */
async function mentors(db: Db) {
  await importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("C")]);
  return { a: await idOf(db, "Person A"), b: await idOf(db, "Person B"), c: await idOf(db, "Person C") };
}

describe("checkSlot", () => {
  const ok = (when: string, opts = {}) => checkSlot(when, { now: NOW, ...opts });
  const code = (when: string, opts = {}) => {
    try {
      ok(when, opts);
    } catch (err) {
      return (err as Error).message;
    }
    return "none";
  };

  it("returns the normalised Madrid ISO of the instant, as proposeSlots writes it", () => {
    expect(ok(MON_9)).toBe(MON_9);
    expect(ok("2026-12-14T08:00:00Z")).toBe(MON_9);
    expect(ok("2026-12-14T09:30:00.000+01:00")).toBe(MON_9_30);
    expect(ok("2026-12-14T03:00:00-05:00")).toBe(MON_9);
    for (const slot of proposeSlots(NOW, 12)) expect(ok(slot)).toBe(slot);
  });

  it("refuses with one code each", () => {
    expect(code("tomorrow")).toBe("bad_time");
    expect(code("2026-12-14T09:00:00")).toBe("bad_time"); // no offset
    expect(code("2026-02-30T09:00:00+01:00")).toBe("bad_time");
    expect(code("2026-12-12T09:30:00+01:00")).toBe("time_in_past"); // Saturday morning, before NOW
    expect(code("2026-12-12T10:00:00+01:00")).toBe("time_in_past"); // NOW itself
    expect(code("2026-12-28T09:00:00+01:00")).toBe("too_far"); // 16 days
    expect(code("2026-12-26T09:00:00+01:00", { horizonDays: 30, weekends: true })).toBe("none");
    expect(code("2026-12-28T09:00:00+01:00", { horizonDays: 30 })).toBe("none");
    expect(code("2026-12-14T08:30:00+01:00")).toBe("outside_window");
    expect(code("2026-12-14T20:00:00+01:00")).toBe("outside_window");
    expect(code("2026-12-14T19:30:00+01:00")).toBe("none");
    expect(code("2026-12-19T10:00:00+01:00")).toBe("outside_window"); // Saturday
    expect(code("2026-12-19T10:00:00+01:00", { weekends: true })).toBe("none");
    expect(code("2026-12-14T09:15:00+01:00")).toBe("off_grid");
    expect(code("2026-12-14T09:00:30+01:00")).toBe("off_grid");
  });

  it("weekends follow POOL_CALL_WEEKENDS unless the option says otherwise; the horizon is 14 days by default", () => {
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    expect(code("2026-12-19T10:00:00+01:00")).toBe("none");
    expect(code("2026-12-19T10:00:00+01:00", { weekends: false })).toBe("outside_window");
    expect(code("2026-12-26T10:00:00+01:00")).toBe("none"); // exactly 14 days and a bit: inside
    expect(code("2026-12-27T10:00:00+01:00")).toBe("too_far");
  });
});

dbDescribe("recordRequest: the pair rule and the seeker cap", () => {
  it("one ask per pair inside PAIR_WINDOW_DAYS, whatever happened to the first, and the refusals come in the documented order", async () => {
    const db = await memdb();
    const { a, b } = await mentors(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: a });
    await setRequestStatus(db, r1, "declined");
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked"); // c) after a decline
    expect(await rejected(recordRequest(db, { seekerId: "s1", mentorId: a }))).toBeInstanceOf(RequestRefused);
    await setRequestStatus(db, r1, "expired");
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked");
    await setRequestStatus(db, r1, "accepted");
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked");
    // Another seeker may ask the same mentor, another mentor may be asked by the same seeker.
    expect(await recordRequest(db, { seekerId: "s2", mentorId: a })).toBeTruthy();
    expect(await recordRequest(db, { seekerId: "s1", mentorId: b })).toBeTruthy();

    // Order: unknown_mentor, already_asked, opted_out, seeker_cap, at_cap.
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: "nope" })))?.reason).toBe("unknown_mentor");
    await optOut(db, { personId: a }, "manual");
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked"); // inside the month, whatever the mentor did since
    expect((await rejected(recordRequest(db, { seekerId: "s3", mentorId: a })))?.reason).toBe("opted_out"); // nobody asked yet: the opt-out shows
  });

  it("the same mentor may be asked again after PAIR_WINDOW_DAYS: 29 days later no, 30 and 31 days later yes", async () => {
    expect(PAIR_WINDOW_DAYS).toBe(30);
    const db = await memdb();
    const { a } = await mentors(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: a }); // 2026-12-12
    await setRequestStatus(db, r1, "declined");
    vi.stubEnv("POOL_NOW", "2027-01-10"); // 29 days later
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked");
    vi.stubEnv("POOL_NOW", "2027-01-11"); // 30 days later: no longer inside the window
    const r2 = await recordRequest(db, { seekerId: "s1", mentorId: a });
    expect(r2).not.toBe(r1);
    await setRequestStatus(db, r2, "accepted"); // whatever the earlier answer was: an accept does not block a later ask either
    vi.stubEnv("POOL_NOW", "2027-02-11"); // 31 days after r2
    expect(await recordRequest(db, { seekerId: "s1", mentorId: a })).toBeTruthy();
    expect(await all(db, "SELECT 1 FROM pool_request WHERE seeker_id = 's1' AND mentor_id = ?", a)).toHaveLength(3);
  });

  it("two requests for the same pair at once: exactly one is recorded, the other is already_asked", async () => {
    const db = await memdb();
    const { a } = await mentors(db);
    const results = await Promise.allSettled([recordRequest(db, { seekerId: "s1", mentorId: a }), recordRequest(db, { seekerId: "s1", mentorId: a })]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(RequestRefused);
    expect((lost.reason as RequestRefused).reason).toBe("already_asked");
    expect(await all(db, "SELECT 1 FROM pool_request WHERE seeker_id = 's1'")).toHaveLength(1);
  });

  it("already_asked comes before seeker_cap, and seeker_cap before at_cap", async () => {
    const db = await memdb();
    const { a, b, c } = await mentors(db);
    for (let i = 0; i < SEEKER_CAP; i++) await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, scheduled_for, scheduled_at) VALUES (?, 's1', ?, 'accepted', '2026-12-10', ?, ?)", `m${i}`, a, MON_9, "2026-12-10T10:00:00.000Z");
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: a })))?.reason).toBe("already_asked");
    // b is at its own cap (one open request from somebody else), and s1 is capped too: the seeker's cap is reported first.
    await recordRequest(db, { seekerId: "s9", mentorId: b });
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: b })))?.reason).toBe("seeker_cap");
    expect((await rejected(recordRequest(db, { seekerId: "s2", mentorId: b })))?.reason).toBe("at_cap");
    expect(await recordRequest(db, { seekerId: "s2", mentorId: c })).toBeTruthy();
  });

  it("d) 10 schedules inside 14 days block recordRequest and scheduleRequest; one from 15 days ago does not count", async () => {
    const db = await memdb();
    const { a, b, c } = await mentors(db);
    const at = new Date(Date.UTC(2026, 11, 12, 0, 0, 0)); // the pinned clock: POOL_NOW = 2026-12-12
    const iso = (daysBefore: number) => new Date(at.getTime() - daysBefore * DAY).toISOString();
    const scheduled = (id: string, daysBefore: number) =>
      run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots, scheduled_for, scheduled_at) VALUES (?, 's1', ?, 'accepted', '2026-12-01', ?, ?, ?)", id, a, JSON.stringify([MON_9]), MON_9, iso(daysBefore));
    for (let i = 0; i < SEEKER_CAP - 1; i++) await scheduled(`m${i}`, 1 + i); // 1 to 9 days ago
    await scheduled("old", SEEKER_WINDOW_DAYS + 1); // 15 days ago: outside the window
    expect(await seekerMeetingsInWindow(db, "s1")).toBe(SEEKER_CAP - 1);
    expect(await seekerMeetingsInWindow(db, "s1", at)).toBe(SEEKER_CAP - 1);
    expect(await seekerMeetingsInWindow(db, "s2")).toBe(0);
    // An accepted request of s1 to mentor b that is not scheduled yet.
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots) VALUES ('open', 's1', ?, 'accepted', '2026-12-11', ?)", b, JSON.stringify([MON_9, MON_10]));

    await scheduled("tenth", 2); // the 10th inside 14 days
    expect(await seekerMeetingsInWindow(db, "s1")).toBe(SEEKER_CAP);
    expect((await rejected(recordRequest(db, { seekerId: "s1", mentorId: c })))?.reason).toBe("seeker_cap");
    expect((await rejected(scheduleRequest(db, { requestId: "open", seekerId: "s1", when: MON_9, now: at })))?.code).toBe("seeker_cap");
    expect(await get(db, "SELECT scheduled_at FROM pool_request WHERE id = 'open'")).toEqual({ scheduled_at: null });

    // Move the tenth out of the window: both pass again.
    await run(db, "UPDATE pool_request SET scheduled_at = ? WHERE id = 'tenth'", iso(SEEKER_WINDOW_DAYS + 1));
    expect(await seekerMeetingsInWindow(db, "s1")).toBe(SEEKER_CAP - 1);
    expect(await recordRequest(db, { seekerId: "s1", mentorId: c })).toBeTruthy();
    expect(await scheduleRequest(db, { requestId: "open", seekerId: "s1", when: MON_9, now: at })).toMatchObject({ already: false });
    expect(await seekerMeetingsInWindow(db, "s1")).toBe(SEEKER_CAP);
  });

  it("a request without a schedule never counts: pending, declined, accepted but not scheduled", async () => {
    const db = await memdb();
    const { a, b, c } = await mentors(db);
    await recordRequest(db, { seekerId: "s1", mentorId: a });
    const declined = await recordRequest(db, { seekerId: "s1", mentorId: b });
    await setRequestStatus(db, declined, "declined");
    await acceptRequest(db, await recordRequest(db, { seekerId: "s1", mentorId: c }), [MON_9]);
    expect(await seekerMeetingsInWindow(db, "s1")).toBe(0);
  });
});

dbDescribe("mentorBookedTimes", () => {
  it("returns only this mentor's accepted, scheduled and not cancelled chats, soonest first, as times only", async () => {
    const db = await memdb();
    const { a, b } = await mentors(db);
    const row = (id: string, mentor: string, status: string, when: string | null, cancelled: string | null = null) =>
      run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots, scheduled_for, cancelled_at) VALUES (?, ?, ?, ?, '2026-12-01', ?, ?, ?)", id, `s-${id}`, mentor, status, when ? JSON.stringify([when]) : null, when, cancelled);
    await row("later", a, "accepted", MON_10);
    await row("sooner", a, "accepted", MON_9);
    await row("cancelled", a, "accepted", MON_9_30, "2026-12-11T10:00:00.000Z");
    await row("offered", a, "accepted", null); // accepted, the seeker has not picked yet
    await row("pending", a, "sent", null);
    await row("other", b, "accepted", "2026-12-15T12:00:00+01:00");
    expect(await mentorBookedTimes(db, a)).toEqual([MON_9, MON_10]);
    expect(await mentorBookedTimes(db, "nobody")).toEqual([]);
  });
});

dbDescribe("acceptRequest", () => {
  const sent = async (db: Db) => {
    const { a } = await mentors(db);
    return { a, r: await recordRequest(db, { seekerId: "s1", mentorId: a }) };
  };

  it("stores the distinct slots in order, sets the status and logs the accepted event once", async () => {
    const db = await memdb();
    const { a, r } = await sent(db);
    expect(await acceptRequest(db, r, [MON_10, MON_9, "2026-12-14T08:00:00Z"], { now: NOW })).toBe(true); // the third is MON_9 again
    expect(await get(db, "SELECT status, answered_at, slots FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "accepted", answered_at: "2026-12-12", slots: JSON.stringify([MON_9, MON_10]) });
    expect(await all(db, "SELECT person_id, data FROM pool_event WHERE type = 'accepted'")).toEqual([{ person_id: a, data: JSON.stringify({ requestId: r, seekerId: "s1" }) }]);
  });

  it("refuses with SlotError codes and leaves the request pending", async () => {
    const db = await memdb();
    const { r } = await sent(db);
    const code = async (slots: string[]) => {
      const err = await rejected(acceptRequest(db, r, slots, { now: NOW }));
      expect(err).toBeInstanceOf(SlotError);
      return err!.code;
    };
    expect(await code([])).toBe("no_slots");
    expect(await code(["2026-12-14T09:00:00+01:00", "nonsense"])).toBe("bad_slot");
    expect(await code(["2026-12-14T09:15:00+01:00"])).toBe("bad_slot");
    expect(await code(["2026-12-11T09:00:00+01:00"])).toBe("bad_slot"); // past
    expect(await code(["2026-12-14T08:00:00+01:00"])).toBe("bad_slot"); // outside the window
    expect(MAX_SLOTS).toBe(5); // product owner, 13 Dec
    expect(await code(["2026-12-14T09:00:00+01:00", "2026-12-14T09:30:00+01:00", "2026-12-14T10:00:00+01:00", "2026-12-14T10:30:00+01:00", "2026-12-14T11:00:00+01:00", "2026-12-14T11:30:00+01:00"])).toBe("too_many_slots");
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "sent", slots: null });
    // Five distinct is fine, and the same slot written twice counts once.
    const five = ["09:00", "09:30", "10:00", "10:30", "11:00"].map((t) => `2026-12-14T${t}:00+01:00`);
    expect(await acceptRequest(db, r, [...five, five[0]], { now: NOW })).toBe(true);
  });

  it("weekends only when allowed", async () => {
    const db = await memdb();
    const { r } = await sent(db);
    expect((await rejected(acceptRequest(db, r, ["2026-12-19T10:00:00+01:00"], { now: NOW })))?.code).toBe("bad_slot");
    expect(await acceptRequest(db, r, ["2026-12-19T10:00:00+01:00"], { now: NOW, weekends: true })).toBe(true);
  });

  it("returns false when nothing changed: already answered or unknown; an answer never flips", async () => {
    const db = await memdb();
    const { r } = await sent(db);
    expect(await acceptRequest(db, "r_missing", [MON_9], { now: NOW })).toBe(false);
    expect(await acceptRequest(db, r, [MON_9], { now: NOW })).toBe(true);
    expect(await acceptRequest(db, r, [MON_10], { now: NOW })).toBe(false);
    expect(await get(db, "SELECT slots FROM pool_request WHERE id = ?", r)).toEqual({ slots: JSON.stringify([MON_9]) });
    expect(await all(db, "SELECT 1 FROM pool_event WHERE type = 'accepted'")).toHaveLength(1);
    const declined = await recordRequest(db, { seekerId: "s1", mentorId: await idOf(db, "Person B") });
    await setRequestStatus(db, declined, "declined");
    expect(await acceptRequest(db, declined, [MON_9], { now: NOW })).toBe(false);
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", declined)).toMatchObject({ status: "declined", slots: null });
  });
});

dbDescribe("declineRequest", () => {
  it("declines a pending request once and logs the event; an accepted request is never overwritten", async () => {
    const db = await memdb();
    const { a, b } = await mentors(db);
    const r = await recordRequest(db, { seekerId: "s1", mentorId: a });
    expect(await declineRequest(db, r)).toBe(true);
    expect(await get(db, "SELECT status, answered_at FROM pool_request WHERE id = ?", r)).toEqual({ status: "declined", answered_at: "2026-12-12" });
    expect(await declineRequest(db, r)).toBe(false);
    expect(await all(db, "SELECT 1 FROM pool_event WHERE type = 'declined'")).toHaveLength(1);

    const r2 = await recordRequest(db, { seekerId: "s1", mentorId: b });
    expect(await acceptRequest(db, r2, [MON_9], { now: NOW })).toBe(true);
    expect(await declineRequest(db, r2)).toBe(false);
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", r2)).toEqual({ status: "accepted", slots: JSON.stringify([MON_9]) });
    expect(await all(db, "SELECT 1 FROM pool_event WHERE type = 'declined'")).toHaveLength(1); // no event for a request that did not change
    expect(await declineRequest(db, "r_missing")).toBe(false);
  });
});

dbDescribe("seekerUpdates", () => {
  it("a) a decline never reaches the seeker: sent, declined and expired give nothing; the accepted one is returned", async () => {
    const db = await memdb();
    const { a, b, c } = await mentors(db);
    await importRows(db, [mentorRow("D"), mentorRow("E")]);
    const d = await idOf(db, "Person D");
    const sent = await recordRequest(db, { seekerId: "s1", mentorId: a });
    const declined = await recordRequest(db, { seekerId: "s1", mentorId: b });
    await setRequestStatus(db, declined, "declined");
    const expired = await recordRequest(db, { seekerId: "s1", mentorId: c });
    await setRequestStatus(db, expired, "expired");
    expect(await seekerUpdates(db, "s1")).toEqual([]);

    const accepted = await recordRequest(db, { seekerId: "s1", mentorId: d });
    await acceptRequest(db, accepted, [MON_10, MON_9], { now: NOW });
    const updates = await seekerUpdates(db, "s1", NOW);
    expect(updates).toEqual([{ requestId: accepted, mentorId: d, slots: [MON_9, MON_10], scheduledFor: null, cancelledBy: null, answeredAt: "2026-12-12", scheduledAt: null, cancelledAt: null, mentorConfirmedAt: null }]);
    const ids = JSON.stringify(updates);
    for (const hidden of [sent, declined, expired, a, b, c]) expect(ids).not.toContain(hidden);
    expect(await seekerUpdates(db, "s2", NOW)).toEqual([]); // another seeker sees nothing
  });

  it("returns only future slots ascending, the scheduled one, ordered by answer time then id", async () => {
    const db = await memdb();
    const { a, b } = await mentors(db);
    const slots = JSON.stringify(["2026-12-14T10:00:00+01:00", "2026-12-14T09:00:00+01:00", "2026-12-14T09:30:00+01:00"]);
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, answered_at, slots) VALUES ('r_b', 's1', ?, 'accepted', '2026-12-01', '2026-12-05', ?)", a, slots);
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, answered_at, slots, scheduled_for, scheduled_at) VALUES ('r_a', 's1', ?, 'accepted', '2026-12-01', '2026-12-05', ?, ?, '2026-12-06T09:00:00.000Z')", b, slots, MON_9_30);
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, answered_at, slots) VALUES ('r_0', 's1', ?, 'accepted', '2026-12-01', '2026-12-04', NULL)", a);
    const updates = await seekerUpdates(db, "s1", new Date("2026-12-14T08:15:00Z")); // 09:15 Madrid: the 09:00 slot has passed
    expect(updates.map((u) => u.requestId)).toEqual(["r_0", "r_a", "r_b"]);
    expect(updates[0]).toMatchObject({ slots: [], scheduledFor: null });
    expect(updates[1]).toMatchObject({ slots: [MON_9_30, MON_10], scheduledFor: MON_9_30 });
    expect(updates[2].slots).toEqual([MON_9_30, MON_10]);
  });
});

dbDescribe("scheduleRequest", () => {
  async function accepted(db: Db, slots = [MON_9, MON_9_30, MON_10]) {
    const { a } = await mentors(db);
    const r = await recordRequest(db, { seekerId: "s1", mentorId: a });
    await acceptRequest(db, r, slots, { now: NOW });
    return { a, r };
  }

  it("schedules one of the offered slots: stores it, when it was approved, and logs meeting_scheduled with ids only", async () => {
    const db = await memdb();
    const { a, r } = await accepted(db);
    const done = await scheduleRequest(db, { requestId: r, seekerId: "s1", when: "2026-12-14T08:30:00Z", now: NOW }); // the same instant as MON_9_30, written in UTC
    expect(done).toEqual({ requestId: r, mentorId: a, scheduledFor: MON_9_30, already: false });
    expect(await get(db, "SELECT scheduled_for, scheduled_at FROM pool_request WHERE id = ?", r)).toEqual({ scheduled_for: MON_9_30, scheduled_at: NOW.toISOString() });
    expect(await all(db, "SELECT person_id, data FROM pool_event WHERE type = 'meeting_scheduled'")).toEqual([{ person_id: a, data: JSON.stringify({ requestId: r, seekerId: "s1" }) }]);
    expect(await seekerMeetingsInWindow(db, "s1", NOW)).toBe(1);
    expect((await seekerUpdates(db, "s1", NOW))[0]).toMatchObject({ scheduledFor: MON_9_30 });
  });

  it("the same slot again returns the existing result with already: true; another slot is already_scheduled", async () => {
    const db = await memdb();
    const { a, r } = await accepted(db);
    await scheduleRequest(db, { requestId: r, seekerId: "s1", when: MON_9, now: NOW });
    expect(await scheduleRequest(db, { requestId: r, seekerId: "s1", when: "2026-12-14T08:00:00Z", now: NOW })).toEqual({ requestId: r, mentorId: a, scheduledFor: MON_9, already: true });
    expect((await rejected(scheduleRequest(db, { requestId: r, seekerId: "s1", when: MON_10, now: NOW })))?.code).toBe("already_scheduled");
    expect(await all(db, "SELECT 1 FROM pool_event WHERE type = 'meeting_scheduled'")).toHaveLength(1);
    expect(await get(db, "SELECT scheduled_for FROM pool_request WHERE id = ?", r)).toEqual({ scheduled_for: MON_9 });
  });

  it("b) a declined request, another seeker's request and an unknown id all throw the same not_found", async () => {
    const db = await memdb();
    const { r } = await accepted(db);
    const declined = await recordRequest(db, { seekerId: "s1", mentorId: await idOf(db, "Person B") });
    await setRequestStatus(db, declined, "declined");
    const pending = await recordRequest(db, { seekerId: "s1", mentorId: await idOf(db, "Person C") });
    const errors = [
      await rejected(scheduleRequest(db, { requestId: declined, seekerId: "s1", when: MON_9, now: NOW })),
      await rejected(scheduleRequest(db, { requestId: r, seekerId: "s2", when: MON_9, now: NOW })),
      await rejected(scheduleRequest(db, { requestId: "r_unknown", seekerId: "s1", when: MON_9, now: NOW })),
      await rejected(scheduleRequest(db, { requestId: pending, seekerId: "s1", when: MON_9, now: NOW })),
    ];
    for (const err of errors) {
      expect(err).toBeInstanceOf(ScheduleError);
      expect(err!.code).toBe("not_found");
      expect(err!.message).toBe(errors[0]!.message);
    }
    expect(await get(db, "SELECT scheduled_at FROM pool_request WHERE id = ?", r)).toEqual({ scheduled_at: null });
  });

  it("refuses a slot that was not offered, one in the past, and a mentor who opted out", async () => {
    const db = await memdb();
    const { a, r } = await accepted(db);
    const code = async (when: string, at = NOW) => (await rejected(scheduleRequest(db, { requestId: r, seekerId: "s1", when, now: at })))?.code;
    expect(await code("2026-12-14T10:30:00+01:00")).toBe("bad_slot"); // never offered
    expect(await code("garbage")).toBe("bad_slot");
    expect(await code(MON_9, new Date("2026-12-14T08:00:00Z"))).toBe("bad_slot"); // offered, but it is 09:00 now
    expect(await code(MON_9, new Date("2026-12-14T09:00:00Z"))).toBe("bad_slot"); // and later
    await optOut(db, { personId: a }, "manual");
    expect(await code(MON_9)).toBe("unavailable");
    expect(await get(db, "SELECT scheduled_for FROM pool_request WHERE id = ?", r)).toEqual({ scheduled_for: null });
  });

  it("two schedules at once for one seeker cannot both pass the cap", async () => {
    const db = await memdb();
    const { a, b } = await mentors(db);
    for (let i = 0; i < SEEKER_CAP - 1; i++) await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots, scheduled_for, scheduled_at) VALUES (?, 's1', ?, 'accepted', '2026-12-10', '[]', ?, ?)", `m${i}`, a, MON_9, "2026-12-11T10:00:00.000Z");
    for (const id of ["x1", "x2"]) await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots) VALUES (?, 's1', ?, 'accepted', '2026-12-11', ?)", id, b, JSON.stringify([MON_9]));
    const results = await Promise.allSettled(["x1", "x2"].map((requestId) => scheduleRequest(db, { requestId, seekerId: "s1", when: MON_9, now: NOW })));
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await seekerMeetingsInWindow(db, "s1", NOW)).toBe(SEEKER_CAP);
  });
});

dbDescribe("mentorContact", () => {
  const COMMUNITIES = [{ id: "test", kind: "other" as const, name: "Test", provides: "mentors" as const }];

  it("i) skips a suppressed email, and reports the first name, sources, opt-out and first time", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { emails: ["a1@example.com", "a2@example.com"] })], COMMUNITIES);
    const id = await idOf(db, "Person A");
    expect(await mentorContact(db, id)).toMatchObject({ email: "a1@example.com", firstName: "Person", sources: ["community:test"], novaSource: false, optedOut: false, firstTime: true });
    await optOut(db, { email: "a1@example.com" }, "manual");
    const after = await mentorContact(db, id);
    expect(after.email).toBe("a2@example.com");
    expect(after.optedOut).toBe(true); // the person is on the list too: the caller must not send
    await optOut(db, { email: "a2@example.com" }, "manual");
    expect((await mentorContact(db, id)).email).toBeNull();
  });

  it("firstTime is false once the mentor is ready; no name gives null", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B", { name: undefined })], COMMUNITIES);
    const a = await onboard(db, "Person A");
    expect((await mentorContact(db, a)).firstTime).toBe(false);
    const b = (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name IS NULL"))!.id;
    expect((await mentorContact(db, b)).firstName).toBeNull();
  });

  it("i) flags a Nova source", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("N", { source: "nova", legalBasis: "legitimate_interest", membership: undefined })]);
    const c = await mentorContact(db, await idOf(db, "Person N"));
    expect(c).toMatchObject({ novaSource: true, sources: ["nova"], contactOrigin: "We have your contact from your professional profile on Nova." });
  });

  it("i) the origin sentence follows the source of the chosen email and the legal basis", async () => {
    const db = await memdb();
    await importRows(
      db,
      [
        mentorRow("Consent", { legalBasis: "consent" }),
        mentorRow("Agreement", { legalBasis: "community_agreement" }),
        mentorRow("Kit", { source: "kit", legalBasis: "synthetic", membership: undefined }),
        mentorRow("Own", { source: "mentor", legalBasis: "consent", membership: undefined }),
      ],
      COMMUNITIES,
    );
    const origin = async (name: string) => (await mentorContact(db, await idOf(db, name))).contactOrigin;
    expect(await origin("Person Consent")).toBe("We have your email because you gave it to us to take part in Routes (Test).");
    expect(await origin("Person Agreement")).toBe("We have your email because you are part of Test, which shared it with Routes.");
    expect(await origin("Person Kit")).toBe("We have this email from Nova's sample survey (synthetic data).");
    expect(await origin("Person Own")).toBe("We have your email because you gave it to us on Routes.");
  });

  it("the sentence comes from the source of the email that is chosen, not of another record", async () => {
    const db = await memdb();
    // The same person is in a consent community (email 1) and in Nova (email 2); email 1 gets suppressed, so email 2 is chosen.
    await importRows(db, [mentorRow("M", { emails: ["m1@example.com"], legalBasis: "consent" })], COMMUNITIES);
    await importRows(db, [mentorRow("M", { source: "nova", legalBasis: "legitimate_interest", membership: undefined, emails: ["m2@example.com"], linkTo: { source: "community:test", sourceKey: "M" } })]);
    const id = await idOf(db, "Person M");
    expect(await mentorContact(db, id)).toMatchObject({ email: "m1@example.com", novaSource: true, contactOrigin: "We have your email because you gave it to us to take part in Routes (Test)." });
    await optOut(db, { email: "m1@example.com" }, "manual");
    expect(await mentorContact(db, id)).toMatchObject({ email: "m2@example.com", contactOrigin: "We have your contact from your professional profile on Nova." });
  });

  it("an unknown source gives the generic alumni sentence", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("G", { membership: undefined })]); // community:test is not in pool_community
    expect((await mentorContact(db, await idOf(db, "Person G"))).contactOrigin).toBe("We have your email from an alumni community.");
  });
});

dbDescribe("migration of pool_request", () => {
  it("adds slots, scheduled_for, scheduled_at and the request_seeker index to a store that has the old table, keeping its rows", async () => {
    const url = await freshDatabase();
    const old = await mysql.createConnection(poolOptions(url));
    const tail = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin";
    await old.query(`CREATE TABLE pool_person (id VARCHAR(191) NOT NULL, name TEXT, city TEXT, country TEXT, languages TEXT, roles TEXT NOT NULL DEFAULT ('["mentor"]'), created_at VARCHAR(191) NOT NULL, updated_at VARCHAR(191) NOT NULL, PRIMARY KEY (id)) ${tail}`);
    await old.query(`CREATE TABLE pool_request (id VARCHAR(191) NOT NULL, seeker_id VARCHAR(191) NOT NULL, mentor_id VARCHAR(191) NOT NULL, message TEXT, cited TEXT, status VARCHAR(16) NOT NULL, created_at VARCHAR(191) NOT NULL, answered_at VARCHAR(191), PRIMARY KEY (id), KEY request_mentor (mentor_id, created_at)) ${tail}`);
    await old.query("INSERT INTO pool_person (id, created_at, updated_at) VALUES ('p_old', '2026-12-01', '2026-12-01')");
    await old.query("INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES ('r_old', 's1', 'p_old', 'accepted', '2026-12-01')");
    await old.end();
    const db = await openDb(url);
    await (await openDb(url)).close(); // a second open must not fail
    expect(await get(db, "SELECT id, status, slots, scheduled_for, scheduled_at FROM pool_request")).toEqual({ id: "r_old", status: "accepted", slots: null, scheduled_for: null, scheduled_at: null });
    expect(await get(db, "SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'pool_request' AND index_name = 'request_seeker'")).toBeTruthy();
    expect(await seekerUpdates(db, "s1")).toEqual([
      { requestId: "r_old", mentorId: "p_old", slots: [], scheduledFor: null, cancelledBy: null, answeredAt: null, scheduledAt: null, cancelledAt: null, mentorConfirmedAt: null },
    ]);
    expect(await get(db, "SELECT intro_reminded_at, meeting_reminded_at, cancelled_at, cancelled_by FROM pool_request")).toEqual({ intro_reminded_at: null, meeting_reminded_at: null, cancelled_at: null, cancelled_by: null });
    // the attendance and no-show columns are added too
    expect(await get(db, "SELECT mentor_confirmed_at, seeker_confirmed_at, no_show_by, no_show_at FROM pool_request")).toEqual({ mentor_confirmed_at: null, seeker_confirmed_at: null, no_show_by: null, no_show_at: null });
    await db.close();
  });
});
