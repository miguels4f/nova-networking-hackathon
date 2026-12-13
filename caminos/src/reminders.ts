// Mails that nobody asks for but that make the flow work (docs/kickoff/ORGANISERS_TALK_2026-12-12.md, "What it means for
// Routes"): one reminder to a mentor who did not answer an intro, a reminder 24 h before a call (to both sides, with a
// one-click cancel), the notice to the other side when a call is cancelled, and the profile refresh every 4 months.
// The pool decides WHAT is due and holds the claims (pool/src/reminders.ts); this module decides who may be written to and
// sends. Every mail goes through sendMail (EMAIL_ALLOWLIST, dry run by default). Rules held here:
//  - an item is claimed in the database BEFORE its mail is sent, so two runs (or two servers) never send twice;
//  - never to a person with a Nova source, never to an opted-out one (personOptedOut is asked right before the send);
//  - a mail the seeker can read never carries a mentor token (kind m or r): the seeker's copies hold only the meeting link
//    (v), the seeker's cancel link (x) and the seeker's attendance link (y), and no copy has a reply-to, so neither side learns the other's address;
//  - a failed send is logged by its code and never retried in a loop (the claim stays);
//  - logs hold counts and codes only: no name, address, phone or picture URL, and no request id.
import { clock, type Db } from "../../pool/src/db";
import {
  attendLink, cancelLink, claimIntroReminder, claimMeetingReminder, claimRefresh, dueIntroReminders, dueMeetingReminders, dueRefreshes, freshLink, meetingLink, mentorContact,
  mentorLink, personOptedOut, profileLink, requestLink, stopLink,
} from "../../pool/src/index";
import { codeOf } from "./errors";
import { sendMail, type Mail } from "./mail";
import { introReminderEmail, meetingCancelledEmail, meetingReminderEmail, refreshEmail, type Rendered } from "./mailText";
import { getSeeker } from "./store";

export type ReminderDeps = {
  dueIntroReminders: typeof dueIntroReminders;
  claimIntroReminder: typeof claimIntroReminder;
  dueMeetingReminders: typeof dueMeetingReminders;
  claimMeetingReminder: typeof claimMeetingReminder;
  dueRefreshes: typeof dueRefreshes;
  claimRefresh: typeof claimRefresh;
  mentorContact: typeof mentorContact;
  personOptedOut: typeof personOptedOut;
  /** The seeker's stored file: only `contact` (address and first name from their sign-in) is read. */
  getSeeker: (seekerId: string) => Promise<{ contact?: { email: string; firstName: string } }>;
  requestLink: typeof requestLink;
  mentorLink: typeof mentorLink;
  stopLink: typeof stopLink;
  meetingLink: typeof meetingLink;
  cancelLink: typeof cancelLink;
  attendLink: typeof attendLink;
  profileLink: typeof profileLink;
  freshLink: typeof freshLink;
  sendMail: (m: Mail) => Promise<{ sent: number; dryRun: number }>;
  log: (line: string) => void;
};
const real: ReminderDeps = {
  dueIntroReminders, claimIntroReminder, dueMeetingReminders, claimMeetingReminder, dueRefreshes, claimRefresh, mentorContact, personOptedOut, getSeeker,
  requestLink, mentorLink, stopLink, meetingLink, cancelLink, attendLink, profileLink, freshLink, sendMail: (m) => sendMail(m), log: console.log,
};
const withDeps = (d: Partial<ReminderDeps>): ReminderDeps => ({ ...real, ...d });

/** One pass sends at most this many mails in all; whatever is left stays due for the next pass. */
export const MAX_MAILS_PER_PASS = 25;
/** Intro reminders and profile refreshes go out only from SEND_FROM_HOUR (included) to SEND_UNTIL_HOUR (excluded), Madrid time. */
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 20;

/** Is `at` inside the hours when a mentor may be nudged (09:00 to 20:00 Madrid time)? Meeting reminders ignore this: their time is the call's. */
export function inSendingHours(at: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(at));
  return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

/**
 * May the reminder timer run in this environment? Opt-in: only REMINDERS=on (any case, trimmed), and never with POOL_NOW set
 * (a frozen demo clock would make everything due) or a PUBLIC_URL that is not https:// (the links in the mails would not work).
 * `reason` is a fixed text: it names no value.
 */
export function reminderGate(env: Partial<Record<string, string>> = process.env): { run: true } | { run: false; reason: string } {
  if (env.REMINDERS?.trim().toLowerCase() !== "on") return { run: false, reason: "off (REMINDERS is not 'on')" };
  if (env.POOL_NOW) return { run: false, reason: "not started: POOL_NOW is set" };
  if (!/^https:\/\//i.test(env.PUBLIC_URL?.trim() ?? "")) return { run: false, reason: "not started: PUBLIC_URL does not start with https://" };
  return { run: true };
}

/** Mails sent (a dry run counts as sent: the mail went as far as it may), mails not sent on purpose, and sends that failed. Meeting counts mails (up to two per call). */
export type ReminderCounts = { intro: number; meeting: number; refresh: number; skipped: number; failed: number };

type Tag = "intro_reminder" | "meeting_reminder" | "meeting_cancelled" | "refresh";
type Outcome = "sent" | "skipped" | "failed";

/** A mentor we may write to: has an address, is not opted out and has no Nova source. Null otherwise. */
async function reachableMentor(d: ReminderDeps, db: Db, mentorId: string) {
  const c = await d.mentorContact(db, mentorId);
  return c.email && !c.optedOut && !c.novaSource ? { ...c, email: c.email } : null;
}

/** The seeker's stored address and first name, or null (a demo account has none, a failed read is a skip). */
async function seekerContact(d: ReminderDeps, seekerId: string): Promise<{ email: string; firstName: string | null } | null> {
  try {
    const c = (await d.getSeeker(seekerId)).contact;
    return c?.email ? { email: c.email, firstName: c.firstName || null } : null;
  } catch (err) {
    d.log(`[reminders] seeker contact unavailable: ${codeOf(err)}`);
    return null;
  }
}

/** Sends one rendered mail, never with a reply-to. A failure is logged by code and counted, never retried. */
async function deliver(d: ReminderDeps, tag: Tag, to: string, r: Rendered, mentorId: string | null, db: Db): Promise<Outcome> {
  try {
    // The opt-out is asked again right before the send: it may have changed since the due list was read.
    if (mentorId && (await d.personOptedOut(db, mentorId))) return "skipped";
    await d.sendMail({ to: [to], subject: r.subject, text: r.text, html: r.html, tag });
    return "sent";
  } catch (err) {
    d.log(`[reminders] not delivered (${tag}): ${codeOf(err)}`);
    return "failed";
  }
}

/** Mails this pass has used so far (sent, dry-run or failed); the cap is MAX_MAILS_PER_PASS. */
const used = (c: ReminderCounts): number => c.intro + c.meeting + c.refresh + c.failed;

const tally = (c: ReminderCounts, key: "intro" | "meeting" | "refresh", o: Outcome) => {
  if (o === "sent") c[key]++;
  else c[o]++;
};

async function introReminders(d: ReminderDeps, db: Db, at: Date | undefined, c: ReminderCounts): Promise<void> {
  for (const x of await d.dueIntroReminders(db, at)) {
    if (used(c) + 1 > MAX_MAILS_PER_PASS) break; // the rest stays due
    if (!(await d.claimIntroReminder(db, x.requestId))) continue; // another run has it
    try {
      const m = await reachableMentor(d, db, x.mentorId);
      if (!m) { c.skipped++; continue; }
      const seeker = await seekerContact(d, x.seekerId);
      const r = introReminderEmail({
        mentorFirstName: m.firstName,
        seekerFirstName: seeker?.firstName ?? null,
        subject: x.subject,
        acceptUrl: await d.requestLink(db, x.requestId, "accept"),
        declineUrl: await d.requestLink(db, x.requestId, "decline"),
        onboardingUrl: m.firstTime ? await d.mentorLink(db, x.mentorId) : null,
        contactOrigin: m.contactOrigin,
        stopUrl: await d.stopLink(db, x.requestId),
      });
      tally(c, "intro", await deliver(d, "intro_reminder", m.email, r, x.mentorId, db));
    } catch (err) {
      d.log(`[reminders] not delivered (intro_reminder): ${codeOf(err)}`);
      c.failed++;
    }
  }
}

async function meetingReminders(d: ReminderDeps, db: Db, at: Date | undefined, c: ReminderCounts): Promise<void> {
  for (const x of await d.dueMeetingReminders(db, at)) {
    if (used(c) + 2 > MAX_MAILS_PER_PASS) break; // up to two mails per call; the rest stays due
    if (!(await d.claimMeetingReminder(db, x.requestId))) continue;
    try {
      const m = await reachableMentor(d, db, x.mentorId);
      // A mentor we may not write to (opted out, no address, Nova source): the seeker is not reminded of a call that nobody confirmed.
      if (!m) { d.log("[reminders] meeting reminder skipped: mentor_unreachable"); c.skipped += 2; continue; }
      const seeker = await seekerContact(d, x.seekerId);
      const meetingUrl = await d.meetingLink(db, x.requestId);
      // Two separate mails, no reply-to. The mentor's has the stop link; the seeker's has no mentor link of any kind.
      const r = meetingReminderEmail({
        toFirstName: m.firstName, otherFirstName: seeker?.firstName ?? null, whenIso: x.scheduledFor, meetingUrl,
        cancelUrl: await d.cancelLink(db, x.requestId, "mentor"), confirmUrl: await d.attendLink(db, x.requestId, "mentor"), stopUrl: await d.stopLink(db, x.requestId),
      });
      const outcome = await deliver(d, "meeting_reminder", m.email, r, x.mentorId, db);
      tally(c, "meeting", outcome);
      // The opt-out landed between the check and the send: the seeker is not reminded either.
      if (outcome === "skipped") { d.log("[reminders] meeting reminder skipped: mentor_unreachable"); c.skipped++; continue; }
      if (seeker) {
        const r = meetingReminderEmail({
          toFirstName: seeker.firstName, otherFirstName: m.firstName, whenIso: x.scheduledFor, meetingUrl,
          cancelUrl: await d.cancelLink(db, x.requestId, "seeker"), confirmUrl: await d.attendLink(db, x.requestId, "seeker"), stopUrl: null,
        });
        tally(c, "meeting", await deliver(d, "meeting_reminder", seeker.email, r, null, db));
      } else c.skipped++;
    } catch (err) {
      d.log(`[reminders] not delivered (meeting_reminder): ${codeOf(err)}`);
      c.failed++;
    }
  }
}

async function refreshes(d: ReminderDeps, db: Db, at: Date | undefined, c: ReminderCounts): Promise<void> {
  for (const x of await d.dueRefreshes(db, at)) {
    if (used(c) + 1 > MAX_MAILS_PER_PASS) break; // the rest stays due
    if (!(await d.claimRefresh(db, x.personId, at))) continue;
    try {
      const m = await reachableMentor(d, db, x.personId);
      if (!m) { c.skipped++; continue; }
      const r = refreshEmail({
        mentorFirstName: m.firstName,
        profileUrl: await d.profileLink(db, x.personId),
        freshUrl: await d.freshLink(db, x.personId),
        // The mentor's own page holds the person-level stop (a refresh belongs to no request): its /optout shows a confirmation.
        stopUrl: `${await d.mentorLink(db, x.personId)}/optout`,
      });
      tally(c, "refresh", await deliver(d, "refresh", m.email, r, x.personId, db));
    } catch (err) {
      d.log(`[reminders] not delivered (refresh): ${codeOf(err)}`);
      c.failed++;
    }
  }
}

/**
 * One pass over everything due: intro reminders, meeting reminders, profile refreshes. A phase that cannot read its due list
 * (database down) is logged by code and the others still run. `at` is for tests; the pool defaults to its clock.
 */
export async function runReminders(db: Db, deps: Partial<ReminderDeps> = {}, at?: Date): Promise<ReminderCounts> {
  const d = withDeps(deps);
  const c: ReminderCounts = { intro: 0, meeting: 0, refresh: 0, skipped: 0, failed: 0 };
  const nudgeHours = inSendingHours(at ?? clock());
  for (const [name, phase] of [["intro", introReminders], ["meeting", meetingReminders], ["refresh", refreshes]] as const) {
    if (name !== "meeting" && !nudgeHours) continue; // not claimed: still due at the next pass inside the hours
    try {
      await phase(d, db, at, c);
    } catch (err) {
      d.log(`[reminders] ${name} pass failed: ${codeOf(err)}`);
      c.failed++;
    }
  }
  d.log(`[reminders] intro ${c.intro}, meeting ${c.meeting}, refresh ${c.refresh}, skipped ${c.skipped}, failed ${c.failed}`);
  return c;
}

export type CancelDeps = Partial<ReminderDeps> & { db: Db };

/**
 * A call was cancelled on its page: tell the OTHER side, kindly (pool/src/web.ts calls this through setOnMeetingCancelled,
 * awaited, errors caught there). To the seeker (the mentor cancelled): their copy has no mentor link. To the mentor (the
 * seeker cancelled): only when reachable, and with the stop link. No reply-to. Never throws on a failed send.
 */
export async function onMeetingCancelled(
  c: { requestId: string; mentorId: string; seekerId: string; scheduledFor: string; by: "mentor" | "seeker" },
  deps: CancelDeps,
): Promise<ReminderCounts> {
  const { db, ...rest } = deps;
  const d = withDeps(rest);
  const counts: ReminderCounts = { intro: 0, meeting: 0, refresh: 0, skipped: 0, failed: 0 };
  try {
    const m = await d.mentorContact(db, c.mentorId);
    const seeker = await seekerContact(d, c.seekerId);
    const mentorName = m.novaSource ? null : m.firstName; // a Nova profile's name never reaches the seeker (as in seekerUpdatesView)
    let outcome: Outcome;
    if (c.by === "mentor") {
      if (!seeker) outcome = "skipped";
      else outcome = await deliver(d, "meeting_cancelled", seeker.email, meetingCancelledEmail({ toFirstName: seeker.firstName, otherFirstName: mentorName, whenIso: c.scheduledFor, by: "mentor", stopUrl: null }), null, db);
    } else if (!m.email || m.optedOut || m.novaSource) outcome = "skipped";
    else {
      const r = meetingCancelledEmail({ toFirstName: m.firstName, otherFirstName: seeker?.firstName ?? null, whenIso: c.scheduledFor, by: "seeker", stopUrl: await d.stopLink(db, c.requestId) });
      outcome = await deliver(d, "meeting_cancelled", m.email, r, c.mentorId, db);
    }
    if (outcome === "sent") counts.meeting++;
    else counts[outcome]++;
  } catch (err) {
    d.log(`[reminders] not delivered (meeting_cancelled): ${codeOf(err)}`);
    counts.failed++;
  }
  d.log(`[reminders] cancel notice: sent ${counts.meeting}, skipped ${counts.skipped}, failed ${counts.failed}`);
  return counts;
}
