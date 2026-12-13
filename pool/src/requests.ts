import crypto from "node:crypto";
import { checkSlot } from "./booking";
import { all, clock, daysAgo, get, logEvent, now, parseJsonArray, run, tx, type Db } from "./db";
import { mentorCaps } from "./mentors";
import { personOptedOut } from "./suppression";
import type { RequestStatus } from "./types";

// Requests sent to mentors. The request flow writes through this module, so the cap logic is the
// same as the export's (mentorCaps).

export class RequestRefused extends Error {
  constructor(readonly reason: "unknown_mentor" | "opted_out" | "already_asked" | "seeker_cap" | "at_cap") {
    super(`Request refused: ${reason}`);
  }
}

/** A seeker has at most this many scheduled meetings in any SEEKER_WINDOW_DAYS (docs/IDEA.md, Reglas: limit per seeker). */
export const SEEKER_CAP = 10;
export const SEEKER_WINDOW_DAYS = 14;

const DAY_MS = 24 * 60 * 60_000;

/**
 * How many of the seeker's requests were scheduled (scheduled_at: when the seeker approved a slot) in the last
 * SEEKER_WINDOW_DAYS. A request without a schedule never counts: pending, declined, or accepted but not scheduled yet.
 */
export async function seekerMeetingsInWindow(db: Db, seekerId: string, at: Date = clock()): Promise<number> {
  const since = new Date(at.getTime() - SEEKER_WINDOW_DAYS * DAY_MS).toISOString();
  const row = await get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM pool_request WHERE seeker_id = ? AND scheduled_at IS NOT NULL AND scheduled_at >= ?", seekerId, since);
  return Number(row?.n ?? 0);
}

/** A seeker may ask the same mentor again only after this many days, whatever the earlier answer was (docs/DECISIONS.md, 12 Dec). */
export const PAIR_WINDOW_DAYS = 30;

const isDeadlock = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === "ER_LOCK_DEADLOCK";

/**
 * Records a request. Refusals, in this order: unknown_mentor, already_asked (a request from this seeker to this mentor
 * created in the last PAIR_WINDOW_DAYS, whatever happened to it and to the mentor since), opted_out, seeker_cap, at_cap.
 * The pair check and the insert run in one transaction that locks the seeker's rows (SELECT ... FOR UPDATE), so two
 * requests for the same pair at once cannot both pass; the one that loses a deadlock is retried and then sees the first.
 */
export async function recordRequest(db: Db, r: { seekerId: string; mentorId: string; message?: string; cited?: unknown }): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await tx(db, (db) => recordRequestLocked(db, r));
    } catch (err) {
      if (!isDeadlock(err) || attempt >= 2) throw err;
    }
  }
}

async function recordRequestLocked(db: Db, r: { seekerId: string; mentorId: string; message?: string; cited?: unknown }): Promise<string> {
  await all(db, "SELECT id FROM pool_request WHERE seeker_id = ? FOR UPDATE", r.seekerId);
  if (!(await get(db, "SELECT 1 AS x FROM pool_person WHERE id = ?", r.mentorId))) throw new RequestRefused("unknown_mentor");
  if (await get(db, "SELECT 1 AS x FROM pool_request WHERE seeker_id = ? AND mentor_id = ? AND created_at > ? LIMIT 1", r.seekerId, r.mentorId, daysAgo(PAIR_WINDOW_DAYS))) throw new RequestRefused("already_asked");
  if (await personOptedOut(db, r.mentorId)) throw new RequestRefused("opted_out");
  if ((await seekerMeetingsInWindow(db, r.seekerId)) >= SEEKER_CAP) throw new RequestRefused("seeker_cap");
  const caps = await mentorCaps(db, r.mentorId);
  if (caps.requestsThisMonth >= caps.capPerMonth) throw new RequestRefused("at_cap");
  const id = `r_${crypto.randomBytes(6).toString("hex")}`;
  await run(
    db,
    "INSERT INTO pool_request (id, seeker_id, mentor_id, message, cited, status, created_at) VALUES (?, ?, ?, ?, ?, 'sent', ?)",
    id,
    r.seekerId,
    r.mentorId,
    r.message ?? null,
    r.cited === undefined ? null : JSON.stringify(r.cited),
    now(),
  );
  await logEvent(db, "request_sent", { personId: r.mentorId, data: { requestId: id, seekerId: r.seekerId } });
  return id;
}

const EVENT_OF: Partial<Record<RequestStatus, string>> = { accepted: "accepted", declined: "declined", expired: "expired" };

export async function setRequestStatus(db: Db, id: string, status: RequestStatus): Promise<void> {
  const req = await get<{ mentor_id: string; seeker_id: string }>(db, "SELECT mentor_id, seeker_id FROM pool_request WHERE id = ?", id);
  if (!req) throw new Error(`Unknown request ${id}`);
  await run(db, "UPDATE pool_request SET status = ?, answered_at = ? WHERE id = ?", status, status === "sent" ? null : now(), id);
  const type = EVENT_OF[status];
  if (type) await logEvent(db, type, { personId: req.mentor_id, data: { requestId: id, seekerId: req.seeker_id } });
}

/**
 * The mentor declines. Only a request still 'sent' changes (a decline never overwrites an accept): returns true and logs
 * the event, or false when nothing changed (already answered, or unknown).
 */
export function declineRequest(db: Db, id: string): Promise<boolean> {
  return tx(db, async (db) => {
    const res = await run(db, "UPDATE pool_request SET status = 'declined', answered_at = ? WHERE id = ? AND status = 'sent'", now(), id);
    if (!res.affectedRows) return false;
    const req = (await get<{ mentor_id: string; seeker_id: string }>(db, "SELECT mentor_id, seeker_id FROM pool_request WHERE id = ?", id))!;
    await logEvent(db, "declined", { personId: req.mentor_id, data: { requestId: id, seekerId: req.seeker_id } });
    return true;
  });
}

/** How many times a mentor may offer when accepting (product owner, 13 Dec: at most 5). The accept page says the same. */
export const MAX_SLOTS = 5;

export class SlotError extends Error {
  constructor(readonly code: "no_slots" | "too_many_slots" | "bad_slot") {
    super(`Slots refused: ${code}`);
  }
}

/**
 * The mentor accepts and offers 1 to MAX_SLOTS (5) distinct half-hour slots (each one checked by checkSlot: future, within
 * 14 days, inside the window, on the grid). Throws SlotError (no_slots, too_many_slots, bad_slot). Only a request
 * still 'sent' changes: returns true, or false when nothing changed (already answered, or unknown).
 */
export async function acceptRequest(db: Db, id: string, slots: string[], opts: { now?: Date; weekends?: boolean } = {}): Promise<boolean> {
  if (!slots.length) throw new SlotError("no_slots");
  let normal: string[];
  try {
    normal = slots.map((s) => checkSlot(s, opts));
  } catch {
    throw new SlotError("bad_slot");
  }
  const distinct = [...new Set(normal)].sort((a, b) => Date.parse(a) - Date.parse(b));
  if (distinct.length > MAX_SLOTS) throw new SlotError("too_many_slots");
  return tx(db, async (db) => {
    const res = await run(db, "UPDATE pool_request SET status = 'accepted', answered_at = ?, slots = ? WHERE id = ? AND status = 'sent'", now(), JSON.stringify(distinct), id);
    if (!res.affectedRows) return false;
    const req = (await get<{ mentor_id: string; seeker_id: string }>(db, "SELECT mentor_id, seeker_id FROM pool_request WHERE id = ?", id))!;
    await logEvent(db, "accepted", { personId: req.mentor_id, data: { requestId: id, seekerId: req.seeker_id } });
    return true;
  });
}

/**
 * The mentor's Routes chats already booked (accepted, a slot approved by the seeker, not cancelled), as the stored
 * Madrid ISO starts, soonest first. Only times: the accept page shows them as busy and never says with whom.
 */
export async function mentorBookedTimes(db: Db, mentorId: string): Promise<string[]> {
  const rows = await all<{ scheduled_for: string }>(
    db,
    "SELECT scheduled_for FROM pool_request WHERE mentor_id = ? AND status = 'accepted' AND scheduled_for IS NOT NULL AND cancelled_at IS NULL",
    mentorId,
  );
  return rows.map((r) => r.scheduled_for).sort((a, b) => Date.parse(a) - Date.parse(b));
}

/** The times are what the notifications need: answeredAt is a date (YYYY-MM-DD), the others full UTC ISO instants; null when it never happened. */
export type SeekerUpdate = {
  requestId: string;
  mentorId: string;
  slots: string[];
  scheduledFor: string | null;
  cancelledBy: "mentor" | "seeker" | null;
  answeredAt: string | null;
  scheduledAt: string | null;
  cancelledAt: string | null;
  mentorConfirmedAt: string | null;
};

/**
 * What the seeker may hear: only the requests a mentor ACCEPTED, with the slots still in the future (ascending)
 * and the slot already approved, if any. A call cancelled from a mail link stays in the list (cancelledBy says who), so the
 * seeker learns of it; scheduledFor is kept. Rows in sent, declined or expired are never returned or hinted at: a
 * decline never reaches the seeker (docs/IDEA.md, Reglas: doble aceptación). Oldest answer first.
 */
export async function seekerUpdates(db: Db, seekerId: string, at: Date = clock()): Promise<SeekerUpdate[]> {
  const rows = await all<{
    id: string; mentor_id: string; slots: string | null; scheduled_for: string | null; cancelled_by: string | null;
    answered_at: string | null; scheduled_at: string | null; cancelled_at: string | null; mentor_confirmed_at: string | null;
  }>(
    db,
    "SELECT id, mentor_id, slots, scheduled_for, cancelled_by, answered_at, scheduled_at, cancelled_at, mentor_confirmed_at FROM pool_request WHERE seeker_id = ? AND status = 'accepted' ORDER BY answered_at, id",
    seekerId,
  );
  return rows.map((r) => ({
    requestId: r.id,
    mentorId: r.mentor_id,
    slots: parseJsonArray(r.slots)
      .filter((s) => Date.parse(s) > at.getTime())
      .sort((a, b) => Date.parse(a) - Date.parse(b)),
    scheduledFor: r.scheduled_for ?? null,
    cancelledBy: r.cancelled_by === "mentor" || r.cancelled_by === "seeker" ? r.cancelled_by : null,
    answeredAt: r.answered_at ?? null,
    scheduledAt: r.scheduled_at ?? null,
    cancelledAt: r.cancelled_at ?? null,
    mentorConfirmedAt: r.mentor_confirmed_at ?? null,
  }));
}

/** A schedule was refused. 'not_found' covers a missing request, another seeker's and one that is not accepted (a decline must look like nothing). */
export class ScheduleError extends Error {
  constructor(readonly code: "not_found" | "unavailable" | "already_scheduled" | "bad_slot" | "seeker_cap") {
    super(`Schedule refused: ${code}`);
  }
}

/**
 * The seeker approves one of the slots the mentor offered. Throws ScheduleError: not_found (missing, another
 * seeker's, or not accepted: always the same error), unavailable (the mentor opted out), already_scheduled (a
 * different slot is already set), bad_slot (not among the offered slots, or not in the future), seeker_cap.
 * The same slot again returns the existing result with already: true.
 */
export function scheduleRequest(db: Db, a: { requestId: string; seekerId: string; when: string; now?: Date }): Promise<{ requestId: string; mentorId: string; scheduledFor: string; already: boolean }> {
  const at = a.now ?? clock();
  return tx(db, async (db) => {
    // Lock the seeker's rows: two schedules of the same seeker at once cannot both pass the cap.
    await all(db, "SELECT id FROM pool_request WHERE seeker_id = ? FOR UPDATE", a.seekerId);
    const req = await get<{ mentor_id: string; seeker_id: string; status: string; slots: string | null; scheduled_for: string | null; scheduled_at: string | null }>(
      db,
      "SELECT mentor_id, seeker_id, status, slots, scheduled_for, scheduled_at FROM pool_request WHERE id = ?",
      a.requestId,
    );
    if (!req || req.seeker_id !== a.seekerId || req.status !== "accepted") throw new ScheduleError("not_found");
    if (await personOptedOut(db, req.mentor_id)) throw new ScheduleError("unavailable");
    const wanted = Date.parse(a.when);
    if (req.scheduled_for && req.scheduled_at) {
      if (Date.parse(req.scheduled_for) === wanted) return { requestId: a.requestId, mentorId: req.mentor_id, scheduledFor: req.scheduled_for, already: true };
      throw new ScheduleError("already_scheduled");
    }
    const slot = parseJsonArray(req.slots).find((s) => Date.parse(s) === wanted);
    if (!slot || wanted <= at.getTime()) throw new ScheduleError("bad_slot");
    if ((await seekerMeetingsInWindow(db, a.seekerId, at)) >= SEEKER_CAP) throw new ScheduleError("seeker_cap");
    await run(db, "UPDATE pool_request SET scheduled_for = ?, scheduled_at = ? WHERE id = ?", slot, at.toISOString(), a.requestId);
    await logEvent(db, "meeting_scheduled", { personId: req.mentor_id, data: { requestId: a.requestId, seekerId: a.seekerId } });
    return { requestId: a.requestId, mentorId: req.mentor_id, scheduledFor: slot, already: false };
  });
}

/** A call took place. Two of these for the same pair make a second conversation. */
export function recordMeeting(db: Db, m: { seekerId: string; mentorId: string; requestId?: string }): Promise<void> {
  return logEvent(db, "meeting_held", { personId: m.mentorId, data: { seekerId: m.seekerId, requestId: m.requestId } });
}

/** A seeker moved to a new role after talking to a mentor. */
export function recordRoleSwitch(db: Db, seekerId: string, communityId?: string): Promise<void> {
  return logEvent(db, "role_switch", { personId: seekerId, communityId, data: {} });
}
