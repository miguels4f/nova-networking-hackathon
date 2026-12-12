import crypto from "node:crypto";
import { all, clock, get, logEvent, run, tx, type Db } from "./db";
import { recordMeeting } from "./requests";
import { personOptedOut } from "./suppression";

// The call between a seeker and a mentor who accepted the request (docs/IDEA.md, "Cómo funciona" 4-5).
// Booking is main's flow (requests.ts): the mentor offers slots when accepting, the seeker approves one
// (scheduleRequest -> pool_request.scheduled_for). This module adds the call itself on top: a pool_meeting row
// per scheduled request with the Jitsi room (the call opens inside Routes, decision 672), the seeker's brief and
// a short feedback per side after the call, kept as a metric only. The seeker only ever sees accepted requests.

export const MEETING_MIN = 30;

export type Feedback = { rating: number; learned: string; secondTalk: boolean; at: string };
export type Prep = { about: string; questions: string[]; by: "claude" | "template" };

export type Meeting = {
  requestId: string;
  seekerId: string;
  mentorId: string;
  scheduledFor: string;
  room: string;
  prep: Prep | null;
  seekerFeedback: Feedback | null;
  mentorFeedback: Feedback | null;
};

type Row = {
  request_id: string;
  seeker_id: string;
  mentor_id: string;
  scheduled_for: string;
  room: string;
  prep: string | null;
  seeker_feedback: string | null;
  mentor_feedback: string | null;
};

const parse = <T>(s: string | null): T | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
};

const toMeeting = (r: Row): Meeting => ({
  requestId: r.request_id,
  seekerId: r.seeker_id,
  mentorId: r.mentor_id,
  scheduledFor: r.scheduled_for,
  room: r.room,
  prep: parse<Prep>(r.prep),
  seekerFeedback: parse<Feedback>(r.seeker_feedback),
  mentorFeedback: parse<Feedback>(r.mentor_feedback),
});

/**
 * The call of one request, or null when the request is not accepted, was cancelled (cancelled_at set: nobody may open,
 * prepare or review it any more) or has no approved slot yet. The first read
 * after the seeker approved a slot (requests.ts scheduleRequest) creates the call: a pool_meeting row with a
 * random Jitsi room at the approved time. INSERT IGNORE: two first reads at once make one row.
 */
export async function getMeeting(db: Db, requestId: string, at: Date = clock()): Promise<Meeting | null> {
  if ((await get<{ cancelled_at: string | null }>(db, "SELECT cancelled_at FROM pool_request WHERE id = ?", requestId))?.cancelled_at) return null;
  const r = await get<Row>(db, "SELECT * FROM pool_meeting WHERE request_id = ?", requestId);
  if (r) return toMeeting(r);
  const req = await get<{ seeker_id: string; mentor_id: string; scheduled_for: string | null }>(
    db, "SELECT seeker_id, mentor_id, scheduled_for FROM pool_request WHERE id = ? AND status = 'accepted'", requestId);
  if (!req?.scheduled_for) return null;
  const room = `Routes-${crypto.randomBytes(8).toString("hex")}`;
  const added = await run(
    db,
    "INSERT IGNORE INTO pool_meeting (request_id, seeker_id, mentor_id, scheduled_for, room, booked_at) VALUES (?, ?, ?, ?, ?, ?)",
    requestId, req.seeker_id, req.mentor_id, req.scheduled_for, room, at.toISOString(),
  );
  if (added.affectedRows) await logEvent(db, "meeting_booked", { personId: req.mentor_id, data: { requestId, scheduledFor: req.scheduled_for } });
  const made = await get<Row>(db, "SELECT * FROM pool_meeting WHERE request_id = ?", requestId);
  return made ? toMeeting(made) : null;
}

const gcalTime = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** The Jitsi link and an "Add to Google Calendar" template link (opens the user's own calendar, prefilled). */
export function meetingLinks(m: Pick<Meeting, "scheduledFor" | "room">, title = "Charla Routes"): { jitsi: string; calendar: string } {
  const jitsi = `https://meet.jit.si/${m.room}`;
  const start = Date.parse(m.scheduledFor);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${gcalTime(start)}/${gcalTime(start + MEETING_MIN * 60_000)}`,
    details: `Videollamada: ${jitsi}\nOrganizada por Routes.`,
    location: jitsi,
  });
  return { jitsi, calendar: `https://calendar.google.com/calendar/render?${q}` };
}

/** Feedback opens at the call time. POOL_FEEDBACK_EARLY=1 opens it as soon as the call is booked (the demo). */
export const feedbackOpen = (m: Pick<Meeting, "scheduledFor">, at: Date = clock()): boolean =>
  process.env.POOL_FEEDBACK_EARLY === "1" || at.getTime() >= Date.parse(m.scheduledFor);

/** `slots`: what the mentor offered when accepting (the seeker approves one: requests.ts scheduleRequest); still in the future only. */
export type SeekerMeeting = { requestId: string; mentorId: string; slots: string[]; meeting: Meeting | null };

/** The seeker's accepted requests, newest first, with the booked call if there is one. Declined, expired, open and cancelled requests never show, nor mentors who opted out since. */
export async function seekerMeetings(db: Db, seekerId: string, at: Date = clock()): Promise<SeekerMeeting[]> {
  const rows = await all<{ id: string; mentor_id: string; slots: string | null }>(db, "SELECT id, mentor_id, slots FROM pool_request WHERE seeker_id = ? AND status = 'accepted' AND cancelled_at IS NULL ORDER BY answered_at DESC, created_at DESC LIMIT 10", seekerId);
  const out: SeekerMeeting[] = [];
  for (const r of rows) {
    if (await personOptedOut(db, r.mentor_id)) continue;
    const slots = (parse<string[]>(r.slots) ?? []).filter((s) => typeof s === "string" && Date.parse(s) > at.getTime());
    out.push({ requestId: r.id, mentorId: r.mentor_id, slots, meeting: await getMeeting(db, r.id, at) });
  }
  return out;
}

/** Store the seeker's brief once (the first one written wins, so every visit shows the same text). */
export async function savePrep(db: Db, requestId: string, prep: Prep): Promise<Prep> {
  await run(db, "UPDATE pool_meeting SET prep = ? WHERE request_id = ? AND prep IS NULL", JSON.stringify(prep), requestId);
  return (await getMeeting(db, requestId))?.prep ?? prep;
}

/** Checks a feedback form. Throws 'bad_feedback'. `learned` is one line, up to 200 characters, optional. */
export function readFeedback(b: { rating?: unknown; learned?: unknown; secondTalk?: unknown }): Omit<Feedback, "at"> {
  const rating = Number(b.rating);
  const learned = typeof b.learned === "string" ? b.learned.replace(/\s+/g, " ").trim() : "";
  const second = b.secondTalk === true || b.secondTalk === "yes" ? true : b.secondTalk === false || b.secondTalk === "no" ? false : null;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || learned.length > 200 || second === null) throw new Error("bad_feedback");
  return { rating, learned, secondTalk: second };
}

/**
 * One side's feedback after the call. Throws 'not_booked' (also for a cancelled call), 'too_early' (before the call, unless
 * POOL_FEEDBACK_EARLY=1) or 'already_given'. The first feedback of a call records it as held (recordMeeting:
 * two calls of the same pair count as a second conversation). Events hold the rating, never the text.
 */
export async function recordFeedback(db: Db, requestId: string, side: "seeker" | "mentor", f: Omit<Feedback, "at">, at: Date = clock()): Promise<void> {
  await tx(db, async (db) => {
    const r = await get<Row>(db, "SELECT m.* FROM pool_meeting m JOIN pool_request q ON q.id = m.request_id WHERE m.request_id = ? AND q.cancelled_at IS NULL FOR UPDATE", requestId);
    if (!r) throw new Error("not_booked"); // also for a cancelled call
    const m = toMeeting(r);
    if (!feedbackOpen(m, at)) throw new Error("too_early");
    if ((side === "seeker" ? m.seekerFeedback : m.mentorFeedback) !== null) throw new Error("already_given");
    const value = JSON.stringify({ ...f, at: at.toISOString() } satisfies Feedback);
    await run(db, `UPDATE pool_meeting SET ${side === "seeker" ? "seeker_feedback" : "mentor_feedback"} = ? WHERE request_id = ?`, value, requestId);
    if (!m.seekerFeedback && !m.mentorFeedback) await recordMeeting(db, { seekerId: m.seekerId, mentorId: m.mentorId, requestId });
    await logEvent(db, "feedback", { personId: m.mentorId, data: { requestId, side, rating: f.rating, secondTalk: f.secondTalk } });
  });
}
