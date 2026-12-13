import crypto from "node:crypto";
import type http from "node:http";
import { forgetMentors, sharedDb } from "./appApi";
import { askCalendar, bookCompletionCall, cancelCall, proposeSlots, startCall } from "./booking";
import { chooseStages, completeness } from "./completeness";
import { clock, get, getSecret, type Db } from "./db";
import { CALL_EARLY_MS, CALL_LATE_MS, checkCallTime, confirmEnrichment, enrichTurn, finishEnrichment } from "./enrich";
import { makeToken, readAttendToken, readCancelToken, readMeetingToken, readToken } from "./links";
import { bPage, confirmB } from "./onboarding";
import { dataSources, personFirstName } from "./outreach";
import { educationEntries } from "./mentors";
import * as pages from "./pages";
import { feedbackOpen, getMeeting, meetingLinks, readFeedback, recordFeedback } from "./meetings";
import { attendableMeeting, cancelMeeting, cancellableMeeting, confirmAttendance, markRefreshed, notifyMeetingCancelled } from "./reminders";
import { MAX_SLOTS, SlotError, acceptRequest, declineRequest, mentorBookedTimes } from "./requests";
import { optOut, personOptedOut } from "./suppression";
import { CALLS_PER_MONTH, type DraftCard } from "./types";

// The mentor pages: everything under /mentor/. Signed links (links.ts), no accounts. handleMentor returns
// false for any other URL, so the app's own router can call it first:
//   GET  /mentor/<token>                 the mentor's page, by state: opted out, level B, level C, booked, ready
//   POST /mentor/<token>/confirm         B: the three answers (confirmB)
//   POST /mentor/<token>/calls           ready: change calls per month, 0 pauses
//   POST /mentor/<token>/book            C: book a completion call (bookCompletionCall)
//   POST /mentor/<token>/cancel          cancel the booked call
//   POST /mentor/<token>/optout          opt out (origin stop_link)
//   POST /mentor/<token>/call/start      the browser call: the agent's first line (startCall)
//   POST /mentor/<token>/call/turn       { text } -> the agent's next line (enrichTurn)
//   POST /mentor/<token>/call/finish     -> the draft card (finishEnrichment, or the known data without a key)
//   POST /mentor/<token>/call/confirm    { card } -> saved (confirmEnrichment)
//   GET  /mentor/r/<token>?a=accept|decline   the question page (changes nothing: mail scanners open links)
//   POST /mentor/r/<token>/answer        { a: accept, slot: [...] } (acceptRequest) or { a: decline } (declineRequest)
//   GET  /mentor/r/<token>?a=accept      once the seeker approved a slot: the booked chat (M2: time, Join the call, Calendar)
//   GET  /mentor/r/<token>/llamada       the live call inside Routes (Jitsi embedded), from «Join the call» (decision 672)
//   GET  /mentor/r/<token>/feedback      the after-call feedback page (M3), from the "We have talked" button
//   POST /mentor/r/<token>/feedback      { rating, learned, secondTalk } -> the mentor's feedback after the call (recordFeedback)
//   GET  /mentor/x/<x token>             "Cancel your chat on <time>?" with one button (changes nothing; either side's link)
//   POST /mentor/x/<x token>             cancel the booked call (cancelMeeting), tell the other person (the callback of setOnMeetingCancelled)
//   GET  /mentor/y/<y token>             "Your chat is on <time>" with one button, "I'll be there" (changes nothing; either side's link, the day before)
//   POST /mentor/y/<y token>             confirm that side's attendance (confirmAttendance: only a scheduled, not cancelled, future call; idempotent)
//   GET  /mentor/<token>/fresh           "Is your path still current?" with one button (changes nothing)
//   POST /mentor/<token>/fresh           the profile stays as it is (markRefreshed)
//   GET  /mentor/<token>/profile         "Review your profile": the B form prefilled, for any level but C (C goes to its usual page)
//   POST /mentor/<token>/profile         save it as the B confirm does, then markRefreshed
//   GET  /mentor/<token>/optout and /mentor/r/<token>/optout   a confirmation page (changes nothing)
//   POST /mentor/r/<token>/optout        opt out from a request email
// handleMeeting serves GET /reunion/<v token>: the page of one meeting (a placeholder until the meeting room exists).

const PREFIX = "/mentor/";
const CANCELLED = "This chat was cancelled.";
const MEETING_PREFIX = "/reunion/";
const MAX_BODY = 64 * 1024;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type Req = http.IncomingMessage;
type Res = http.ServerResponse;
type Flash = { kind: "ok" | "error"; text: string };

// What happens after a mentor answers on their page that the seeker may want to hear of (push notifications, caminos/src/pushEvents.ts).
// The caminos server registers the callbacks. They are fired without being awaited (the mentor's page never waits for a push),
// and an error is logged by its code only and never reaches the mentor.
export type RequestAccepted = { requestId: string; mentorId: string; seekerId: string };
export type MentorConfirmed = { requestId: string; mentorId: string; seekerId: string; scheduledFor: string };

let onAccepted: ((a: RequestAccepted) => Promise<void>) | undefined;
let onMentorConfirmed: ((c: MentorConfirmed) => Promise<void>) | undefined;

/** Called after a mentor's accept is recorded (the request just became 'accepted'; the seeker still has to pick a time). */
export function setOnRequestAccepted(fn: ((a: RequestAccepted) => Promise<void>) | undefined): void {
  onAccepted = fn;
}
/** Called after the mentor's "I'll be there" is recorded for a booked call (the first press only). */
export function setOnMentorConfirmed(fn: ((c: MentorConfirmed) => Promise<void>) | undefined): void {
  onMentorConfirmed = fn;
}
const inFlight = new Set<Promise<void>>();
/** Starts the callback and returns at once; the promise is kept until it settles, for callbacksSettled. */
function callBack<T>(name: string, fn: ((x: T) => Promise<void>) | undefined, x: T): void {
  if (!fn) return;
  const p = Promise.resolve()
    .then(() => fn(x))
    .catch((err) => console.error(`[mentor] ${name} ${(err as { code?: string } | null)?.code ?? (err as Error | null)?.name}`))
    .finally(() => inFlight.delete(p));
  inFlight.add(p);
}
export const notifyRequestAccepted = (a: RequestAccepted): void => callBack("accept_callback", onAccepted, a);
export const notifyMentorConfirmed = (c: MentorConfirmed): void => callBack("confirm_callback", onMentorConfirmed, c);
/** Resolves when every callback fired so far has settled (tests; the server never waits for them). */
export async function callbacksSettled(): Promise<void> {
  while (inFlight.size) await Promise.allSettled([...inFlight]);
}

// Fixed messages, chosen by a short code in the redirect: the page never echoes the query string.
const FLASH: Record<string, Flash> = {
  saved: { kind: "ok", text: "Done, we have saved your answers. Thank you." },
  booked: { kind: "ok", text: "Call booked." },
  cancelled: { kind: "ok", text: "We have cancelled your call." },
  invalid: { kind: "error", text: "Check your answers: tick at least one way to help or write a topic, and choose how many chats a month and whom you prefer to help." },
  bad_phone: { kind: "error", text: "That phone number does not look valid. Write it with the prefix (+34) or with its 9 digits." },
  bad_slot: { kind: "error", text: "That time is no longer available. Choose another one." },
  phone_in_use: { kind: "error", text: "That phone number cannot be used. Try another one." },
  consent: { kind: "error", text: "We need you to agree that we use your phone for the call you are booking." },
  unavailable: { kind: "error", text: "That is not available right now." },
  feedback_invalid: { kind: "error", text: "Choose a rating from 1 to 5 and whether you would meet again. What you take away fits in one line." },
};

// Why a mentor's slots were refused when accepting (acceptRequest).
const SLOT_FLASH: Record<SlotError["code"], Flash> = {
  no_slots: { kind: "error", text: "Pick at least one time." },
  too_many_slots: { kind: "error", text: `Choose at most ${MAX_SLOTS} times.` },
  bad_slot: { kind: "error", text: "One of the times is no longer valid; choose another one." },
};
const PAST_FLASH: Flash = { kind: "error", text: "The times you picked have already passed; choose others." };

// ---------------------------------------------------------------------------------------------
// Responses

/** `csp`: a page's own policy (only the live call page, which loads Jitsi); default: nonce scripts and styles only. */
const html = (res: Res, status: number, body: string, nonce: string, csp?: string): void => {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer", // the token is in the URL
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
    "content-security-policy": csp ?? `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  });
  res.end(body);
};

const json = (res: Res, status: number, data: unknown): void => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(data));
};

const redirect = (res: Res, to: string): void => {
  res.writeHead(303, { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  res.end();
};

const newNonce = () => crypto.randomBytes(16).toString("base64");

function plainPage(res: Res, status: number, title: string, text: string): void {
  const nonce = newNonce();
  html(res, status, pages.pageMessage({ nonce, base: "", sources: [], firstName: null }, title, text), nonce);
}

// ---------------------------------------------------------------------------------------------
// Requests

async function readRaw(req: Req): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    size += buf.length;
    if (size > MAX_BODY) throw new HttpError(413, "body too large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

type Body = Record<string, unknown>;

/** A form (application/x-www-form-urlencoded) or a JSON object. Repeated form fields become arrays. */
async function readBody(req: Req): Promise<Body> {
  const raw = await readRaw(req);
  if (String(req.headers["content-type"] ?? "").includes("application/json")) {
    let v: unknown;
    try {
      v = raw ? JSON.parse(raw) : {};
    } catch {
      throw new HttpError(400, "body is not JSON");
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "body must be a JSON object");
    return v as Body;
  }
  const out: Body = Object.create(null);
  for (const [k, v] of new URLSearchParams(raw)) out[k] = k in out ? [...([] as string[]).concat(out[k] as string | string[]), v] : v;
  return out;
}

const str = (v: unknown, max: number): string => (typeof v === "string" && v.length <= max ? v : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

// ---------------------------------------------------------------------------------------------
// The person's data

type BookedRow = { id: number; channel: string; scheduled_for: string; transcript: string };

const openBooking = (db: Db, personId: string) =>
  get<BookedRow>(db, "SELECT id, channel, scheduled_for, transcript FROM pool_enrichment WHERE person_id = ? AND status = 'open' AND scheduled_for IS NOT NULL ORDER BY id DESC LIMIT 1", personId);

const hasTurns = (transcript: string): boolean => {
  try {
    return (JSON.parse(transcript) as unknown[]).length > 0;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------------------------
// The mentor's page

async function showPerson(res: Res, db: Db, token: string, personId: string, flashCode: string | null): Promise<void> {
  const nonce = newNonce();
  const ctx: pages.Ctx = {
    nonce,
    base: `${PREFIX}${token}`,
    sources: await dataSources(db, personId),
    firstName: await personFirstName(db, personId),
    flash: flashCode ? FLASH[flashCode] : undefined,
  };
  if (await personOptedOut(db, personId)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
  const c = await completeness(db, personId);
  if (c.level === "C") {
    const b = await openBooking(db, personId);
    let booking: pages.Booking | null = null;
    if (b) {
      const started = hasTurns(b.transcript);
      let dueNow = false;
      let expired = false;
      try {
        checkCallTime(b.scheduled_for, clock());
        dueNow = true;
      } catch (err) {
        expired = !started && (err as Error).message === "too_late";
      }
      booking = { when: b.scheduled_for, channel: b.channel, dueNow, started, expired };
    }
    return html(res, 200, pages.pageC(ctx, c.missing, proposeSlots(clock(), 6), booking), nonce);
  }
  const page = await bPage(db, personId);
  if (c.level === "ready") return html(res, 200, pages.pageReady(ctx, page.prefill.callsPerMonth), nonce);
  return html(res, 200, pages.pageB(ctx, page.known, page.prefill), nonce);
}

const CALL_ERRORS: Record<string, [number, string]> = {
  not_booked: [409, "You have no call booked."],
  too_early: [409, `It is not time for your call yet. You can start ${CALL_EARLY_MS / 60_000} minutes before.`],
  too_late: [409, `The time of your call has passed (up to ${CALL_LATE_MS / 60_000} minutes after). Book another one.`],
  opted_out: [403, "You asked us not to write to you again."],
};

/** Has this mentor signed up (a confirmed profile)? Only then does "is your path still current?" mean anything. */
const refreshable = async (db: Db, personId: string): Promise<boolean> =>
  !!(await get(db, "SELECT 1 AS x FROM pool_mentor_profile WHERE person_id = ? AND confirmed_at IS NOT NULL", personId));

/** The profile and "still current?" pages are for signed-up mentors with their matching data complete; level C goes to its usual page. */
const canReview = async (db: Db, personId: string): Promise<boolean> => (await refreshable(db, personId)) && (await completeness(db, personId)).level !== "C";

/** GET /mentor/<token>/profile and /fresh. Nothing here changes anything. */
async function personReview(res: Res, db: Db, token: string, personId: string, which: "profile" | "fresh", flashCode: string | null): Promise<void> {
  const nonce = newNonce();
  const ctx: pages.Ctx = { nonce, base: `${PREFIX}${token}`, sources: await dataSources(db, personId), firstName: await personFirstName(db, personId), flash: flashCode ? FLASH[flashCode] : undefined };
  if (await personOptedOut(db, personId)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
  // A person with missing matching data (level C) is sent to their usual page, and so is someone who never signed up.
  if (!(await canReview(db, personId))) return redirect(res, `${PREFIX}${token}`);
  if (which === "fresh") return html(res, 200, pages.pageFresh(ctx, `${PREFIX}${token}/profile`), nonce);
  const page = await bPage(db, personId);
  return html(res, 200, pages.pageB(ctx, page.known, page.prefill, { review: true }), nonce);
}

async function personPost(req: Req, res: Res, db: Db, token: string, personId: string, action: string): Promise<void> {
  const to = (code: string) => redirect(res, `${PREFIX}${token}${code ? `?m=${code}` : ""}`);

  if (action === "optout") {
    await optOut(db, { personId }, "stop_link");
    forgetMentors();
    return to("");
  }
  if (await personOptedOut(db, personId)) {
    if (action.startsWith("call/")) return json(res, 403, { error: CALL_ERRORS.opted_out[1], code: "opted_out" });
    return to("");
  }

  if (action === "fresh") {
    if (!(await canReview(db, personId))) return to("");
    await markRefreshed(db, personId);
    const nonce = newNonce();
    return html(res, 200, pages.pageFreshDone({ nonce, base: `${PREFIX}${token}`, sources: [], firstName: null }, `${PREFIX}${token}/profile`), nonce);
  }

  if (action === "confirm" || action === "calls" || action === "profile") {
    const level = (await completeness(db, personId)).level;
    if (level === "C") return to("unavailable");
    const body = await readBody(req);
    const prev = (await bPage(db, personId)).prefill;
    const answers =
      action === "confirm" || action === "profile"
        ? { helpTypes: list(body.helpTypes), topic: str(body.topic, 300), callsPerMonth: Number(str(body.callsPerMonth, 2) || NaN), audience: list(body.audience) }
        : { helpTypes: prev.helpTypes, topic: prev.topic, callsPerMonth: Number(str(body.callsPerMonth, 2) || NaN), audience: prev.audience };
    try {
      await confirmB(db, personId, answers);
    } catch {
      return action === "profile" ? redirect(res, `${PREFIX}${token}/profile?m=invalid`) : to("invalid");
    }
    if (action === "profile") await markRefreshed(db, personId);
    forgetMentors();
    return to("saved");
  }

  if (action === "book") {
    const body = await readBody(req);
    if (str(body.consent, 10) !== "yes") return to("consent");
    try {
      await bookCompletionCall(db, personId, { when: str(body.when, 40), phone: str(body.phone, 30), channel: "web_voice" });
    } catch (err) {
      const code = (err as Error).message;
      return to(code === "bad_phone" ? "bad_phone" : code === "phone_in_use" ? "phone_in_use" : ["bad_time", "time_in_past", "too_far", "outside_window"].includes(code) ? "bad_slot" : "unavailable");
    }
    return to("booked");
  }

  if (action === "cancel") {
    const b = await openBooking(db, personId);
    if (b) await cancelCall(db, b.id);
    return to("cancelled");
  }

  if (action.startsWith("call/")) return callApi(req, res, db, personId, action.slice("call/".length));
  throw new HttpError(404, "not found");
}

// ---------------------------------------------------------------------------------------------
// The browser call

/** What the pool already knows, as a card to edit: the way out when Claude cannot make one. */
async function knownCard(db: Db, personId: string): Promise<DraftCard> {
  const page = await bPage(db, personId);
  return {
    education: (await educationEntries(db, personId)).map((e) => e.name),
    stages: ((await chooseStages(db, personId))?.stages ?? []).map((s) => ({ title: s.title, companyKind: s.company_kind ?? "", city: s.city ?? "", from: s.from_ym ?? "", to: s.is_current ? null : (s.to_ym ?? "") })),
    city: page.known.city ?? "",
    helpTypes: page.prefill.helpTypes,
    topic: page.prefill.topic,
    callsPerMonth: page.prefill.callsPerMonth,
    audience: page.prefill.audience,
  };
}

const isStrings = (v: unknown, n: number, max: number): v is string[] => Array.isArray(v) && v.length <= n && v.every((x) => typeof x === "string" && x.length <= max);

/** The card the mentor confirmed, checked field by field (anything else is a 400, never a crash inside the pool). */
function readCard(v: unknown): DraftCard {
  const bad = () => new HttpError(400, "card is not valid");
  const c = v as Partial<DraftCard> | null;
  if (!c || typeof c !== "object") throw bad();
  if (!isStrings(c.education, 10, 200) || !isStrings(c.helpTypes, 10, 100) || !isStrings(c.audience, 10, 100)) throw bad();
  if (typeof c.city !== "string" || c.city.length > 100 || typeof c.topic !== "string" || c.topic.length > 300) throw bad();
  if (c.callsPerMonth !== null && !(CALLS_PER_MONTH as readonly unknown[]).includes(c.callsPerMonth)) throw bad();
  if (!Array.isArray(c.stages) || c.stages.length > 15) throw bad();
  for (const s of c.stages) {
    if (!s || typeof s !== "object" || ![s.title, s.companyKind, s.city, s.from].every((x) => typeof x === "string" && x.length <= 200) || !(s.to === null || (typeof s.to === "string" && s.to.length <= 7))) throw bad();
  }
  return c as DraftCard;
}

async function callApi(req: Req, res: Res, db: Db, personId: string, action: string): Promise<void> {
  const fail = (code: string) => {
    const [status, error] = CALL_ERRORS[code] ?? [500, "Something went wrong."];
    return json(res, status, { error, code });
  };
  const e = await openBooking(db, personId);
  if (!e || e.channel !== "web_voice") return fail("not_booked");
  const body = await readBody(req);
  try {
    if (action === "start") {
      // The first line is the booked call's check (startCall); a call already begun just continues.
      return json(res, 200, hasTurns(e.transcript) ? await enrichTurn(db, e.id) : await startCall(db, e.id));
    }
    if (action === "turn") {
      const text = str(body.text, 2000).trim();
      if (!text) throw new HttpError(400, "text is required");
      return json(res, 200, await enrichTurn(db, e.id, text));
    }
    if (action === "finish") {
      try {
        return json(res, 200, { card: await finishEnrichment(db, e.id), fallback: false });
      } catch {
        return json(res, 200, { card: await knownCard(db, personId), fallback: true }); // no key, or the API failed
      }
    }
    if (action === "confirm") {
      await confirmEnrichment(db, e.id, readCard(body.card));
      forgetMentors();
      return json(res, 200, { ok: true, level: (await completeness(db, personId)).level });
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const code = (err as Error).message;
    if (code in CALL_ERRORS) return fail(code);
    throw err;
  }
  throw new HttpError(404, "not found");
}

// ---------------------------------------------------------------------------------------------
// Answering a request

async function requestRoute(req: Req, res: Res, db: Db, url: URL, secret: string, segs: string[]): Promise<void> {
  const t = readToken(secret, segs[1] ?? "");
  const row = t?.kind === "r" ? await get<{ mentor_id: string; seeker_id: string; status: string; cancelled_at: string | null }>(db, "SELECT mentor_id, seeker_id, status, cancelled_at FROM pool_request WHERE id = ?", t.id) : undefined;
  if (!t || !row) throw new HttpError(404, "not found");
  const base = `${PREFIX}r/${segs[1]}`;
  const nonce = newNonce();
  const ctx: pages.Ctx = { nonce, base, sources: await dataSources(db, row.mentor_id), firstName: null };

  if (segs.length === 3 && segs[2] === "optout") {
    // A GET only asks: mail scanners open every link, so opting out is the POST of the button on this page.
    if (req.method === "GET") return html(res, 200, pages.pageOptOutConfirm(ctx), nonce);
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    await optOut(db, { personId: row.mentor_id }, "stop_link");
    forgetMentors();
    return html(res, 200, pages.pageOptedOut(ctx), nonce);
  }
  const profile = `${PREFIX}${makeToken(secret, "m", row.mentor_id)}`;
  const answered = row.status === "accepted" || row.status === "declined";
  const outcome = (): "accepted" | "declined" | "expired" => (answered ? (row.status as "accepted" | "declined") : "expired");
  const toPage = (code: string) => redirect(res, `${base}?a=accept${code ? `&m=${code}` : ""}`);
  const cancelledPage = () => html(res, 200, pages.pageMessage(ctx, "Your chat", CANCELLED), nonce);
  // The accept page: a two-week calendar from today, the mentor's booked Routes chats shown as busy (times only).
  const askPage = async (c: pages.Ctx, suggested: "accept" | "decline", picked: string[] = []) =>
    pages.pageRequestAsk(c, suggested, askCalendar(clock()), { busy: await mentorBookedTimes(db, row.mentor_id), picked, max: MAX_SLOTS });
  const toFeedback = (code: string) => redirect(res, `${base}/feedback${code ? `?m=${code}` : ""}`);

  // M3, the mentor's feedback after the call, is its own page: GET shows the form (or the thanks), POST saves it.
  if (segs.length === 3 && segs[2] === "feedback") {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    if (row.cancelled_at) return cancelledPage();
    const m = row.status === "accepted" ? await getMeeting(db, t.id) : null;
    if (!m) return toPage(row.status === "accepted" ? "" : "unavailable");
    if (req.method === "GET") {
      if (!m.mentorFeedback && !feedbackOpen(m)) return toPage("");
      const code = url.searchParams.get("m");
      if (code === "feedback_invalid") ctx.flash = FLASH[code];
      return html(res, 200, pages.pageFeedback(ctx, `${base}?a=accept`, !!m.mentorFeedback), nonce);
    }
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    try {
      await recordFeedback(db, t.id, "mentor", readFeedback(await readBody(req)));
    } catch (err) {
      const code = (err as Error).message;
      if (code === "bad_feedback") return toFeedback("feedback_invalid");
      if (code === "already_given") return toFeedback("");
      return toPage("unavailable");
    }
    return toFeedback("");
  }

  // The live call inside Routes (decision 672): Jitsi embedded, only for a call the seeker has scheduled.
  if (segs.length === 3 && segs[2] === "llamada" && req.method === "GET") {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    if (row.cancelled_at) return cancelledPage();
    const m = row.status === "accepted" ? await getMeeting(db, t.id) : null;
    if (!m) return toPage(row.status === "accepted" ? "" : "unavailable");
    return html(res, 200, pages.pageLiveCall(ctx, m.room, m.scheduledFor, `${base}?a=accept`), nonce, pages.liveCallCsp(nonce));
  }

  // An accepted request: the booked chat (M2) once the seeker approved a slot, else the thanks of main's flow
  // ("when this person picks one of your times, you will both get an email").
  const showAccepted = async (already: boolean): Promise<void> => {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    if (row.cancelled_at) return cancelledPage();
    const m = await getMeeting(db, t.id);
    if (!m) return html(res, 200, pages.pageRequest(ctx, "accepted", already, profile), nonce);
    return html(res, 200, pages.pageBooked(ctx, {
      when: m.scheduledFor, joinUrl: `${base}/llamada`, calendar: meetingLinks(m).calendar,
      feedbackUrl: `${base}/feedback`, feedbackOpen: feedbackOpen(m), feedbackGiven: !!m.mentorFeedback, profileLink: profile,
      roomUrl: `/mentor-room/${segs[1]}`, // the same request token opens the mentor room in caminos
    }), nonce);
  };

  // Opening a link only asks. Mail scanners and previewers fetch every GET link before the person clicks, so
  // the answer is a POST (a button), never a GET: otherwise a scanner could accept for the mentor.
  if (segs.length === 2) {
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    const a = url.searchParams.get("a");
    if (a !== "accept" && a !== "decline") throw new HttpError(400, "bad link");
    if (row.status === "accepted") return showAccepted(true);
    if (row.status !== "sent") return html(res, 200, pages.pageRequest(ctx, outcome(), answered, profile), nonce);
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    return html(res, 200, await askPage(ctx, a), nonce);
  }
  if (segs.length !== 3 || segs[2] !== "answer") throw new HttpError(404, "not found");
  if (req.method !== "POST") throw new HttpError(405, "method not allowed");
  const body = await readBody(req);
  const a = String(body.a ?? "");
  if (a !== "accept" && a !== "decline") throw new HttpError(400, "bad answer");
  // Only a pending request changes; a second answer never flips one already given.
  if (row.status === "accepted") return showAccepted(true);
  if (row.status !== "sent") return html(res, 200, pages.pageRequest(ctx, outcome(), answered, profile), nonce);
  // Someone who opted out answers nothing (no contact after "no more messages"): the request stays open and expires.
  if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
  // Somebody answered between the read above and now (a double click): show what the request says now.
  const answeredMeanwhile = async () => {
    const now = (await get<{ status: string }>(db, "SELECT status FROM pool_request WHERE id = ?", t.id))?.status;
    const done = now === "accepted" || now === "declined";
    return html(res, 200, pages.pageRequest(ctx, done ? now : "expired", done, profile), nonce);
  };
  if (a === "accept") {
    // Slots that passed while the page was open are dropped; only when none is left does the mentor choose again.
    const marked = list(body.slot);
    const at = clock().getTime();
    const slots = marked.filter((s) => !(Date.parse(s) <= at));
    if (marked.length && !slots.length) return html(res, 200, await askPage({ ...ctx, flash: PAST_FLASH }, "accept"), nonce);
    try {
      if (!(await acceptRequest(db, t.id, slots))) return answeredMeanwhile();
    } catch (err) {
      if (!(err instanceof SlotError)) throw err;
      // The request stays open: ask again, with a fresh calendar, the reason and the times still valid already picked.
      return html(res, 200, await askPage({ ...ctx, flash: SLOT_FLASH[err.code] }, "accept", slots), nonce);
    }
    notifyRequestAccepted({ requestId: t.id, mentorId: row.mentor_id, seekerId: row.seeker_id }); // fired, not awaited
    return html(res, 200, pages.pageRequest(ctx, "accepted", false, profile), nonce);
  }
  if (!(await declineRequest(db, t.id))) return answeredMeanwhile();
  return html(res, 200, pages.pageRequest(ctx, "declined", false, profile), nonce);
}

// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// Cancelling a booked call (the link in the mails of both people)

const NO_CANCEL = "This chat can no longer be cancelled.";

async function cancelRoute(req: Req, res: Res, db: Db, segs: string[]): Promise<void> {
  const t = segs.length === 2 ? await readCancelToken(db, segs[1]) : null;
  if (!t) throw new HttpError(404, "not found");
  if (req.method !== "GET" && req.method !== "POST") throw new HttpError(405, "method not allowed");
  const nonce = newNonce();
  const ctx: pages.Ctx = { nonce, base: "", sources: [], firstName: null };
  const gone = () => html(res, 200, pages.pageMessage(ctx, "Chat", NO_CANCEL), nonce);
  // A GET only asks: mail scanners open every link, so cancelling is the POST of the button on this page.
  if (req.method === "GET") {
    const open = await cancellableMeeting(db, t.requestId);
    return open ? html(res, 200, pages.pageCancelConfirm(ctx, open.scheduledFor, `${PREFIX}x/${segs[1]}`), nonce) : gone();
  }
  const done = await cancelMeeting(db, t.requestId, t.side);
  if (!done.cancelled || !done.scheduledFor) return gone();
  await notifyMeetingCancelled({ requestId: t.requestId, mentorId: done.mentorId, seekerId: done.seekerId, scheduledFor: done.scheduledFor, by: t.side });
  return html(res, 200, pages.pageMessage(ctx, "Chat cancelled", "Done. We've let the other person know."), nonce);
}

// ---------------------------------------------------------------------------------------------
// Confirming attendance the day before (the link in the reminder mail of both people)

const NO_ATTEND = "This chat can no longer be confirmed.";

async function attendRoute(req: Req, res: Res, db: Db, segs: string[]): Promise<void> {
  const t = segs.length === 2 ? await readAttendToken(db, segs[1]) : null;
  if (!t) throw new HttpError(404, "not found");
  if (req.method !== "GET" && req.method !== "POST") throw new HttpError(405, "method not allowed");
  const nonce = newNonce();
  const ctx: pages.Ctx = { nonce, base: "", sources: [], firstName: null };
  const thanks = (when: string) => html(res, 200, pages.pageMessage(ctx, "Confirmed", `You're confirmed for ${pages.whenLabel(when)} (Madrid time). See you there.`), nonce);
  const gone = () => html(res, 200, pages.pageMessage(ctx, "Chat", NO_ATTEND), nonce);
  // A GET only asks: mail scanners open every link, so confirming is the POST of the button on this page.
  if (req.method === "GET") {
    const open = await attendableMeeting(db, t.requestId, t.side);
    if (!open) return gone();
    return open.confirmed ? thanks(open.scheduledFor) : html(res, 200, pages.pageAttendConfirm(ctx, open.scheduledFor, `${PREFIX}y/${segs[1]}`), nonce);
  }
  const done = await confirmAttendance(db, t.requestId, t.side);
  if (!done.scheduledFor || (!done.confirmed && !done.already)) return gone();
  if (done.confirmed && t.side === "mentor") notifyMentorConfirmed({ requestId: t.requestId, mentorId: done.mentorId, seekerId: done.seekerId, scheduledFor: done.scheduledFor });
  return thanks(done.scheduledFor);
}

// ---------------------------------------------------------------------------------------------

async function route(req: Req, res: Res, db: Db, url: URL): Promise<void> {
  const segs = url.pathname.slice(PREFIX.length).split("/");
  if (segs[segs.length - 1] === "") segs.pop();
  const secret = await getSecret(db);
  if (segs[0] === "r") return requestRoute(req, res, db, url, secret, segs);
  if (segs[0] === "x") return cancelRoute(req, res, db, segs);
  if (segs[0] === "y") return attendRoute(req, res, db, segs);

  const t = readToken(secret, segs[0] ?? "");
  const personId = t?.kind === "m" ? t.id : undefined;
  if (!personId || !(await get(db, "SELECT 1 AS x FROM pool_person WHERE id = ?", personId))) throw new HttpError(404, "not found");

  if (segs.length === 1) {
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    const m = url.searchParams.get("m");
    return showPerson(res, db, segs[0], personId, m && Object.hasOwn(FLASH, m) ? m : null);
  }
  if (segs.length === 2 && segs[1] === "optout" && req.method === "GET") {
    const nonce = newNonce();
    return html(res, 200, pages.pageOptOutConfirm({ nonce, base: `${PREFIX}${segs[0]}`, sources: [], firstName: null }), nonce);
  }
  if (segs.length === 2 && (segs[1] === "profile" || segs[1] === "fresh") && req.method === "GET") {
    const m = url.searchParams.get("m");
    return personReview(res, db, segs[0], personId, segs[1], m && Object.hasOwn(FLASH, m) ? m : null);
  }
  if (req.method !== "POST") throw new HttpError(405, "method not allowed");
  return personPost(req, res, db, segs[0], personId, segs.slice(1).join("/"));
}

/** The error page or JSON for a failed request. No names, emails or phones in logs: only what kind of failure it was. */
function fail(res: Res, err: unknown, isJson: boolean, tag: string): void {
  if (res.headersSent) return;
  if (err instanceof HttpError) {
    if (isJson) json(res, err.status, { error: err.status === 404 ? "Not found." : "Invalid request." });
    else if (err.status === 404) plainPage(res, 404, "Link not valid", "This link is not valid or is incomplete. Use the link in the message you received.");
    else plainPage(res, err.status, err.status === 405 ? "Not available" : "Invalid request", "We could not handle this request.");
  } else {
    console.error(`[${tag}] ${(err as { code?: string }).code ?? (err as Error).name}${process.env.POOL_DEBUG === "1" ? `: ${(err as Error).message}` : ""}`);
    if (isJson) json(res, 500, { error: "Something went wrong. Please try again." });
    else plainPage(res, 500, "Something went wrong", "Please try again in a few minutes.");
  }
}

/**
 * Handle any URL under /mentor/ and return true; return false for anything else (the caller goes on).
 * `db` is for tests: by default the pool's shared connection (DATABASE_URL).
 */
export async function handleMentor(req: Req, res: Res, db?: Db): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return false;
  }
  if (!url.pathname.startsWith(PREFIX)) return false;
  // No database configured (caminos on the kit only): the mentor pages do not exist, the app answers its own 404.
  if (!db && !process.env.DATABASE_URL) return false;
  try {
    await route(req, res, db ?? (await sharedDb()), url);
  } catch (err) {
    fail(res, err, url.pathname.includes("/call/"), "mentor");
  }
  return true;
}

/**
 * GET /reunion/<v token>: the page of one meeting, for the two people who got the link in the email. Returns false for
 * any other URL, and when there is no DATABASE_URL and no `db` (like handleMentor). A bad token is the same 404 page.
 * It shows the time, «Join the call» and «Add to Google Calendar», no names or contacts (it does not know which of the
 * two opens it, so no feedback button). GET /reunion/<v token>/llamada is the call itself, inside Routes (decision 672).
 */
export async function handleMeeting(req: Req, res: Res, db?: Db): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return false;
  }
  if (!url.pathname.startsWith(MEETING_PREFIX)) return false;
  if (!db && !process.env.DATABASE_URL) return false;
  try {
    const conn = db ?? (await sharedDb());
    const segs = url.pathname.slice(MEETING_PREFIX.length).split("/");
    if (segs[segs.length - 1] === "") segs.pop();
    if (segs.length !== 1 && !(segs.length === 2 && segs[1] === "llamada")) throw new HttpError(404, "not found");
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    const requestId = await readMeetingToken(conn, segs[0]);
    // Only an accepted request has a meeting: a declined or pending one answers like a missing one.
    const row = requestId ? await get<{ scheduled_for: string | null; cancelled_at: string | null }>(conn, "SELECT scheduled_for, cancelled_at FROM pool_request WHERE id = ? AND status = 'accepted'", requestId) : undefined;
    if (!row) throw new HttpError(404, "not found");
    const nonce = newNonce();
    const ctx: pages.Ctx = { nonce, base: "", sources: [], firstName: null };
    const page = `${MEETING_PREFIX}${segs[0]}`;
    const m = row.cancelled_at ? null : await getMeeting(conn, requestId!);
    if (row.cancelled_at) html(res, 200, pages.pageMessage(ctx, "Your chat", CANCELLED), nonce);
    else if (!m) html(res, 200, pages.pageMessage(ctx, "Your chat", "There is no time yet. When one is chosen, you will both get an email."), nonce);
    else if (segs.length === 2) html(res, 200, pages.pageLiveCall(ctx, m.room, m.scheduledFor, page), nonce, pages.liveCallCsp(nonce));
    else html(res, 200, pages.pageBooked(ctx, { when: m.scheduledFor, joinUrl: `${page}/llamada`, calendar: meetingLinks(m).calendar, feedbackUrl: null, feedbackOpen: false, feedbackGiven: false, profileLink: null }), nonce);
  } catch (err) {
    fail(res, err, false, "meeting");
  }
  return true;
}
