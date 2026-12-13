// The flow after the seeker presses "Send" (docs/IDEA.md, step 4): record the request in the pool, email the mentor,
// show the seeker only the accepts, and when the seeker approves a slot, email each side the call's link.
// server.ts stays thin: it validates input and calls these. Every function takes a deps object that defaults to the
// real pool functions and sendMail, so the tests inject fakes.
// Rules held here: the seeker never hears about a decline nor how many requests were sent; nobody with a Nova source is
// emailed during the hackathon; names and addresses never reach a log line or pool_event.data (only the request id).
import type { Db } from "../../pool/src/db";
import {
  RequestRefused, ScheduleError, logEvent, meetingLink, mentorContact, mentorLink, recordNoShow, recordRequest, requestLink, scheduleRequest, seekerUpdates, stopLink, type MentorContact,
} from "../../pool/src/index";
import { mailRedirect, sendMail } from "./mail";
import type { IntroCard } from "./intro";
import { introEmail, scheduleEmail, type Rendered } from "./mailText";

export type OutreachDeps = {
  recordRequest: typeof recordRequest;
  mentorContact: typeof mentorContact;
  requestLink: typeof requestLink;
  mentorLink: typeof mentorLink;
  stopLink: typeof stopLink;
  meetingLink: typeof meetingLink;
  seekerUpdates: typeof seekerUpdates;
  scheduleRequest: typeof scheduleRequest;
  recordNoShow: typeof recordNoShow;
  logEvent: typeof logEvent;
  sendMail: typeof sendMail;
  log: (line: string) => void;
};
const real: OutreachDeps = { recordRequest, mentorContact, requestLink, mentorLink, stopLink, meetingLink, seekerUpdates, scheduleRequest, recordNoShow, logEvent, sendMail, log: console.log };
const withDeps = (d: Partial<OutreachDeps>): OutreachDeps => ({ ...real, ...d });

export type Cited = { text: string; field: string; value: string };
export type IntroRequest = { seekerId: string; mentorId: string; subject: string; intro: string; why: string; ask: string; seeker: IntroCard; cited: Cited[]; own?: string };
/** requestId is for the server (the seeker's journey record keeps it); the route never shows it to the seeker. */
export type IntroResult = { ok: true; requestId: string } | { ok: false; reason: "already_asked" | "seeker_cap" | "unavailable" };

// An unknown, opted-out or full mentor all look the same to the seeker: this person cannot receive a request now.
const REFUSAL: Record<RequestRefused["reason"], "already_asked" | "seeker_cap" | "unavailable"> = {
  unknown_mentor: "unavailable", opted_out: "unavailable", at_cap: "unavailable", already_asked: "already_asked", seeker_cap: "seeker_cap",
};

const NOVA_LINE = "Nova profiles are never emailed during the hackathon";
// Only a short code is ever logged (MailError.code, a MySQL error code): never a message, which could hold an address.
const codeOf = (err: unknown): string => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : "unexpected";
};

/** One pool event per outcome; never fails the flow. Data is the request id only. */
async function outcome(d: OutreachDeps, db: Db, mentorId: string, requestId: string, type: "mail_sent" | "mail_dry_run" | "mail_failed" | "mail_skipped"): Promise<void> {
  try { await d.logEvent(db, type, { personId: mentorId, data: { requestId } }); } catch { /* the log must not break the flow */ }
}

/** Sends one rendered mail and records what happened. A mail failure is logged by code and swallowed. */
async function deliver(d: OutreachDeps, db: Db, tag: "intro" | "schedule", to: string[], r: Rendered, mentorId: string, requestId: string, replyTo?: string): Promise<void> {
  let type: "mail_sent" | "mail_dry_run" | "mail_failed";
  try {
    const { sent } = await d.sendMail({ to, subject: r.subject, text: r.text, html: r.html, tag, ...(replyTo ? { replyTo } : {}) });
    type = sent > 0 ? "mail_sent" : "mail_dry_run";
  } catch (err) {
    d.log(`[mail] not delivered (${tag}): ${codeOf(err)}`);
    type = "mail_failed";
  }
  await outcome(d, db, mentorId, requestId, type);
}

async function sendIntro(d: OutreachDeps, db: Db, a: IntroRequest, requestId: string): Promise<void> {
  const c = await d.mentorContact(db, a.mentorId);
  const demoTo = mailRedirect(); // demo: every mail goes to one team inbox (mail.ts), so a mentor without an address or from Nova still gets a copy there
  if ((!c.email && !demoTo) || c.optedOut) {
    d.log("[mail] not sent (intro): no reachable address");
    return outcome(d, db, a.mentorId, requestId, "mail_skipped");
  }
  if (c.novaSource && !demoTo) {
    d.log(`[mail] not sent (intro): ${NOVA_LINE}`);
    return outcome(d, db, a.mentorId, requestId, "mail_skipped");
  }
  const r = introEmail({
    mentorFirstName: c.novaSource ? null : c.firstName, // a Nova person's name never leaves the database
    subject: a.subject,
    intro: a.intro,
    why: a.why,
    own: a.own ?? null,
    ask: a.ask,
    seeker: a.seeker,
    cited: a.cited,
    acceptUrl: await d.requestLink(db, requestId, "accept"),
    declineUrl: await d.requestLink(db, requestId, "decline"),
    onboardingUrl: c.firstTime ? await d.mentorLink(db, a.mentorId) : null,
    contactOrigin: c.contactOrigin,
    stopUrl: await d.stopLink(db, requestId),
  });
  await deliver(d, db, "intro", [c.email || demoTo], r, a.mentorId, requestId);
}

/**
 * True when there is nothing to record: no database, or a kit mentor (the kit is the fallback list and its people are not in
 * the pool). The route then answers { ok: true } so the demo never dead-ends on the fallback; the log line says it was a dry run.
 */
export function introDryRun(a: { mentorId: string; hasDatabase: boolean; kitIds: ReadonlySet<string> }, log: (line: string) => void = console.log): boolean {
  if (a.hasDatabase && !a.kitIds.has(a.mentorId)) return false;
  log("[mail] dry run (intro): kit mentor or no database, nothing recorded");
  return true;
}

/**
 * Records the request and emails the mentor. A refusal comes back as { ok: false, reason }. Once the request is recorded
 * the answer is always { ok: true }: the seeker sees the same thing whether the mail went, was a dry run or failed.
 */
export async function requestIntro(db: Db, a: IntroRequest, deps: Partial<OutreachDeps> = {}): Promise<IntroResult> {
  const d = withDeps(deps);
  let requestId: string;
  try {
    requestId = await d.recordRequest(db, { seekerId: a.seekerId, mentorId: a.mentorId, message: [a.subject, a.intro, a.why, a.ask].join("\n\n"), cited: a.cited });
  } catch (err) {
    if (err instanceof RequestRefused) return { ok: false, reason: REFUSAL[err.reason] };
    throw err;
  }
  try {
    await sendIntro(d, db, a, requestId);
  } catch (err) {
    d.log(`[mail] not delivered (intro): ${codeOf(err)}`);
    await outcome(d, db, a.mentorId, requestId, "mail_failed");
  }
  return { ok: true, requestId };
}

export type UpdateView = {
  requestId: string;
  mentorFirstName: string | null;
  slots: string[];
  proposal: string | null;
  scheduledFor: string | null;
  meetingUrl: string | null;
  cancelledBy: "mentor" | "seeker" | null;
  /** When things happened, for the notifications (journey.ts): the answer's date, the others ISO instants; null when it did not happen. */
  answeredAt: string | null;
  scheduledAt: string | null;
  cancelledAt: string | null;
  mentorConfirmedAt: string | null;
};

/**
 * What the seeker's page may show: only what pool's seekerUpdates returns (accepted requests), plus the mentor's first
 * name (never a Nova profile's) and, once scheduled, the meeting link. Nothing about requests that are not accepted. A call
 * that was cancelled stays in the list with who cancelled it, and no time and no link: the seeker has to learn of it.
 */
export async function seekerUpdatesView(db: Db, seekerId: string, deps: Partial<OutreachDeps> = {}): Promise<UpdateView[]> {
  const d = withDeps(deps);
  const out: UpdateView[] = [];
  for (const u of await d.seekerUpdates(db, seekerId)) {
    let name: string | null = null;
    try {
      const c = await d.mentorContact(db, u.mentorId);
      name = c.novaSource ? null : c.firstName;
    } catch { /* no name: the page says "Someone" */ }
    const cancelledBy = u.cancelledBy ?? null;
    out.push({
      requestId: u.requestId,
      mentorFirstName: name,
      slots: cancelledBy ? [] : u.slots,
      proposal: cancelledBy ? null : (u.slots[0] ?? null),
      scheduledFor: cancelledBy ? null : u.scheduledFor,
      meetingUrl: u.scheduledFor && !cancelledBy ? await d.meetingLink(db, u.requestId) : null,
      cancelledBy,
      answeredAt: u.answeredAt,
      scheduledAt: u.scheduledAt,
      cancelledAt: u.cancelledAt,
      mentorConfirmedAt: cancelledBy ? null : u.mentorConfirmedAt,
    });
  }
  return out;
}

export type NoShowReport = { ok: true; recorded: boolean; withdrawn?: boolean; reason?: "call_happened" } | { ok: false; reason: "not_found" | "too_early" | "too_late" };

/**
 * After the call time the seeker says whether the mentor joined. joined = false records the no-show in the pool (the mentor is
 * then left out of the mentor list for 30 days); joined = true records nothing. The pool checks that it is the seeker's own
 * scheduled call and that its time has passed. A failure other than that propagates (the route answers a 500).
 */
export async function reportNoShow(db: Db, a: { seekerId: string; requestId: string; joined: boolean }, deps: Partial<OutreachDeps> = {}): Promise<NoShowReport> {
  return withDeps(deps).recordNoShow(db, a);
}

export type ScheduleResult =
  | { ok: true; scheduledFor: string; meetingUrl: string }
  | { ok: false; reason: ScheduleError["code"] };

/**
 * The seeker approves a slot. The first time, TWO separate emails go out, each to exactly one person, with the date and the
 * meeting link: to the mentor (when reachable, not opted out, not a Nova source) and to the seeker (when we have their
 * address). Neither copy carries a mentor link: the mentor's reply goes to the seeker and quotes the mail, and a mentor
 * token in the seeker's hands would let them change or opt out the mentor. The mentor's stop link was in the first email
 * and is on every mentor page. Each one's reply-to is the other person's address, so they can write before the call. One mail
 * failing never stops the other. Approving the same slot again sends nothing.
 */
export async function approveSchedule(
  db: Db,
  a: { seekerId: string; requestId: string; when: string; seekerContact?: { email: string; firstName: string; picture?: string } | null },
  deps: Partial<OutreachDeps> = {},
): Promise<ScheduleResult> {
  const d = withDeps(deps);
  let r;
  try {
    r = await d.scheduleRequest(db, { requestId: a.requestId, seekerId: a.seekerId, when: a.when });
  } catch (err) {
    if (err instanceof ScheduleError) return { ok: false, reason: err.code };
    throw err;
  }
  const meetingUrl = await d.meetingLink(db, r.requestId);
  if (!r.already) {
    let c: MentorContact | null = null;
    try {
      c = await d.mentorContact(db, r.mentorId);
    } catch (err) {
      d.log(`[mail] not delivered (schedule): ${codeOf(err)}`); // no mentor copy; the seeker's copy still goes, without a reply line
    }
    const demoTo = mailRedirect();
    const mentorEmail = c && !c.optedOut && (!c.novaSource || demoTo) ? c.email || demoTo || null : null;
    const seekerEmail = a.seekerContact?.email || null;
    const seekerName = a.seekerContact?.firstName || null;
    const attempt = async (who: "mentor" | "seeker", send: () => Promise<void>) => {
      try {
        await send();
      } catch (err) {
        d.log(`[mail] not delivered (schedule, ${who}): ${codeOf(err)}`);
        await outcome(d, db, r.mentorId, r.requestId, "mail_failed");
      }
    };
    if (!mentorEmail && !seekerEmail) {
      d.log("[mail] not sent (schedule): no reachable address");
      await outcome(d, db, r.mentorId, r.requestId, "mail_skipped");
    }
    if (mentorEmail) {
      await attempt("mentor", async () => {
        const mail = scheduleEmail({ toFirstName: c!.novaSource ? null : c!.firstName, otherFirstName: seekerName, whenIso: r.scheduledFor, meetingUrl, stopUrl: null, canReply: !!seekerEmail });
        await deliver(d, db, "schedule", [mentorEmail], mail, r.mentorId, r.requestId, seekerEmail ?? undefined);
      });
    }
    if (seekerEmail) {
      await attempt("seeker", async () => {
        const mail = scheduleEmail({ toFirstName: seekerName, otherFirstName: c?.firstName ?? null, whenIso: r.scheduledFor, meetingUrl, stopUrl: null, canReply: !!mentorEmail });
        await deliver(d, db, "schedule", [seekerEmail], mail, r.mentorId, r.requestId, mentorEmail ?? undefined);
      });
    }
  }
  return { ok: true, scheduledFor: r.scheduledFor, meetingUrl };
}
