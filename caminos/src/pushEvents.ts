// When a push goes out. The same news as the in-app notifications (journey.ts notificationsView), and nothing else:
//   accepted         a mentor said yes: "<Name> accepted to talk with you. Pick a time."   (pool callback, at once)
//   cancelled        the mentor cannot make it                                             (pool callback, at once)
//   confirmed        the mentor pressed "I'll be there": "<Name> confirmed for <time>."    (pool callback, at once)
//   upcoming         the call is within 24 hours                                           (timer pass, REMINDERS=on)
//   joined_question  the call slot is over: "Did <Name> join your chat?"                    (timer pass, REMINDERS=on)
// Never a waiting, declined or expired request, never a count of requests, never a mentor's contact: a mentor is only a
// first name (and "A mentor" for a Nova profile, as everywhere else). Each event is pushed once ('<requestId>:<kind>', the
// in-app notification id, is marked in MySQL before the send). Demo and test seekers (demo-) are never pushed.
// Callbacks never throw and log codes only; the pool fires them without awaiting (the mentor's page never waits for a push)
// and logs any error by its code.
import { meetingHasFeedback, mentorContact, type Db } from "../../pool/src/index";
import { codeOf } from "./errors";
import { CALL_MIN, JOIN_ASK_AFTER_MIN, UPCOMING_HOURS, callHappened, joinAnswerOf } from "./journey";
import { whenText } from "./mailText";
import { seekerUpdatesView } from "./outreach";
import { isDemoSeeker, sendPushOnce, type PushDeps, type PushPayload, type PushResult } from "./push";
import { getSeeker, pushSeekers } from "./store";

const APP = "/comunidad/";
const TITLE = "Routes";
const HOUR = 60 * 60_000;
/** The "Did <Name> join?" push goes out only in this many hours after the slot ended: a day-old call is no longer news (the in-app question stays 7 days). */
export const JOIN_PUSH_HOURS = 24;
/** One timer pass looks at no more than this many seekers (with a device and a call in the window; store.ts logs when the cap is hit). */
const MAX_SEEKERS_PER_PASS = 2000;

export type EventDeps = {
  push: PushDeps;
  /** The mentor's first name as the seeker may see it: null for a Nova profile or when unknown. */
  mentorName: (db: Db, mentorId: string) => Promise<string | null>;
  pushSeekers: typeof pushSeekers;
  /** The pool's proof that the call happened (either side left feedback): the same evidence recordNoShow uses. */
  callHadFeedback: (db: Db, requestId: string) => Promise<boolean>;
  seekerUpdatesView: typeof seekerUpdatesView;
  getSeeker: typeof getSeeker;
  log: (line: string) => void;
};
const real: Omit<EventDeps, "push"> = {
  mentorName: async (db, mentorId) => {
    const c = await mentorContact(db, mentorId);
    return c.novaSource ? null : c.firstName || null;
  },
  pushSeekers,
  callHadFeedback: meetingHasFeedback,
  seekerUpdatesView,
  getSeeker,
  log: console.log,
};
const withDeps = (d: Partial<EventDeps>): EventDeps => ({ ...real, push: {} as PushDeps, ...d });

const send = (d: EventDeps, seekerId: string, requestId: string, kind: string, body: string): Promise<PushResult> => {
  const id = `${requestId}:${kind}`;
  const p: PushPayload = { title: TITLE, body, url: APP, tag: id };
  return sendPushOnce(seekerId, id, p, d.push);
};

/** A name that may be shown, or null: a lookup that fails is a missing name, never a missing push. */
async function nameOf(d: EventDeps, db: Db, mentorId: string): Promise<string | null> {
  try {
    return await d.mentorName(db, mentorId);
  } catch (err) {
    d.log(`[push] mentor name unavailable: ${codeOf(err)}`);
    return null;
  }
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (iso: string) => `${whenText(iso)} (Madrid time)`;

/** A mentor accepted on their page (pool: setOnRequestAccepted). The seeker still has to pick a time. */
export async function onRequestAccepted(a: { requestId: string; mentorId: string; seekerId: string }, deps: Partial<EventDeps> & { db: Db }): Promise<void> {
  const { db, ...rest } = deps;
  const d = withDeps(rest);
  if (isDemoSeeker(a.seekerId)) return;
  const name = await nameOf(d, db, a.mentorId);
  await send(d, a.seekerId, a.requestId, "accepted", `${name ? upper(name) : "A mentor"} accepted to talk with you. Pick a time.`);
}

/** A booked call was cancelled on its page (pool: setOnMeetingCancelled). Only the mentor's cancel is news to the seeker. */
export async function onCancelledPush(c: { requestId: string; mentorId: string; seekerId: string; by: "mentor" | "seeker" }, deps: Partial<EventDeps> & { db: Db }): Promise<void> {
  if (c.by !== "mentor") return;
  const { db, ...rest } = deps;
  const d = withDeps(rest);
  if (isDemoSeeker(c.seekerId)) return;
  const name = await nameOf(d, db, c.mentorId);
  await send(d, c.seekerId, c.requestId, "cancelled", `${name ? upper(name) : "Your mentor"} can't make it to your chat. You can talk to someone else on your route.`);
}

/** The mentor pressed "I'll be there" (pool: setOnMentorConfirmed). */
export async function onMentorConfirmedPush(c: { requestId: string; mentorId: string; seekerId: string; scheduledFor: string }, deps: Partial<EventDeps> & { db: Db }): Promise<void> {
  const { db, ...rest } = deps;
  const d = withDeps(rest);
  if (isDemoSeeker(c.seekerId)) return;
  const name = await nameOf(d, db, c.mentorId);
  await send(d, c.seekerId, c.requestId, "confirmed", `${name ? upper(name) : "Your mentor"} confirmed for ${when(c.scheduledFor)}.`);
}

export type PushPassCounts = { upcoming: number; joinQuestion: number; skipped: number; failed: number };

/**
 * The timer's part: for every seeker with a device, the calls that are within 24 hours ("Coming up") and the calls whose slot
 * just ended ("Did <Name> join your chat?", only when the seeker has not answered and nothing shows that the call happened:
 * neither the seeker's file nor the pool, where feedback from either side is proof, as for recordNoShow).
 * Reads the pool directly (the seeker's file is only synced while the app is open, and the app is closed). Each pushed once.
 * A failure for one seeker is a code in the log and the pass goes on. `at` is for tests.
 */
export async function runPushPass(db: Db, deps: Partial<EventDeps> = {}, at: Date = new Date()): Promise<PushPassCounts> {
  const d = withDeps(deps);
  const c: PushPassCounts = { upcoming: 0, joinQuestion: 0, skipped: 0, failed: 0 };
  const now = at.getTime();
  let seekers: string[];
  try {
    seekers = (await d.pushSeekers(MAX_SEEKERS_PER_PASS, at)).filter((s) => !isDemoSeeker(s));
  } catch (err) {
    d.log(`[push] pass failed: ${codeOf(err)}`);
    return { ...c, failed: 1 };
  }
  const tally = (r: PushResult, key: "upcoming" | "joinQuestion") => {
    if (r.sent > 0) c[key]++;
    else if (r.failed > 0) c.failed++;
    else c.skipped++;
  };
  for (const seekerId of seekers) {
    try {
      const updates = (await d.seekerUpdatesView(db, seekerId)).filter((u) => u.scheduledFor && !u.cancelledBy && !u.requestId.startsWith("demo_"));
      if (!updates.length) continue;
      const file = await d.getSeeker(seekerId);
      for (const u of updates) {
        const start = Date.parse(u.scheduledFor!);
        if (!Number.isFinite(start)) continue;
        const name = u.mentorFirstName ? u.mentorFirstName : "your mentor";
        if (start > now && start - now <= UPCOMING_HOURS * HOUR) {
          tally(await send(d, seekerId, u.requestId, "upcoming", `Coming up: your chat with ${name} at ${when(u.scheduledFor!)}.`), "upcoming");
          continue;
        }
        const over = start + Math.max(JOIN_ASK_AFTER_MIN, CALL_MIN) * 60_000;
        if (now >= over && now < over + JOIN_PUSH_HOURS * HOUR) {
          const r = (file.requests ?? []).find((x) => x.poolRequestId === u.requestId);
          if (joinAnswerOf(file, u.requestId) || (r && callHappened(r)) || (await d.callHadFeedback(db, u.requestId))) continue;
          tally(await send(d, seekerId, u.requestId, "joined_question", `Did ${name} join your chat?`), "joinQuestion");
        }
      }
    } catch (err) {
      d.log(`[push] pass failed for one seeker: ${codeOf(err)}`);
      c.failed++;
    }
  }
  d.log(`[push] pass: upcoming ${c.upcoming}, join question ${c.joinQuestion}, skipped ${c.skipped}, failed ${c.failed}`);
  return c;
}
