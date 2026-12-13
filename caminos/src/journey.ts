// The guided journey after the intro request (docs/IDEA.md, steps 4-5), the SEEKER side: the mentor answers on the pool's
// pages (pool/src/web.ts, link in the intro email) and the pool's state is copied onto the seeker's record (syncFromPool);
// the meeting happens, the seeker tells the agent how it went (and may add the transcript), the agent draws conclusions,
// and the seeker joins the community of what they want to become. Pure functions over the seeker's record; server.ts saves.
// A decline never reaches the seeker and the agent never swaps in another mentor (docs/DECISIONS.md, 12 Dec).
import crypto from "node:crypto";
import { rawStatus, statusOf, type IntroRequest, type JoinAnswer, type MentorCard, type MentorSide, type MeetingAnalysis, type Post, type SeekerFile, type Turn } from "./interview";
import { whenText } from "./mailText";

export class JourneyError extends Error {}

const find = (f: SeekerFile, mentorId: string) => {
  const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
  if (!r) throw new JourneyError("no request for this mentor");
  return r;
};
const update = (f: SeekerFile, mentorId: string, change: (r: IntroRequest) => IntroRequest): SeekerFile => ({
  ...f,
  requests: (f.requests ?? []).map((r) => (r.mentorId === mentorId ? change(r) : r)),
});

/** DEPRECATED (legacy requests only): three times the mentor picked from on caminos/web/mentor.html. Pool mentors offer their own slots. */
export function mentorSlots(now = new Date()): string[] {
  const out: string[] = [];
  const d = new Date(now);
  const hours = ["18:30", "13:00", "19:00"];
  while (out.length < 3) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day === 0 || day === 6) continue;
    const label = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Madrid" });
    out.push(`${label} · ${hours[out.length]} CET`);
  }
  return out;
}

/**
 * DEPRECATED (legacy requests only): the mentor's answer on caminos/web/mentor.html. Only an open legacy request can be
 * answered; a pool request is answered only on the pool's pages. A decline is never shown to the seeker.
 */
export function answerRequest(f: SeekerFile, mentorId: string, answer: "accept" | "decline" | "optout", slot?: string, now = new Date()): SeekerFile {
  const r = find(f, mentorId);
  if (r.via === "pool") throw new JourneyError("this request is answered on the mentor's own page");
  if (rawStatus(r) !== "sent") throw new JourneyError("this request was already answered");
  if (answer === "accept" && (typeof slot !== "string" || !slot.trim() || slot.length > 80)) throw new JourneyError("pick a time");
  const status = answer === "accept" ? "accepted" : answer === "decline" ? "declined" : "optout";
  return update(f, mentorId, (x) => ({ ...x, status, slot: answer === "accept" ? slot!.trim() : undefined, answeredAt: now.toISOString() }));
}

/** The seeker says the chat took place: the feedback conversation can start. A pool request must have an approved slot. */
export function markMet(f: SeekerFile, mentorId: string, now = new Date()): SeekerFile {
  const r = find(f, mentorId);
  const s = rawStatus(r);
  if (s === "met") return f;
  if (!(s === "scheduled" || (s === "accepted" && r.via !== "pool"))) throw new JourneyError("this chat is not booked");
  return update(f, mentorId, (x) => ({ ...x, status: "met", meeting: { metAt: now.toISOString(), feedback: [] } }));
}

/** A booked call lasts this long; once it is over the app treats it as held (the real app has no "I had the chat"). */
export const CALL_MIN = 30;

/**
 * The real app knows the chat took place: a scheduled call whose 30 minutes are over is marked met, so the agent can ask
 * how it went without the seeker confirming it. A cancelled call never gets here (it is not "scheduled").
 */
export function autoMet(f: SeekerFile, now = new Date()): SeekerFile {
  let changed = false;
  const requests = (f.requests ?? []).map((r) => {
    if (rawStatus(r) !== "scheduled" || !r.scheduledFor) return r;
    const end = Date.parse(r.scheduledFor) + CALL_MIN * 60_000;
    if (!Number.isFinite(end) || end > now.getTime()) return r;
    changed = true;
    return { ...r, status: "met" as const, meeting: { metAt: new Date(end).toISOString(), feedback: [] } };
  });
  return changed ? { ...f, requests } : f;
}

function met(f: SeekerFile, mentorId: string) {
  const r = find(f, mentorId);
  if (rawStatus(r) !== "met" || !r.meeting) throw new JourneyError("tell me first that the chat took place");
  return r;
}

export function recordFeedback(f: SeekerFile, mentorId: string, turns: Turn[], done: boolean): SeekerFile {
  met(f, mentorId);
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, feedback: turns, feedbackDone: x.meeting!.feedbackDone || done } }));
}

export const MAX_TRANSCRIPT = 60_000;

export function recordTranscript(f: SeekerFile, mentorId: string, text: string): SeekerFile {
  met(f, mentorId);
  const t = text.trim();
  if (!t) throw new JourneyError("the transcript is empty");
  if (t.length > MAX_TRANSCRIPT) throw new JourneyError(`the transcript is too long (max ${MAX_TRANSCRIPT} characters)`);
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, transcript: t } }));
}

export function recordAnalysis(f: SeekerFile, mentorId: string, analysis: MeetingAnalysis): SeekerFile {
  met(f, mentorId);
  const targetRole = analysis.targetRole.trim().replace(/\s+/g, " ").slice(0, 60) || "this job"; // becomes a community name
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, analysis: { ...analysis, targetRole } } }));
}

/**
 * The agent never swaps in another mentor after a decline (a decline must not reach the seeker, not even as a swap):
 * always empty. Kept so the current Routes tab, which still reads `swaps`, does not break.
 */
export const pendingSwaps = (_f: SeekerFile): IntroRequest[] => [];

/** DEPRECATED no-op behind /api/request/swapped (kept so the current Routes tab does not error): changes nothing. */
export const markSwapped = (f: SeekerFile, _mentorId: string): SeekerFile => f;

/** One accepted pool request as the pool reports it to the seeker (outreach.ts seekerUpdatesView). */
export type PoolUpdate = {
  requestId: string;
  slots: string[];
  scheduledFor: string | null;
  meetingUrl: string | null;
  cancelledBy?: "mentor" | "seeker" | null;
  // when things happened (for the notifications): the answer's date, the others ISO instants
  answeredAt?: string | null;
  scheduledAt?: string | null;
  cancelledAt?: string | null;
  mentorConfirmedAt?: string | null;
};

// ---- Demo mode (demo accounts only): walk the whole journey on stage without a real mentor ----
// A demo account's request never reaches the pool or anyone's inbox (server.ts), so nobody can say yes.
// These two steps stand in for the mentor and for the pool's booking; everything after is the real flow.

/** Five times the "mentor" offers over the week, as a real mentor picks them on their page: tomorrow 10:00 and 18:00,
 * the day after 13:00, then 10:00 and 18:00 on the next two days (Madrid, UTC+1 in winter). */
export function demoSlots(now = new Date()): string[] {
  const day = (n: number, hourUtc: number) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + n, hourUtc));
    return d.toISOString();
  };
  return [day(1, 9), day(1, 17), day(2, 12), day(3, 9), day(4, 17)];
}
/** The mentor's simulated yes: a waiting demo request becomes accepted with five offered times. */
export function demoAccept(f: SeekerFile, mentorId: string, now = new Date()): SeekerFile {
  const r = find(f, mentorId);
  if (r.via !== "pool" || rawStatus(r) !== "sent" || (r.poolRequestId && !r.poolRequestId.startsWith("demo_"))) return f;
  return update(f, mentorId, (x) => ({ ...x, status: "accepted", slots: demoSlots(now), poolRequestId: `demo_${mentorId}` }));
}
/** The seeker approves one of the simulated times (what the pool does for a real request). */
export function demoSchedule(f: SeekerFile, requestId: string, when: string): { f: SeekerFile; ok: true; scheduledFor: string } | { ok: false; reason: "not_found" | "bad_slot" } {
  const r = (f.requests ?? []).find((x) => x.poolRequestId === requestId);
  if (!r || rawStatus(r) !== "accepted") return { ok: false, reason: "not_found" };
  if (!(r.slots ?? []).includes(when)) return { ok: false, reason: "bad_slot" };
  const next = update(f, r.mentorId, (x) => ({ ...x, status: "scheduled", slots: undefined, scheduledFor: when, slot: `${whenText(when)} (Madrid time)` }));
  return { f: next, ok: true, scheduledFor: when };
}

/**
 * Copies the pool's state onto the seeker's pool requests: accepted with the mentor's slots, or scheduled with the approved
 * time and the meeting link, or cancelled (by whom: the card tells the seeker, nothing else is kept). The pool only reports
 * accepted requests, so a sent, declined or expired one stays "sent" here (all look the same). A request already "met" keeps
 * its own state. Legacy requests are left alone.
 */
export function syncFromPool(f: SeekerFile, updates: PoolUpdate[]): SeekerFile {
  if (!updates.length || !(f.requests ?? []).some((r) => r.via === "pool")) return f;
  const byId = new Map(updates.map((u) => [u.requestId, u]));
  return {
    ...f,
    requests: (f.requests ?? []).map((r) => {
      const u = r.via === "pool" && r.poolRequestId ? byId.get(r.poolRequestId) : undefined;
      if (!u || rawStatus(r) === "met") return r;
      const times = { answeredAt: u.answeredAt ?? r.answeredAt, scheduledAt: u.scheduledAt ?? r.scheduledAt, mentorConfirmedAt: u.mentorConfirmedAt ?? r.mentorConfirmedAt };
      if (u.cancelledBy)
        return { ...r, ...times, status: "cancelled", cancelledBy: u.cancelledBy, cancelledAt: u.cancelledAt ?? r.cancelledAt, mentorConfirmedAt: undefined, slots: undefined, scheduledFor: undefined, slot: undefined, meetingUrl: undefined };
      if (u.scheduledFor)
        return { ...r, ...times, status: "scheduled", slots: undefined, scheduledFor: u.scheduledFor, slot: `${whenText(u.scheduledFor)} (Madrid time)`, meetingUrl: u.meetingUrl ?? undefined };
      return { ...r, ...times, status: "accepted", slots: u.slots };
    }),
  };
}

/**
 * What the seeker may see of their requests: never a decline or an opt-out, legacy included (statusOf shows them as
 * "sent", waiting). A pool request shows the mentor's slots once accepted, the time and the meeting link once scheduled.
 */
export function seekerView(f: SeekerFile) {
  return (f.requests ?? []).map((r) => {
    const status = statusOf(r);
    const answer = r.via === "pool" && r.poolRequestId ? joinAnswerOf(f, r.poolRequestId) : undefined;
    return {
      mentorId: r.mentorId,
      firstName: r.firstName,
      destination: r.destination,
      question: r.question,
      subject: r.subject,
      email: r.email,
      at: r.at,
      status,
      // A legacy decline keeps no slot; a waiting request shows none.
      slot: status === "sent" ? undefined : r.slot,
      via: r.via === "pool" ? ("pool" as const) : ("legacy" as const),
      requestId: r.via === "pool" ? (r.poolRequestId ?? null) : null,
      cancelledBy: r.via === "pool" && status === "cancelled" ? (r.cancelledBy ?? null) : null,
      slots: r.via === "pool" && status === "accepted" ? (r.slots ?? []) : [],
      scheduledFor: r.via === "pool" && (status === "scheduled" || status === "met") ? (r.scheduledFor ?? null) : null,
      meetingUrl: r.via === "pool" && (status === "scheduled" || status === "met") ? (r.meetingUrl ?? null) : null,
      shared: !!r.shared,
      // only the flag of the mentor's own feedback chat (evidence that the call happened), never what they said
      mentorSide: { feedbackDone: !!r.mentorSide?.feedbackDone },
      // the seeker's answer to "did the mentor join?": the app opens no feedback chat for a call they said was missed
      joinAnswer: (answer ? (answer.joined ? "yes" : "no") : null) as "yes" | "no" | null,
      meeting: r.meeting ? { metAt: r.meeting.metAt, feedback: r.meeting.feedback, feedbackDone: !!r.meeting.feedbackDone, hasTranscript: !!r.meeting.transcript, analysis: r.meeting.analysis } : undefined,
    };
  });
}

// ---- Notifications for the seeker (the bell of the community app: the "Routes" section of its Notifications sheet) ----
// Built from the seeker's own record every time (nothing is stored but which ones were read), so the existing 15 s poll
// carries them. Only what the seeker may know: a mentor said yes, the chat is booked, it is coming up, the mentor confirmed,
// the mentor cannot make it, and the question after the call. NEVER a waiting, declined or expired request, nor a count of
// requests: a pool request is read only from the accepted state on, and a legacy request (no pool) never shows here.

export type NotificationKind = "accepted" | "scheduled" | "upcoming" | "confirmed" | "cancelled" | "joined_question" | "no_show_noted";
export type Notification = {
  id: string; // requestId + ":" + kind: stable, so a read mark survives the next poll
  kind: NotificationKind;
  text: string;
  at: string; // ISO instant: newest first
  read: boolean;
  requestId: string;
  mentorFirstName: string;
};

/** "Coming up" shows from this many hours before the call. */
export const UPCOMING_HOURS = 24;
/** "Did <Name> join your chat?" is asked once the call slot is over (a no-show cannot be told before), for DAYS days, until answered. */
export const JOIN_ASK_AFTER_MIN = CALL_MIN;
export const JOIN_ASK_DAYS = 7;
/** A "no" can be taken back ("Actually, they joined") for this many hours; the pool allows the same (pool/src/reminders.ts NO_SHOW_UNDO_HOURS). */
export const JOIN_UNDO_HOURS = 24;
/** A cancelled chat stays in the list this many days. */
export const CANCELLED_DAYS = 14;
const MAX_NOTIFICATIONS = 20;
const MAX_READ_IDS = 200;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const iso = (s: string | undefined, fallback: string) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback;
};
/** When the pool says only the day ("2026-12-12"), that is midnight UTC (01:00 in Madrid): the later of it and the moment the request was sent is the best instant we have. */
const answeredInstant = (answeredAt: string | undefined, sentAt: string) => {
  const day = answeredAt ? Date.parse(answeredAt) : NaN;
  const sent = Date.parse(sentAt);
  return Number.isFinite(day) && Number.isFinite(sent) ? new Date(Math.max(day, sent)).toISOString() : iso(answeredAt, sentAt);
};
/** The seeker's answer for this pool request, if any (an older file kept the bare request id: a "yes"). */
export const joinAnswerOf = (f: SeekerFile, requestId: string): JoinAnswer | undefined => {
  const x = (f.joinAnswered ?? []).find((a) => (typeof a === "string" ? a : a.requestId) === requestId);
  return typeof x === "string" ? { requestId: x, joined: true, at: "" } : x;
};
/**
 * The seeker's own record shows the call happened: something THEY said in the feedback chat (a 'seeker' turn), a finished
 * feedback, or an analysis; or the mentor finished their own feedback chat (mentorSide.feedbackDone). The agent's own opening turn ("How did it go?") is not evidence: it is there whether or not the
 * mentor came.
 */
export const callHappened = (r: IntroRequest) =>
  (!!r.meeting && (r.meeting.feedback.some((t) => t.role === "seeker") || !!r.meeting.feedbackDone || !!r.meeting.analysis)) ||
  !!r.mentorSide?.feedbackDone; // the mentor finished telling the agent how it went (an opened mentor room alone is not evidence)
/** A "no" the seeker can still take back at `now`. */
const undoable = (a: JoinAnswer | undefined, now: Date) => !!a && !a.joined && now.getTime() - Date.parse(a.at) <= JOIN_UNDO_HOURS * HOUR;
const poolRequests = (f: SeekerFile) => (f.requests ?? []).filter((r) => r.via === "pool" && !!r.poolRequestId);

export function notificationsView(f: SeekerFile, now = new Date()): Notification[] {
  const read = new Set(f.notificationsRead ?? []);
  const t = now.getTime();
  const out: Notification[] = [];
  for (const r of poolRequests(f)) {
    const requestId = r.poolRequestId!;
    const name = r.firstName || "your mentor";
    const status = rawStatus(r);
    const made = (kind: NotificationKind, text: string, at: string) => out.push({ id: `${requestId}:${kind}`, kind, text, at, read: read.has(`${requestId}:${kind}`), requestId, mentorFirstName: name });
    const start = r.scheduledFor ? Date.parse(r.scheduledFor) : NaN;
    const booked = (status === "scheduled" || status === "met") && Number.isFinite(start);
    if (status === "accepted") made("accepted", `${upper(name)} accepted to talk with you. Pick a time.`, answeredInstant(r.answeredAt, r.at));
    if (status === "scheduled" && booked && start > t) {
      const when = `${whenText(r.scheduledFor!)} (Madrid time)`;
      made("scheduled", `Your chat with ${name} is booked for ${when}.`, iso(r.scheduledAt, r.at));
      if (start - t <= UPCOMING_HOURS * HOUR) made("upcoming", `Coming up: your chat with ${name} at ${when}.`, new Date(start - UPCOMING_HOURS * HOUR).toISOString());
      if (r.mentorConfirmedAt) made("confirmed", `${upper(name)} confirmed for ${when}.`, iso(r.mentorConfirmedAt, r.at));
    }
    const answer = joinAnswerOf(f, requestId);
    // Asked only when the seeker has not answered and nothing on their record shows the call happened (feedback, conclusions).
    // A demo call (demo_ id) has no join question: the presenter presses "I had the chat".
    if (booked && !requestId.startsWith("demo_") && t >= start + JOIN_ASK_AFTER_MIN * 60_000 && t < start + JOIN_ASK_DAYS * DAY && !answer && !callHappened(r)) {
      made("joined_question", `Did ${name} join your chat?`, new Date(start + JOIN_ASK_AFTER_MIN * 60_000).toISOString());
    }
    // After a "no": for a day the sheet keeps "Actually, they joined". Never news, so it is always shown as read.
    if (undoable(answer, now)) {
      out.push({ id: `${requestId}:no_show_noted`, kind: "no_show_noted", text: `You told us ${name} did not join.`, at: answer!.at, read: true, requestId, mentorFirstName: name });
    }
    // The seeker's own cancel is not news to them: only the mentor's.
    if (status === "cancelled" && r.cancelledBy === "mentor") {
      const at = iso(r.cancelledAt, r.at);
      if (t - Date.parse(at) < CANCELLED_DAYS * DAY) made("cancelled", `${upper(name)} can't make it to your chat. You can talk to someone else on your route.`, at);
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, MAX_NOTIFICATIONS);
}

/** Marks notifications as read: the given ids (only ones that exist now, so nothing else is stored) or all of them. */
export function markNotificationsRead(f: SeekerFile, which: { ids: string[] } | { all: true }, now = new Date()): SeekerFile {
  const unread = notificationsView(f, now).filter((n) => !n.read).map((n) => n.id);
  const add = "all" in which ? unread : unread.filter((id) => which.ids.includes(id));
  if (!add.length) return f;
  return { ...f, notificationsRead: [...new Set([...(f.notificationsRead ?? []), ...add])].slice(-MAX_READ_IDS) };
}

/**
 * Merges ids the seeker has just read onto a FRESH read of the file: the union of the fresh set and `added`, the last 200.
 * Saves only when that changed the set, so a slow caller never writes back an older copy over what the poll saved meanwhile.
 * `deps` are the store's getSeeker / putSeeker (a test stubs them).
 */
export async function saveNotificationsRead(
  seekerId: string,
  added: string[],
  deps: { getSeeker: (id: string) => Promise<SeekerFile>; putSeeker: (f: SeekerFile) => Promise<void> },
): Promise<SeekerFile> {
  const fresh = await deps.getSeeker(seekerId);
  const have = new Set(fresh.notificationsRead ?? []);
  if (added.every((id) => have.has(id))) return fresh;
  const merged = { ...fresh, notificationsRead: [...new Set([...have, ...added])].slice(-MAX_READ_IDS) };
  await deps.putSeeker(merged);
  return merged;
}

/**
 * The seeker's answer to "did the mentor join?", on their own record. 'not_found' covers a request that is not theirs,
 * not a pool request, not booked or cancelled; 'too_early' is before the end of the call slot, 'too_late' is JOIN_ASK_DAYS (7) days
 * after the call start (the same window as the question), except for taking back a recent "no". `answered`: they already answered
 * (the first answer stands). The pool is told separately (outreach.ts reportNoShow); this only checks and records.
 */
export type JoinCheck = { ok: true; answered: boolean } | { ok: false; reason: "not_found" | "too_early" | "too_late" };
export function checkJoinAnswer(f: SeekerFile, requestId: string, now = new Date(), joined?: boolean): JoinCheck {
  const r = poolRequests(f).find((x) => x.poolRequestId === requestId);
  const status = r ? rawStatus(r) : null;
  const start = r?.scheduledFor ? Date.parse(r.scheduledFor) : NaN;
  if (!r || !(status === "scheduled" || status === "met") || !Number.isFinite(start)) return { ok: false, reason: "not_found" };
  if (start + CALL_MIN * 60_000 > now.getTime()) return { ok: false, reason: "too_early" }; // no-show only once the slot is over
  const prior = joinAnswerOf(f, requestId);
  if (joined === true && undoable(prior, now)) return { ok: true, answered: false }; // "Actually, they joined", within a day of the "no"
  if (start + JOIN_ASK_DAYS * DAY <= now.getTime()) return { ok: false, reason: "too_late" }; // the question is not asked any more
  return { ok: true, answered: !!prior || callHappened(r) }; // a call with feedback or conclusions evidently happened: nothing to ask or record
}
/** Keeps the seeker's answer with its value and time; a new answer for the same request (taking a "no" back) replaces the old one. */
export function recordJoinAnswer(f: SeekerFile, requestId: string, joined: boolean, now = new Date()): SeekerFile {
  const prior = joinAnswerOf(f, requestId);
  if (prior && prior.joined === joined) return f;
  const rest = (f.joinAnswered ?? []).filter((a) => (typeof a === "string" ? a : a.requestId) !== requestId);
  return { ...f, joinAnswered: [...rest, { requestId, joined, at: now.toISOString() }].slice(-MAX_READ_IDS) };
}

/** Community names are job titles: one community per title, whatever the capitals or spaces. */
export const communityKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function joinCommunity(f: SeekerFile, name: string, displayName: string, now = new Date()): SeekerFile {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n || n.length > 60) throw new JourneyError("community name (1-60 characters) is required");
  const who = displayName.trim().split(/\s+/)[0]?.slice(0, 30) || "Member";
  return { ...f, community: { name: n, joinedAt: now.toISOString() }, displayName: who };
}

export function addPost(f: SeekerFile, kind: Post["kind"], text: string, now = new Date()): SeekerFile {
  if (!f.community) throw new JourneyError("join a community first");
  if (kind !== "tip" && kind !== "progress") throw new JourneyError("a post is a tip or progress");
  const t = text.trim();
  if (!t || t.length > 600) throw new JourneyError("a post has 1-600 characters");
  const post: Post = { id: crypto.randomUUID(), at: now.toISOString(), kind, text: t };
  return { ...f, posts: [...(f.posts ?? []), post].slice(-50) };
}

/** Posts of everyone in one community, newest first. Members see first names only. */
export function communityFeed(files: SeekerFile[], name: string, me: string) {
  const key = communityKey(name);
  const members = files.filter((f) => f.community && communityKey(f.community.name) === key);
  const posts = members
    .flatMap((f) => (f.posts ?? []).map((p) => ({ ...p, author: f.displayName || "Member", mine: f.id === me })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40);
  return { name, members: members.length, posts };
}

// ---- Without Claude (no key or an API error): fixed questions and a plain summary ----------------

export const FEEDBACK_SCRIPT = [
  (name: string) => `Welcome back. How did your chat with ${name} go?`,
  (name: string) => `Was ${name} the right person for you? What made it work, or not?`,
  () => "What was the most useful thing you heard? Tell me as concretely as you remember it.",
  () => "What will you do next? And would you like a second chat?",
];

export function feedbackScriptTurn(history: Turn[], mentorName: string, end = false): { reply: string; done: boolean } {
  const asked = history.filter((t) => t.role === "agent").length;
  if (end || asked >= FEEDBACK_SCRIPT.length) return { reply: "Thank you. Let me put together what you learned.", done: true };
  return { reply: FEEDBACK_SCRIPT[asked](mentorName), done: false };
}

const words = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(" ");

/** A summary built only from the seeker's own answers to the fixed questions. */
export function templateAnalysis(r: IntroRequest, goal: string, mentorPath: string[]): MeetingAnalysis {
  const answers = (r.meeting?.feedback ?? []).filter((t) => t.role === "seeker").map((t) => t.text.trim());
  const [how = "", fit = "", useful = "", next = ""] = answers;
  return {
    // A concrete job title: the one the mentor holds today (what the person wants to become), else their own words.
    targetRole: (mentorPath.at(-1) ?? "").replace(/\s*\(.*?\)\s*/g, " ").trim() || goal.trim() || r.destination,
    match: { score: 0, verdict: fit ? `In your words: ${words(fit, 30)}` : "Not rated yet.", held: [], learn: "" },
    advice: useful ? [{ text: useful, from: "feedback", quote: words(useful, 25) }] : [],
    nextSteps: next ? [next] : [],
    secondChat: "",
    post: useful ? `I just had my first chat with someone who made the move I'm trying to make. The most useful thing I heard: ${useful}` : how ? `First chat with someone who made the move: ${how}` : "",
    by: "template",
  };
}

// ---- The mentor room (/mentor-room/<token>): the mentor's own conversations with the agent ----------------------------
// Before the call the mentor tells the agent about their path (the same kind of interview the seeker had); after it, how
// it went. The seeker's results reach the mentor only if the seeker shares them (shareWithMentor): the mentor's reward.

const MENTOR_ROOM_STATUSES = ["accepted", "scheduled", "met"];
const mentorReq = (f: SeekerFile, mentorId: string) => {
  const r = find(f, mentorId);
  if (!MENTOR_ROOM_STATUSES.includes(rawStatus(r))) throw new JourneyError("this chat is not booked");
  return r;
};
const known = (s: string | undefined) => (s && s !== "(no answer)" ? s : ""); // a field the agent asked twice without an answer
const sideOf = (r: IntroRequest): MentorSide => r.mentorSide ?? { interview: [], feedback: [] };

/** Saves the mentor's interview or feedback conversation. The feedback opens only once the chat took place. */
export function recordMentorTurns(f: SeekerFile, mentorId: string, kind: "interview" | "feedback", turns: Turn[], done: boolean): SeekerFile {
  const r = mentorReq(f, mentorId);
  if (kind === "feedback" && rawStatus(r) !== "met") throw new JourneyError("the feedback opens after the call");
  const side = sideOf(r);
  const next: MentorSide = kind === "interview"
    ? { ...side, interview: turns.slice(-40), interviewDone: side.interviewDone || done }
    : { ...side, feedback: turns.slice(-40), feedbackDone: side.feedbackDone || done };
  return update(f, mentorId, (x) => ({ ...x, mentorSide: next }));
}

export function recordMentorCard(f: SeekerFile, mentorId: string, card: MentorCard): SeekerFile {
  const r = mentorReq(f, mentorId);
  return update(f, mentorId, (x) => ({ ...x, mentorSide: { ...sideOf(r), card } }));
}

/** The seeker shows the mentor how it went (next steps and advice from the analysis). Their own notes and feedback stay private. */
export function shareWithMentor(f: SeekerFile, mentorId: string, share = true): SeekerFile {
  const r = met(f, mentorId);
  if (!r.meeting?.analysis) throw new JourneyError("finish telling Routes how it went first");
  return update(f, mentorId, (x) => ({ ...x, shared: share }));
}

/** What the mentor room shows. Never the seeker's feedback chat, transcript or contact: only what they chose to share. */
export function mentorRoomView(f: SeekerFile, mentorId: string) {
  const r = mentorReq(f, mentorId);
  const side = sideOf(r);
  const a = r.meeting?.analysis;
  return {
    status: rawStatus(r) as "accepted" | "scheduled" | "met",
    seeker: { startsAs: known(f.profile.currentRole), goal: known(f.profile.destinationHint) || r.destination, question: known(r.question) },
    scheduledFor: r.scheduledFor ?? null,
    interview: side.interview,
    interviewDone: !!side.interviewDone,
    feedback: side.feedback,
    feedbackDone: !!side.feedbackDone,
    card: side.card ?? null,
    outcome: r.shared && a
      ? { targetRole: a.targetRole, nextSteps: a.nextSteps, advice: a.advice.map((x) => x.text), secondChat: a.secondChat, joined: f.community?.name ?? null }
      : null,
  };
}

export const MENTOR_INTERVIEW_SCRIPT = [
  "Hi, I'm Routes. Thanks for saying yes. Before your chat, tell me about your own move: where did you start, and where are you now?",
  "What made the move work? A decision, a person, a skill you picked up?",
  "What was the hardest part, the one you'd warn someone about?",
  "Last one: what kind of person can you help most, and how do you like to help?",
  "Thank you. That helps me send you the right people. Enjoy the chat.",
];
export const MENTOR_FEEDBACK_SCRIPT = [
  "Hi again. How did the chat go, from your side?",
  "What did you think of the person: what do they need next to make the move?",
  "Was it worth your time? Would you meet them, or someone like them, again?",
  "Thank you. When they tell me what they did with your advice, you'll see it here.",
];

/** Fixed questions for the mentor room when Claude is not available. */
export function mentorScriptTurn(kind: "interview" | "feedback", history: Turn[], end = false): { reply: string; done: boolean } {
  const script = kind === "interview" ? MENTOR_INTERVIEW_SCRIPT : MENTOR_FEEDBACK_SCRIPT;
  const answered = history.filter((t) => t.role === "seeker").length;
  const last = script.length - 1;
  if (end || answered >= last) return { reply: script[last], done: true };
  return { reply: script[answered], done: false };
}

/** A card without Claude: the mentor's own words, cut short. */
export function templateMentorCard(side: MentorSide, mentorPath: string[]): MentorCard {
  const said = (turns: Turn[]) => turns.filter((t) => t.role === "seeker").map((t) => words(t.text, 30));
  const i = said(side.interview);
  const fb = said(side.feedback);
  return {
    path: mentorPath.length ? mentorPath.join(" → ") : i[0] || "",
    turningPoints: i.slice(1, 3),
    helpsWith: i.slice(3, 4),
    adviceStyle: "",
    aboutTheChat: fb[0] || "",
    seekerReady: fb[1] || "",
    meetAgain: "",
    by: "template",
  };
}
