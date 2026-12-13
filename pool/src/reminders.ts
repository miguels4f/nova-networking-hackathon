import { all, clock, get, logEvent, run, tx, type Db } from "./db";
import { personOptedOut } from "./suppression";

// What the mail side asks of the pool: who is due a reminder, a conditional "claim" to make before sending (so two
// runs never send the same mail twice), and the cancel and refresh actions behind the links in those mails.
// Nothing here sends anything or holds a name, an email or a phone: caminos (outreach.ts, mail.ts) does the sending.
// Times are full UTC ISO strings (clock().toISOString()); created_at and confirmed_at are YYYY-MM-DD and compared as dates.

/** A mentor who has not answered gets ONE reminder this many days after the request. */
export const INTRO_REMINDER_DAYS = 2;
/** A booked call gets a reminder when it is at most this many hours away. */
export const MEETING_REMINDER_HOURS = 24;
/** ...and only if it was booked at least this many hours before the call (the booking mail is the reminder for a closer one). */
export const MEETING_MIN_BOOKED_HOURS = 36;
/** A mentor who signed up is asked every this many months whether their path is still current. */
export const REFRESH_MONTHS = 4;
/** An unanswered refresh mail is asked again after this many days. */
export const REFRESH_REASK_DAYS = 30;

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const iso = (d: Date): string => d.toISOString();
const ms = (s: string | null | undefined): number => (s ? Date.parse(s) : NaN);

/** The instant `months` calendar months before `at`, the day clamped to the end of a shorter month (31 Dec minus 4 months = 31 Aug; 31 Oct minus 4 = 30 Jun). */
function monthsBefore(at: Date, months: number): Date {
  const d = new Date(at.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

// ---------------------------------------------------------------------------------------------
// The intro reminder: a mentor who did not answer, once, after INTRO_REMINDER_DAYS

export type IntroReminder = { requestId: string; mentorId: string; seekerId: string; subject: string | null; message: string | null };

/** The first line of the seeker's message, or null when there is none. */
const subjectOf = (message: string | null): string | null => message?.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? null;

/**
 * Requests still 'sent', created BEFORE the date INTRO_REMINDER_DAYS days before `at` (a strict date comparison, so the
 * reminder comes 48 to 72 hours after the intro), not reminded yet, whose intro mail really went out (a 'mail_sent' event
 * holds the request id: a dry run, a failure or a skipped intro is never "reminded"), and whose mentor has not opted out.
 * Oldest first. The caller claims each one (claimIntroReminder) before sending.
 */
export async function dueIntroReminders(db: Db, at: Date = clock()): Promise<IntroReminder[]> {
  const cutoff = iso(new Date(at.getTime() - INTRO_REMINDER_DAYS * DAY_MS)).slice(0, 10);
  const rows = await all<{ id: string; mentor_id: string; seeker_id: string; message: string | null }>(
    db,
    "SELECT id, mentor_id, seeker_id, message FROM pool_request WHERE status = 'sent' AND intro_reminded_at IS NULL AND created_at < ? " +
      "AND EXISTS (SELECT 1 FROM pool_event e WHERE e.type = 'mail_sent' AND JSON_UNQUOTE(JSON_EXTRACT(e.data, '$.requestId')) = pool_request.id) ORDER BY created_at, id",
    cutoff,
  );
  const out: IntroReminder[] = [];
  for (const r of rows) {
    if (await personOptedOut(db, r.mentor_id)) continue;
    out.push({ requestId: r.id, mentorId: r.mentor_id, seekerId: r.seeker_id, subject: subjectOf(r.message), message: r.message });
  }
  return out;
}

/** Marks the intro reminder as sent. True only for the caller that set it, and only while the request is still 'sent': there is never more than one reminder. */
export async function claimIntroReminder(db: Db, requestId: string): Promise<boolean> {
  const res = await run(db, "UPDATE pool_request SET intro_reminded_at = ? WHERE id = ? AND status = 'sent' AND intro_reminded_at IS NULL", iso(clock()), requestId);
  return res.affectedRows === 1;
}

// ---------------------------------------------------------------------------------------------
// The meeting reminder: 24 hours before a call that was booked at least 36 hours ahead

export type MeetingReminder = { requestId: string; mentorId: string; seekerId: string; scheduledFor: string };

/**
 * Booked, not cancelled, not reminded yet, starting within MEETING_REMINDER_HOURS from `at` (and not already started),
 * and booked at least MEETING_MIN_BOOKED_HOURS before the call: a chat booked for tomorrow morning gets no "reminder"
 * hours after its booking mail. Soonest first.
 */
export async function dueMeetingReminders(db: Db, at: Date = clock()): Promise<MeetingReminder[]> {
  const rows = await all<{ id: string; mentor_id: string; seeker_id: string; scheduled_for: string; scheduled_at: string | null }>(
    db,
    "SELECT id, mentor_id, seeker_id, scheduled_for, scheduled_at FROM pool_request WHERE status = 'accepted' AND scheduled_for IS NOT NULL AND cancelled_at IS NULL AND meeting_reminded_at IS NULL",
  );
  return rows
    .filter((r) => {
      const start = ms(r.scheduled_for);
      const booked = ms(r.scheduled_at);
      const ahead = start - at.getTime();
      return ahead > 0 && ahead <= MEETING_REMINDER_HOURS * HOUR_MS && booked <= start - MEETING_MIN_BOOKED_HOURS * HOUR_MS;
    })
    .sort((a, b) => ms(a.scheduled_for) - ms(b.scheduled_for) || a.id.localeCompare(b.id))
    .map((r) => ({ requestId: r.id, mentorId: r.mentor_id, seekerId: r.seeker_id, scheduledFor: r.scheduled_for }));
}

/** Marks the meeting reminder as sent. True only for the caller that set it (and never for a cancelled call). */
export async function claimMeetingReminder(db: Db, requestId: string): Promise<boolean> {
  const res = await run(db, "UPDATE pool_request SET meeting_reminded_at = ? WHERE id = ? AND scheduled_for IS NOT NULL AND cancelled_at IS NULL AND meeting_reminded_at IS NULL", iso(clock()), requestId);
  return res.affectedRows === 1;
}

// ---------------------------------------------------------------------------------------------
// Cancelling a booked call from the link in a mail (cancelLink and readCancelToken are in links.ts)

export type CancelResult = { cancelled: boolean; mentorId: string; seekerId: string; scheduledFor: string | null };

/** The request of a booked call, when `at` is before the call and nobody cancelled it: what the cancel page may offer. */
export async function cancellableMeeting(db: Db, requestId: string, at: Date = clock()): Promise<{ scheduledFor: string } | null> {
  const r = await get<{ scheduled_for: string | null; cancelled_at: string | null }>(db, "SELECT scheduled_for, cancelled_at FROM pool_request WHERE id = ? AND status = 'accepted'", requestId);
  return r?.scheduled_for && !r.cancelled_at && ms(r.scheduled_for) > at.getTime() ? { scheduledFor: r.scheduled_for } : null;
}

/**
 * Cancels a booked call for `side`. Only a scheduled, not yet cancelled, future call changes: sets cancelled_at and
 * cancelled_by and logs 'meeting_cancelled' { requestId, by }. Anything else (cancelled already, past, never booked,
 * unknown request) returns cancelled: false and changes nothing; mentorId and seekerId are empty for an unknown request.
 */
export function cancelMeeting(db: Db, requestId: string, side: "mentor" | "seeker", at: Date = clock()): Promise<CancelResult> {
  return tx(db, async (db) => {
    const r = await get<{ mentor_id: string; seeker_id: string; scheduled_for: string | null; cancelled_at: string | null }>(
      db,
      "SELECT mentor_id, seeker_id, scheduled_for, cancelled_at FROM pool_request WHERE id = ? AND status = 'accepted' FOR UPDATE",
      requestId,
    );
    if (!r) return { cancelled: false, mentorId: "", seekerId: "", scheduledFor: null };
    const same = { mentorId: r.mentor_id, seekerId: r.seeker_id, scheduledFor: r.scheduled_for };
    if (!r.scheduled_for || r.cancelled_at || !(ms(r.scheduled_for) > at.getTime())) return { cancelled: false, ...same };
    const res = await run(db, "UPDATE pool_request SET cancelled_at = ?, cancelled_by = ? WHERE id = ? AND cancelled_at IS NULL", iso(at), side, requestId);
    if (res.affectedRows !== 1) return { cancelled: false, ...same };
    await logEvent(db, "meeting_cancelled", { personId: r.mentor_id, data: { requestId, by: side } });
    return { cancelled: true, ...same };
  });
}

export type MeetingCancelled = { requestId: string; mentorId: string; seekerId: string; scheduledFor: string; by: "mentor" | "seeker" };

let onCancelled: ((c: MeetingCancelled) => Promise<void>) | undefined;

/** The caminos server registers what happens after a cancel from the page (it tells the other person). pool/src/web.ts calls it. */
export function setOnMeetingCancelled(fn: ((c: MeetingCancelled) => Promise<void>) | undefined): void {
  onCancelled = fn;
}

/** Awaits the registered callback; an error is logged by its code only (no names or addresses) and never reaches the person who cancelled. */
export async function notifyMeetingCancelled(c: MeetingCancelled): Promise<void> {
  if (!onCancelled) return;
  try {
    await onCancelled(c);
  } catch (err) {
    console.error(`[mentor] cancel_callback ${(err as { code?: string }).code ?? (err as Error).name}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Confirming attendance the day before (the talk's double opt-in): the "I'll be there" button behind confirmUrl in the
// reminder mail (attendLink and readAttendToken are in links.ts)

export type AttendResult = { confirmed: boolean; already: boolean; mentorId: string; seekerId: string; scheduledFor: string | null };

/** What the attendance page may offer: the call's time, and whether this side already confirmed. Null for a call that is not scheduled, was cancelled or has started. */
export async function attendableMeeting(db: Db, requestId: string, side: "mentor" | "seeker", at: Date = clock()): Promise<{ scheduledFor: string; confirmed: boolean } | null> {
  const r = await get<{ scheduled_for: string | null; cancelled_at: string | null; mentor_confirmed_at: string | null; seeker_confirmed_at: string | null }>(
    db,
    "SELECT scheduled_for, cancelled_at, mentor_confirmed_at, seeker_confirmed_at FROM pool_request WHERE id = ? AND status = 'accepted'",
    requestId,
  );
  if (!r?.scheduled_for || r.cancelled_at || !(ms(r.scheduled_for) > at.getTime())) return null;
  return { scheduledFor: r.scheduled_for, confirmed: !!(side === "mentor" ? r.mentor_confirmed_at : r.seeker_confirmed_at) };
}

/**
 * `side` says "I'll be there". Only a scheduled, not cancelled, future call changes: sets that side's confirmed_at and
 * logs 'attendance_confirmed' { requestId, by }. Idempotent: a second press (or a race) changes nothing and logs nothing,
 * and answers confirmed: false, already: true. Anything else (cancelled, past, never booked, unknown request) answers
 * confirmed: false, already: false; mentorId and seekerId are empty for an unknown request.
 */
export function confirmAttendance(db: Db, requestId: string, side: "mentor" | "seeker", at: Date = clock()): Promise<AttendResult> {
  return tx(db, async (db) => {
    const r = await get<{ mentor_id: string; seeker_id: string; scheduled_for: string | null; cancelled_at: string | null; mentor_confirmed_at: string | null; seeker_confirmed_at: string | null }>(
      db,
      "SELECT mentor_id, seeker_id, scheduled_for, cancelled_at, mentor_confirmed_at, seeker_confirmed_at FROM pool_request WHERE id = ? AND status = 'accepted' FOR UPDATE",
      requestId,
    );
    if (!r) return { confirmed: false, already: false, mentorId: "", seekerId: "", scheduledFor: null };
    const same = { mentorId: r.mentor_id, seekerId: r.seeker_id, scheduledFor: r.scheduled_for };
    if (!r.scheduled_for || r.cancelled_at || !(ms(r.scheduled_for) > at.getTime())) return { confirmed: false, already: false, ...same };
    if (side === "mentor" ? r.mentor_confirmed_at : r.seeker_confirmed_at) return { confirmed: false, already: true, ...same };
    await run(db, `UPDATE pool_request SET ${side}_confirmed_at = ? WHERE id = ?`, iso(at), requestId);
    await logEvent(db, "attendance_confirmed", { personId: r.mentor_id, data: { requestId, by: side } });
    return { confirmed: true, already: false, ...same };
  });
}

// ---------------------------------------------------------------------------------------------
// No-show tracking: after the call time the seeker says whether the mentor joined

/** A mentor with a no-show reported in the last this many days is left out of the export, so nobody is introduced to them again next week. */
export const NO_SHOW_DAYS = 30;
/** A booked call lasts this many minutes (pages.ts CALL_MINUTES, caminos CALL_MIN): a no-show can only be reported once the slot is over. */
const NO_SHOW_SLOT_MIN = 30;
/** A "no" the seeker gave can be taken back ("Actually, they joined") for this many hours. */
export const NO_SHOW_UNDO_HOURS = 24;
/** The join question is closed this many days after the call started (caminos/src/journey.ts JOIN_ASK_DAYS): later answers are 'too_late'. */
export const NO_SHOW_ASK_DAYS = 7;

export type NoShowResult = { ok: true; recorded: boolean; withdrawn?: boolean; reason?: "call_happened" } | { ok: false; reason: "not_found" | "too_early" | "too_late" };

/** True when either side left feedback on the booked call: proof that the call happened (no no-show is recorded then, and the seeker is not asked "Did <Name> join?"). */
export async function meetingHasFeedback(db: Db, requestId: string): Promise<boolean> {
  const m = await get<{ mentor_feedback: string | null; seeker_feedback: string | null }>(db, "SELECT mentor_feedback, seeker_feedback FROM pool_meeting WHERE request_id = ?", requestId);
  return !!(m?.mentor_feedback || m?.seeker_feedback);
}

/**
 * The seeker says whether the mentor joined their call. Only the seeker's own scheduled, not cancelled call whose slot is
 * over (start + 30 minutes) counts: 'not_found' otherwise (missing, another seeker's, not accepted, never scheduled,
 * cancelled: always the same answer), 'too_early' before the slot ends, 'too_late' NO_SHOW_ASK_DAYS (7) days after the call started
 * (taking back a recent no, below, is still allowed then). joined = false sets no_show_by = 'mentor' and
 * no_show_at and logs 'no_show' { requestId, by: 'mentor' } (only the first report counts: recorded is true once); it
 * records nothing when either side already left feedback for the call (it evidently happened). joined = true records
 * nothing, except that within NO_SHOW_UNDO_HOURS after a recorded no-show it clears no_show_by and no_show_at and logs
 * 'no_show_withdrawn' { requestId, by: 'seeker' }, so a mis-tap can be undone (recorded stays false, withdrawn is true; only
 * then does the answer carry withdrawn). A no that is not recorded because feedback exists answers reason 'call_happened'.
 */
export function recordNoShow(db: Db, a: { requestId: string; seekerId: string; joined: boolean }, at: Date = clock()): Promise<NoShowResult> {
  return tx(db, async (db) => {
    const r = await get<{ mentor_id: string; seeker_id: string; scheduled_for: string | null; cancelled_at: string | null; no_show_by: string | null; no_show_at: string | null }>(
      db,
      "SELECT mentor_id, seeker_id, scheduled_for, cancelled_at, no_show_by, no_show_at FROM pool_request WHERE id = ? AND status = 'accepted' FOR UPDATE",
      a.requestId,
    );
    if (!r || r.seeker_id !== a.seekerId || !r.scheduled_for || r.cancelled_at) return { ok: false, reason: "not_found" };
    if (ms(r.scheduled_for) + NO_SHOW_SLOT_MIN * 60_000 > at.getTime()) return { ok: false, reason: "too_early" };
    if (a.joined && r.no_show_by && at.getTime() - ms(r.no_show_at) <= NO_SHOW_UNDO_HOURS * HOUR_MS) {
      await run(db, "UPDATE pool_request SET no_show_by = NULL, no_show_at = NULL WHERE id = ?", a.requestId);
      await logEvent(db, "no_show_withdrawn", { personId: r.mentor_id, data: { requestId: a.requestId, by: "seeker" } });
      return { ok: true, recorded: false, withdrawn: true };
    }
    if (ms(r.scheduled_for) + NO_SHOW_ASK_DAYS * DAY_MS <= at.getTime()) return { ok: false, reason: "too_late" };
    if (a.joined) return { ok: true, recorded: false };
    if (r.no_show_by) return { ok: true, recorded: false };
    if (await meetingHasFeedback(db, a.requestId)) return { ok: true, recorded: false, reason: "call_happened" };
    await run(db, "UPDATE pool_request SET no_show_by = 'mentor', no_show_at = ? WHERE id = ?", iso(at), a.requestId);
    await logEvent(db, "no_show", { personId: r.mentor_id, data: { requestId: a.requestId, by: "mentor" } });
    return { ok: true, recorded: true };
  });
}

// ---------------------------------------------------------------------------------------------
// The profile refresh: every REFRESH_MONTHS, asked again every REFRESH_REASK_DAYS until answered

type RefreshRow = { person_id: string; confirmed_at: string | null; refreshed_at: string | null; refresh_asked_at: string | null };

/** When the mentor last confirmed: the later of confirmed_at (a date) and refreshed_at (an instant). NaN when never confirmed. */
const lastConfirmation = (r: RefreshRow): number => (r.confirmed_at ? Math.max(ms(r.confirmed_at), ms(r.refreshed_at) || 0) : NaN);

/** Is this mentor due a refresh mail at `at`? (The opt-out is checked apart.) */
function refreshDue(r: RefreshRow, at: Date): boolean {
  const last = lastConfirmation(r);
  if (Number.isNaN(last) || last > monthsBefore(at, REFRESH_MONTHS).getTime()) return false;
  if (!r.refresh_asked_at) return true;
  const asked = ms(r.refresh_asked_at);
  return asked < last || asked <= at.getTime() - REFRESH_REASK_DAYS * DAY_MS;
}

const refreshRows = (db: Db, personId?: string): Promise<RefreshRow[]> =>
  all<RefreshRow>(
    db,
    `SELECT person_id, confirmed_at, refreshed_at, refresh_asked_at FROM pool_mentor_profile WHERE confirmed_at IS NOT NULL${personId ? " AND person_id = ?" : ""} ORDER BY person_id`,
    ...(personId ? [personId] : []),
  );

/**
 * Mentors who signed up (confirmed_at set), have not opted out, whose last confirmation is at least REFRESH_MONTHS
 * months before `at`, and who were not asked in the last REFRESH_REASK_DAYS days (or were asked before their last confirmation).
 * The caller claims each one (claimRefresh) before sending.
 */
export async function dueRefreshes(db: Db, at: Date = clock()): Promise<{ personId: string }[]> {
  const out: { personId: string }[] = [];
  for (const r of await refreshRows(db)) {
    if (refreshDue(r, at) && !(await personOptedOut(db, r.person_id))) out.push({ personId: r.person_id });
  }
  return out;
}

/**
 * Marks the refresh mail as asked for the current due window. True only for the caller that set it: the update only
 * applies while the row still has the asked and refreshed times this call read, so two runs at once cannot both win,
 * and a mentor who answered in between is not asked.
 */
export async function claimRefresh(db: Db, personId: string, at: Date = clock()): Promise<boolean> {
  const r = (await refreshRows(db, personId))[0];
  if (!r || !refreshDue(r, at)) return false;
  const res = await run(
    db,
    "UPDATE pool_mentor_profile SET refresh_asked_at = ? WHERE person_id = ? AND refresh_asked_at <=> ? AND refreshed_at <=> ?",
    iso(at),
    personId,
    r.refresh_asked_at,
    r.refreshed_at,
  );
  return res.affectedRows === 1;
}

/** The mentor says the profile is still current (or re-saved it): the 4 months start again. Logs 'profile_refreshed'. Does nothing for someone without a confirmed profile. */
export async function markRefreshed(db: Db, personId: string, at: Date = clock()): Promise<void> {
  if (!(await get(db, "SELECT 1 AS x FROM pool_mentor_profile WHERE person_id = ? AND confirmed_at IS NOT NULL", personId))) return;
  await run(db, "UPDATE pool_mentor_profile SET refreshed_at = ? WHERE person_id = ?", iso(at), personId);
  await logEvent(db, "profile_refreshed", { personId, data: {} });
}
