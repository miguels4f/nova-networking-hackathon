// Demo server: npm run dev -> http://localhost:5173
// Serves Javi's community app at /comunidad/ (the root redirects there), the React seeker web (web-app/dist) at its
// own paths (/entrevista, /caminos, /charla/..., /perfil, /preguntar), the mentor pages and the JSON routes below. No framework: node:http only.
//   GET  /comunidad/            -> the community app with the Routes agent (community/, static; ?demo=1 adds the presenter panel)
//   GET  /comunidad/stage       -> Javi's React community demo, after the call (community/dist/index.html; ?solo, ?worker, ...)
//   GET  /api/config                                              -> { googleClientId, demo } ("" = demo mode)
//   POST /api/auth/google { credential }                          -> { token, account } (ID token checked with Google)
//   POST /api/auth/demo   { demoId? }                             -> { token, account } (demo mode)
//   POST /api/auth/test   { key, stage }                          -> { token, account, mentorId, requestId } (test mode, testmode.ts:
//                      404 without TEST_MODE_KEY, 403 for a wrong key; a fresh demo-test- seeker with sample data for that stage)
//   Every route but sign-in needs "authorization: Bearer <token>"; the seeker id comes from the token.
//   POST /api/seeker   {}                                         -> profile, earlier sessions and the journey (requests, community)
//   POST /api/turn     { sessionId, history, end? }               -> next line + revised profile (saved)
//   POST /api/caminos  { intake: Intake }                         -> destinations (itineraries)
//   POST /api/mentors  { intake, destination, bridge?, claude? }  -> mentors with grounded reasons
// The mentor email flow (the pool is the whole MENTOR side; caminos/README.md, "Mentor email flow (for the Routes tab)"):
//   POST /api/draft    { destination, bridge?, mentorId } -> { to, subject, intro, why, ask, seeker, by, cited, sig }: the intro
//                      email the agent writes (the seeker writes nothing); nothing is sent. seeker is the card the mentor sees
//                      { firstName, picture, line, studies, destination }. sig signs what the server wrote (every field but `to` and `by`).
//   POST /api/request  { mentorId, subject, intro, why, ask, seeker, cited, sig }
//                      -> { ok: true, message, ...journey } | { ok: false, reason: already_asked | seeker_cap | unavailable }
//                      records the request in the pool, emails the mentor (400 if the draft was changed) and saves the journey record
//                      on the seeker's file; the seeker sees the same on any mail outcome; a kit mentor or no DATABASE_URL is a dry run
//   POST /api/updates  {}                                         -> [{ requestId, mentorFirstName, slots, proposal, scheduledFor, meetingUrl }]
//                      only requests a mentor accepted (a decline or a pending request never shows); [] without DATABASE_URL
//   POST /api/schedule { requestId, when }                        -> { ok: true, scheduledFor, meetingUrl } | { ok: false, reason: ScheduleError code }
//                      the seeker approves one offered slot; each side gets its own email with the date and the link
//   GET  /mentor/..., /reunion/<token>                            -> mentor pages and the meeting page (pool/, need DATABASE_URL)
//   GET  /api/push/key                                            -> { key: string | null } the VAPID public key to subscribe with; null when push is off or for a demo account
//   POST /api/push/subscribe   { subscription }                   -> { ok: true } | { ok: false, reason: off | demo } the browser's PushSubscription (https endpoint of a push service, keys.p256dh, keys.auth); at most 5 devices per seeker
//   POST /api/push/unsubscribe { endpoint }                       -> { ok: true } forgets this seeker's own subscription (push.ts, pushEvents.ts)
//   POST /api/no-show  { requestId, joined: boolean }            -> { ok: true, ...journey } | { ok: false, reason: not_found | too_early | too_late }
//                      after the call time the seeker says whether the mentor joined (only their own scheduled, not cancelled call);
//                      joined = false records the no-show in the pool (the mentor is left out of the list for 30 days), joined = true
//                      records nothing there; the first answer stands
//   POST /api/notifications/read { ids } | { all: true }         -> { ok: true, notifications }: marks Routes notifications as read
//                      (the notifications themselves come in `notifications` of every journey answer, so of the 15 s poll)
//   POST /api/ask      { question, history?, intake?, routes? }  -> side guide answer about careers
//   POST /api/meetings                                           -> the seeker's accepted requests: offered slots, or the booked call (never declines)
//   POST /api/meetings/prep     { requestId }                    -> the brief for one call (Claude, or the template; stored once)
//   POST /api/meetings/feedback { requestId, rating, learned, secondTalk } -> the seeker's feedback after the call
//   POST /api/voice/start {}                                     -> signed URL for an ElevenLabs voice call (+ liveToken for the live words)
//   POST /api/voice/turns { sessionId, history, end? }           -> transcript saved + profile extracted
//   POST /api/tts      { text }                                  -> audio/mpeg: the interview voice reading one reply (tts.ts; 429 past its caps,
//                      the page falls back to the browser voice on any error)
// The journey after the request (journey.ts, the SEEKER side), all with the seeker's session:
//   POST /api/request/swapped { mentorId }                 -> DEPRECATED no-op (the agent never swaps after a decline): the journey
//   POST /api/meeting/met { mentorId }                     -> the chat took place: feedback can start
//   POST /api/meeting/feedback { mentorId, history, end? } -> next line of the feedback chat (saved)
//   POST /api/meeting/transcript { mentorId, transcript }  -> meeting transcript (text from Meet/Zoom)
//   POST /api/meeting/analyze { mentorId }                 -> conclusions: match, advice, next steps, post draft
//   POST /api/community/join { name, post? }               -> joins the community of what they want to become
//   POST /api/community/post { kind, text }                -> a tip or progress post
//   POST /api/community {}                                 -> the community feed
// DEPRECATED, legacy requests only (the old request shape the current Routes tab sends: no sig, saved on the seeker's file,
// nothing sent). Remove with that shape once the Routes tab uses the flow above:
//   POST /api/draft    { intake, ... }                     -> the same draft plus { top, question, bottom } for the old preview
//   POST /api/request  { intake, destination, bridge?, mentorId, reasons?, question } -> saves the request (nothing is sent)
//   GET  /mentor?t=<token>                                 -> the old mentor page (web/mentor.html)
//   POST /api/mentor/view { t }                            -> the intro and times to pick from
//   POST /api/mentor/answer { t, answer, slot? }           -> accept (with a time), decline, or stop requests
import { asksForArticle, curatedFallback, fieldReading, pickArticle, type ArticleHit } from "./articles";
import { reviewedTurn } from "./judge";
import { addCallMessage, addEntry, callKey, journalFor, messagesFor } from "./journal";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors } from "./index";
import {
  appMentors, displayName, feedbackOpen, forgetMentors, getMeeting, handleMeeting, handleMentor, meetingLinks, optOut, readFeedback,
  recordFeedback as recordMeetingFeedback, savePrep, seekerMeetings, setOnMeetingCancelled, sharedDb, warmMentors, withTimeout,
  get as poolGet, getSecret, readToken, setOnMentorConfirmed, setOnRequestAccepted,
} from "../../pool/src/index";
import { whenText } from "./mailText";
import { applyEdit, buildDraft, cleanIntroMessage, draftSigParts, validateIntroRequest, type Draft, type DraftDeps } from "./draft";
import { BadRequest, codeOf, loggable } from "./errors";
import { analyzeMeeting, askCommunity, askGuide, claudeFailure, draftIntroWhy, englishOf, selfIntro, matchCommunityQuestion, recommendMember, extractProfile, feedbackTurn, interviewTurn, writePrep, mentorCard, mentorRoomTurn, runRoutesSkill, judgeRoutes, editArticles } from "./claude";
import { buildPersonalizeInput, generateCircleForPerson, hasRealContext, listRecentLocalSessions, pickPrimaryRequest } from "./communityPersonalize";
import { generateRoadmapForPerson } from "./roadmap";
import { prepPayload, templatePrep } from "./prep";
import { inDemo, recording, replayStats } from "./replay";
import { callToken, checkDraft, contactOf, demoAccount, issueSession, mentorToken, readCallToken, readMentorToken, readSession, sameContact, signDraft, verifyGoogleToken } from "./auth";
import { approveSchedule, introDryRun, reportNoShow, requestIntro, seekerUpdatesView } from "./outreach";
import { onMeetingCancelled, reminderGate, runReminders } from "./reminders";
import { checkEndpoint, checkSubscription, publicKeyFor, subscribe } from "./push";
import { onCancelledPush, onMentorConfirmedPush, onRequestAccepted, runPushPass } from "./pushEvents";
import { groundedReasons, introText } from "./intro";
import {
  JourneyError, MAX_TRANSCRIPT, callHappened, checkJoinAnswer, joinAnswerOf, markNotificationsRead, notificationsView, saveNotificationsRead, recordJoinAnswer, demoAccept, demoSchedule, addPost, answerRequest, communityFeed, feedbackScriptTurn, joinCommunity, markMet, markSwapped, mentorSlots,
  pendingSwaps, recordAnalysis, recordFeedback, recordTranscript, seekerView, syncFromPool, templateAnalysis, autoMet, mentorRoomView, mentorScriptTurn, recordMentorCard, recordMentorTurns, shareWithMentor, templateMentorCard } from "./journey";
import { explainTerm } from "./glossary";
import { addCallLine, callTranscript, endCall, joinCall, MAX_LINE, MAX_SIGNAL, pollCall, sendCall, type CallSide } from "./call";
import { dynamicVariables, LIVE_MODEL, liveEdit, liveTextReady, liveToken, signedUrl, voiceReady } from "./voice";
import { MAX_TEXT, speak, TtsLimit, ttsReady } from "./tts";
import {
  MAX_ANSWERS, wrapUp, askForMissing, asidesText, missingFields, mergeProfile, rawStatus, settleAskedTwice, recordAside, recordRequest, recordTurn, scriptTurn, toSeeker, validId,
  type Intake, type IntroRequest, type SeekerFile, type Turn,
} from "./interview";
import { communityMembers, countReplays, deletePushSub, getSeeker, putSeeker, storeKind } from "./store";
import { years } from "./text";
import { jobFit } from "./workstyle";
import { checkTestKey, isStage, isTestSeeker, newTestSeekerId, reachesPool, sampleMatch, seedFile, testKey, testMeetings } from "./testmode";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// Javi's community prototype is plain static files in ../community; /comunidad/ serves them.
const communityDir = path.resolve(here, "../../community");
// Javi's React community demo, one self-contained file built by `npm run build` in community/.
const communityReact = path.resolve(communityDir, "dist/index.html");
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webmanifest": "application/manifest+json; charset=utf-8" };

// The seeker web (React, web-app/): `npm run web:build` writes web-app/dist. Files from there; any other
// path without a file gets index.html, so the app's own paths (/caminos, /charla/<id>…) survive a reload.
const appDir = path.resolve(here, "../web-app/dist");
const appIndex = path.join(appDir, "index.html");
const APP_MIME: Record<string, string> = { ...MIME, ".css": "text/css; charset=utf-8", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".map": "application/json" };
function serveApp(url: string, res: http.ServerResponse): boolean {
  if (!fs.existsSync(appIndex)) return false;
  let rel: string;
  try { rel = decodeURIComponent(url.split("?")[0]).replace(/^\/+/, ""); } catch { return false; }
  const file = path.resolve(appDir, rel);
  const type = APP_MIME[path.extname(file)];
  if (rel && file.startsWith(appDir + path.sep) && type && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    // Vite puts a content hash in every asset name, so assets can be cached for good; index.html never.
    res.writeHead(200, { "content-type": type, "cache-control": rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache" });
    res.end(fs.readFileSync(file));
    return true;
  }
  if (path.extname(rel)) return false; // a missing file (e.g. /favicon.ico) is a 404, not the app
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
  res.end(fs.readFileSync(appIndex));
  return true;
}

const PORT = Number(process.env.PORT ?? 5173);
const HOST = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT ? "0.0.0.0" : "127.0.0.1");
const kit = kitMentors();
// The mentor pool: the team's MySQL through pool/ when DATABASE_URL is set, the kit otherwise. The kit is also the
// fallback when the database is down or the pool is still empty (or POOL_DISABLED=1): the seeker flow never
// depends on the database. Opted-out people are left out and each mentor carries the pool's own caps
// (requestsThisMonth, capPerMonth): caps and opt-outs come from the pool export only. Cached, refreshed in the background.
const mentorPool = async () => (process.env.DATABASE_URL ? await appMentors(kit) : kit);
const findMentor = async (id: string) => (await mentorPool()).find((m) => m.id === id);
// What a seeker may see as a mentor's first name: a kit id has the survey's fictitious one; pool ids ask the pool.
const NEUTRAL_NAME = "Someone who made this move";
const kitIds = new Set(kit.map((m) => m.id));
const firstNameOf = async (id: string) => {
  if (kitIds.has(id)) return kitProfile(id).firstName;
  try {
    return (await displayName(id)) ?? NEUTRAL_NAME;
  } catch {
    return NEUTRAL_NAME; // the database went away between the list and the name: no first name, but the path still shows
  }
};
/** The role line of a kit mentor on the call screens ("<title> desde <year>"), for test mode. */
const testMentorRole = (id: string) => {
  const now = kit.find((m) => m.id === id)?.stages.at(-1);
  return now ? `${now.title}${now.from ? ` desde ${String(now.from).slice(0, 4)}` : ""}` : "";
};
const shownName = async (id: string) => { const n = await firstNameOf(id); return n === NEUTRAL_NAME ? "" : n; };
const sectors = [...new Set(kit.flatMap((m) => m.stages.map((s) => s.area)))].filter(Boolean).sort();
// DEPRECATED (legacy requests only): the demo shows the old mentor page's signed link in the seeker's chat so one person can
// play both sides. Only for demo accounts, or everyone with DEMO_MENTOR_LINK=1: otherwise a seeker could answer as the mentor.
const demoMentorLink = (seekerId: string) => seekerId.startsWith("demo-") || process.env.DEMO_MENTOR_LINK === "1";
const googleClientId = process.env.GOOGLE_CLIENT_ID ?? "";
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
// With Google sign-in configured, demo accounts would let anyone mint a session and spend credits.
const isDemo = (seekerId: string) => seekerId.startsWith("demo-");
const demoAllowed = () => !googleClientId || process.env.ALLOW_DEMO === "1";

/** What the seeker reads after sending a request: the same whatever happens next (caminos/README.md). */
const SENT_MESSAGE = "I'm contacting profiles. I'll let you know as soon as someone replies.";
/** The pool database for the call routes; without it (kit only) there are no calls: a 400, not a 500. */
const meetingsDb = () => {
  if (!process.env.DATABASE_URL || process.env.POOL_DISABLED === "1") throw new BadRequest("no calls without the database");
  return sharedDb();
};
class Unauthorized extends Error {}
class Forbidden extends Error {}
class NotFound extends Error {}

// Routes that act on the signed-in seeker's record: the seeker id comes from the session token.
// Journey routes check their own input (journey.ts throws JourneyError -> 400).
const JOURNEY_ROUTES = [
  "/api/request/swapped", "/api/meeting/met", "/api/meeting/share", "/api/meeting/feedback", "/api/meeting/transcript", "/api/meeting/analyze",
  "/api/community/join", "/api/community/post", "/api/community",
];
const MEETING_ROUTES = ["/api/meetings", "/api/meetings/prep", "/api/meetings/feedback"];
const MENTOR_TOKEN_COMMUNITY_ROUTES = new Set([
  "/api/community/sync",
  "/api/community/chat",
  "/api/community/skill",
  "/api/community/recommend",
  "/api/community/match",
]);
const SEEKER_ROUTES = [
  "/api/english", "/api/seeker", "/api/turn", "/api/voice/start", "/api/voice/turns", "/api/draft", "/api/request", "/api/updates", "/api/schedule", "/api/no-show", "/api/notifications/read", "/api/push/subscribe", "/api/push/unsubscribe", "/api/demo/accept", "/api/demo/mentor-room", ...JOURNEY_ROUTES,
  "/api/community/journal", "/api/community/chat", "/api/community/sync", "/api/community/recommend", "/api/community/bootstrap", "/api/community/stage", "/api/community/mentor-interview", "/api/community/use-session", "/api/community/skill",
  ...MEETING_ROUTES,
];
const turnsOk = (h: unknown, max: number) =>
  Array.isArray(h) && h.length <= max && h.every((t: any) => (t?.role === "agent" || t?.role === "seeker") && typeof t.text === "string" && t.text.length <= 2000);

/** The profile the page sends (/api/caminos, /api/mentors and the legacy request): types only. */
function checkIntake(b: any) {
  if (!b?.intake || typeof b.intake !== "object") throw new BadRequest("intake is required");
  const i = b.intake;
  const strings = ["currentRole", "sector", "education", "city", "likes", "dislikes", "motivation", "worries", "constraints", "destinationHint", "question"];
  if (strings.some((k) => i[k] !== undefined && typeof i[k] !== "string")) throw new BadRequest("intake fields must be text");
  if ((i.insights !== undefined && !Array.isArray(i.insights)) || (i.avoidSectors !== undefined && !Array.isArray(i.avoidSectors))) throw new BadRequest("intake lists must be lists");
}

const checkDestination = (b: any) => {
  if (typeof b.destination !== "string" || !b.destination || b.destination.length > 200) throw new BadRequest("destination is required");
  if (b.bridge !== undefined && b.bridge !== null && typeof b.bridge !== "string") throw new BadRequest("bridge must be text");
};
const checkMentorId = (b: any) => {
  // Whether the mentor exists is checked by the route, against the pool or the kit (async).
  if (typeof b.mentorId !== "string" || !b.mentorId || b.mentorId.length > 191) throw new BadRequest("mentorId is required");
};

/** The request shape: the new one carries the draft's signature; the legacy one (current Routes tab) does not. */
const isLegacyRequest = (b: any) => b?.sig === undefined;

function check(b: any, path: string) {
  if (path.startsWith("/api/auth/") || path.startsWith("/api/mentor/") || path.startsWith("/api/call/")) return; // those modules check their own input
  if (SEEKER_ROUTES.includes(path) && !validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  if (path === "/api/seeker" || path === "/api/voice/start" || path === "/api/updates") return;
  if (path === "/api/english") {
    if (!Array.isArray(b.texts) || b.texts.length > 200 || !b.texts.every((t: unknown) => typeof t === "string" && t.length <= 300)) throw new BadRequest("texts: up to 200 strings of up to 300 characters");
    return;
  }
  if (path === "/api/tts") {
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > MAX_TEXT) throw new BadRequest(`text (1-${MAX_TEXT} chars) is required`);
    return;
  }
  if (path === "/api/draft") {
    // The draft is built from the seeker's stored file: an `intake` sent by the legacy page is never read.
    checkDestination(b);
    checkMentorId(b);
    return;
  }
  // The pool calls of the React web (S1-S3): pool/src/meetings.ts.
  if (MEETING_ROUTES.includes(path)) {
    if (path !== "/api/meetings" && (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 191)) throw new BadRequest("requestId is required");
    return;
  }
  if (path === "/api/request") {
    if (!isLegacyRequest(b)) {
      validateIntroRequest(b);
      return;
    }
    // DEPRECATED legacy shape.
    checkIntake(b);
    checkDestination(b);
    checkMentorId(b);
    if (typeof b.question !== "string" || !b.question.trim() || b.question.length > 500) throw new BadRequest("question (1-500 chars) is required");
    return;
  }
  if (path === "/api/demo/accept" || path === "/api/demo/mentor-room") return checkMentorId(b);
  if (path === "/api/schedule") {
    if (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 191) throw new BadRequest("requestId is required");
    if (typeof b.when !== "string" || !b.when || b.when.length > 40) throw new BadRequest("when is required");
    return;
  }
  if (path === "/api/no-show") {
    if (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 191) throw new BadRequest("requestId is required");
    if (typeof b.joined !== "boolean") throw new BadRequest("joined must be true or false");
    return;
  }
  if (path === "/api/push/subscribe") {
    b.subscription = checkSubscription(b.subscription);
    return;
  }
  if (path === "/api/push/unsubscribe") {
    checkEndpoint(b.endpoint);
    return;
  }
  if (path === "/api/notifications/read") {
    const ids = b.ids;
    if (b.all !== true && !(Array.isArray(ids) && ids.length <= 100 && ids.every((i: unknown) => typeof i === "string" && i.length <= 250))) throw new BadRequest("ids (a list of notification ids) or all: true is required");
    return;
  }
  if (JOURNEY_ROUTES.includes(path)) {
    if (path.startsWith("/api/request/") || path.startsWith("/api/meeting/")) checkMentorId(b);
    if (path === "/api/meeting/feedback" && !turnsOk(b.history, 40)) throw new BadRequest("history must be a list of up to 40 {role, text} turns");
    if (path === "/api/meeting/transcript" && typeof b.transcript !== "string") throw new BadRequest("transcript must be text");
    if (path === "/api/community/join" && (typeof b.name !== "string" || (b.post !== undefined && typeof b.post !== "string"))) throw new BadRequest("name is required");
    if (path === "/api/community/post" && (typeof b.text !== "string" || typeof b.kind !== "string")) throw new BadRequest("kind and text are required");
    return;
  }
  if (path === "/api/community/recommend") {
    const { context, candidates } = b ?? {};
    const valid = (v: unknown) => typeof v === "string" && v.length <= 600;
    if (!context || typeof context.helping !== "boolean" || ![context.role, context.goal, context.question, context.community].every(valid) ||
        !Array.isArray(candidates) || !candidates.length || candidates.length > 12 ||
        !candidates.every((c: any) => Number.isInteger(c?.id) && c.id >= 0 && [c.role, c.topic, c.story].every(valid)))
      throw new BadRequest("invalid recommendation context");
    return;
  }
  if (path === "/api/community/match") {
    if (typeof b?.question !== "string" || !b.question.trim() || b.question.length > 240 ||
        !Array.isArray(b.titles) || !b.titles.length || b.titles.length > 20 ||
        b.titles.some((t: unknown) => typeof t !== "string" || t.length > 240)) throw new BadRequest("invalid community questions");
    return;
  }
  if (path === "/api/community/journal" || path === "/api/community/chat" || path === "/api/community/sync" || path === "/api/community/bootstrap" || path === "/api/community/stage" || path === "/api/community/use-session") return;
  if (path === "/api/community/mentor-interview") {
    if (b.history !== undefined && !turnsOk(b.history, 40)) throw new BadRequest("history must be a list of up to 40 {role, text} turns");
    return;
  }
  if (path === "/api/community/skill") {
    if (!["radar", "course", "profile", "community", "chat"].includes(b?.skill)) throw new BadRequest("invalid skill");
    if (typeof b?.prompt !== "string" || !b.prompt.trim() || b.prompt.length > 500) throw new BadRequest("prompt (1-500 chars) is required");
    if (b.context !== undefined && (typeof b.context !== "string" || b.context.length > 40000)) throw new BadRequest("invalid context");
    const h = b.history ?? [];
    if (!Array.isArray(h) || h.length > 20 || !h.every((t: any) => (t?.role === "user" || t?.role === "guide") && typeof t.text === "string" && t.text.length <= 3000))
      throw new BadRequest("history must be up to 20 {role, text} turns");
    return;
  }
  if (path === "/api/ask") {
    // The whole roster of a community (up to ~60 short public profiles) fits under 40,000 chars.
    if (b.community !== undefined && (typeof b.community !== "string" || b.community.length > 40000)) throw new BadRequest("invalid community context");
    if (typeof b?.question !== "string" || !b.question.trim() || b.question.length > 500) throw new BadRequest("question (1-500 chars) is required");
    const h = b.history ?? [];
    if (!Array.isArray(h) || h.length > 20 || !h.every((t: any) => (t?.role === "user" || t?.role === "guide") && typeof t.text === "string" && t.text.length <= 3000))
      throw new BadRequest("history must be up to 20 {role, text} turns");
    if (b.routes !== undefined && (!Array.isArray(b.routes) || JSON.stringify(b.routes).length > 20000)) throw new BadRequest("routes too large");
    if (b.seekerId !== undefined && (!validId(b.seekerId) || !validId(b.sessionId))) throw new BadRequest("seekerId and sessionId must be valid ids");
    return;
  }
  if (path === "/api/turn" || path === "/api/voice/turns") {
    if (!validId(b?.sessionId)) throw new BadRequest("sessionId is required");
    const max = path === "/api/turn" ? 120 : 300; // spoken turns are shorter and more frequent
    if (!turnsOk(b?.history, max)) throw new BadRequest(`history must be a list of up to ${max} {role, text} turns`);
    return;
  }
  // /api/caminos and /api/mentors
  checkIntake(b);
  if (path === "/api/mentors") checkDestination(b);
}

async function body(req: http.IncomingMessage): Promise<any> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new BadRequest("body too large");
  }
  const parsed = raw ? JSON.parse(raw) : {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new BadRequest("body must be a JSON object");
  return parsed;
}

/** A binary answer (the spoken reply of /api/tts): send() writes the bytes with their content type, never cached. */
class Binary {
  constructor(readonly bytes: Buffer, readonly type: string) {}
}

function send(res: http.ServerResponse, status: number, data: unknown, type = "application/json") {
  if (data instanceof Binary) {
    res.writeHead(status, { "content-type": data.type, "cache-control": "private, no-store" });
    return void res.end(data.bytes);
  }
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(data) : (data as string));
}

const draftDeps: DraftDeps = {
  getSeeker,
  mentors: mentorPool,
  // The greeting carries only a name the seeker may see (kit or a mentor who signed up); otherwise none.
  shownName,
  claude: hasKey ? draftIntroWhy : null,
  log: console.warn,
};

/** DEPRECATED: the old preview's three blocks (the current Routes tab renders top, question, bottom). */
function legacyDraftText(d: Draft, question: string) {
  return {
    top: [d.to ? `Hello ${d.to},` : "Hello,", d.intro, d.why].join("\n\n"),
    question: question.trim(),
    bottom: `${d.ask}\n\nKind regards,\nRoutes`,
  };
}

/**
 * The pool's state copied onto the seeker's pool requests (accepted with slots, scheduled with time and link). Without the
 * database, or when it fails, the file is returned as it is: the seeker then sees "waiting", never an error.
 */
async function synced(f: SeekerFile): Promise<SeekerFile> {
  if (!process.env.DATABASE_URL || !(f.requests ?? []).some((r) => r.via === "pool" && r.poolRequestId)) return f;
  try {
    return syncFromPool(f, await seekerUpdatesView(await sharedDb(), f.id));
  } catch (err) {
    console.warn(`[caminos] pool updates unavailable: ${codeOf(err)}`);
    return f;
  }
}

/**
 * Whose mentor room a link opens: the app's own mentor link (seeker.mentor.signature: demo and legacy requests) or the
 * pool's link for one request (the "r" token in the mentor's emails and pages). Unknown or forged links are a 400.
 */
async function mentorRoomTarget(t: unknown): Promise<{ f: SeekerFile; mentorId: string }> {
  let target = readMentorToken(t);
  if (!target && typeof t === "string" && t.length <= 300 && process.env.DATABASE_URL) {
    try {
      const db = await sharedDb();
      const tok = readToken(await getSecret(db), t);
      const row = tok?.kind === "r" ? await poolGet<{ seeker_id: string; mentor_id: string }>(db, "SELECT seeker_id, mentor_id FROM pool_request WHERE id = ?", tok.id) : undefined;
      if (row) target = { seekerId: row.seeker_id, mentorId: row.mentor_id };
    } catch (err) {
      console.warn(`[caminos] mentor room link check failed: ${codeOf(err)}`);
    }
  }
  if (!target) throw new BadRequest("this link is not valid");
  const f = await seekerWithPool(target.seekerId);
  if (!(f.requests ?? []).some((r) => r.mentorId === target!.mentorId)) throw new BadRequest("this link is not valid");
  return { f, mentorId: target.mentorId };
}

/** The seeker's file with the pool's state, for the routes that read the journey. A call whose time is over is saved as held. */
const seekerWithPool = async (seekerId: string) => {
  const f = await synced(await getSeeker(seekerId));
  const held = autoMet(f);
  if (held !== f) await putSeeker(held);
  return held;
};

/** The seeker presses "Send" on a signed draft: the pool records the request and the mentor gets the intro email. */
async function poolRequest({ seekerId, mentorId, subject, intro, why, ask, seeker, cited, sig, message, edit }: any) {
  if (!checkDraft(draftSigParts(seekerId, mentorId, { subject, intro, why, ask, seeker, cited }), sig)) throw new BadRequest("the draft changed, ask for it again");
  // The seeker's own wording (subject, main paragraph, ask) replaces the signed text only after the signature held (draft.ts applyEdit).
  ({ subject, why, ask } = applyEdit({ subject, why, ask }, edit));
  // The person's own introduction, when they wrote or edited one: it takes the place of our paragraph about them,
  // in their words and marked as theirs. Checked here (cleanIntroMessage): the signature only covers what we wrote.
  let own: string | undefined;
  if (message !== undefined) {
    const mine = cleanIntroMessage(message);
    if (!mine.ok) throw new BadRequest(mine.reason);
    own = mine.text; // the email shows it as their own quote (mailText introEmail)
    why = `${seeker?.firstName ? `${seeker.firstName} introduces themself` : "In their own words"}: “${mine.text}”`;
  }
  const f = await getSeeker(seekerId);
  if (missingFields(f.profile).length) throw new BadRequest("finish your conversation with Routes first");
  const to = await shownName(mentorId);
  // The journey record on the seeker's file (Miguel's meeting, feedback and community steps read it, keyed by mentorId).
  const record = (poolRequestId?: string): Omit<IntroRequest, "at"> => ({
    mentorId,
    firstName: to || "your mentor", // a pool mentor without a public first name
    destination: seeker.destination,
    question: f.profile.question || "",
    subject,
    email: introText({ to, intro, why, ask }),
    reasons: (cited as { text: string }[]).map((c) => c.text),
    via: "pool",
    ...(poolRequestId ? { poolRequestId } : {}),
  });
  // The seeker's own record refuses first (an answered request with this mentor): then nothing reaches the pool or the mentor.
  try {
    recordRequest(f, record());
  } catch (err) {
    if (err instanceof RangeError) return { ok: false, reason: "already_asked" };
    throw err;
  }
  let poolRequestId: string | undefined;
  // Nothing to record in the pool (no database, or a kit mentor): a dry run, so the demo never dead-ends on the fallback.
  // A demo account is a rehearsal: its request never reaches the pool or an inbox, so it uses up no real mentor (demo mode).
  if (reachesPool(seekerId) && !introDryRun({ mentorId, hasDatabase: !!process.env.DATABASE_URL, kitIds })) {
    const r = await requestIntro(await sharedDb(), { seekerId, mentorId, subject, intro, why, ask, seeker, cited, ...(own ? { own } : {}) });
    if (!r.ok) return r;
    poolRequestId = r.requestId;
  }
  // Re-read: an interview turn may have been saved meanwhile. The pool already holds the request, so the answer is ok either way.
  let saved = await getSeeker(seekerId);
  try {
    saved = recordRequest(saved, record(poolRequestId));
    await putSeeker(saved);
  } catch (err) {
    console.warn(`[caminos] journey record not saved: ${codeOf(err)}`);
  }
  return { ok: true, message: SENT_MESSAGE, ...journeyView(await synced(saved)) };
}

/** DEPRECATED legacy request (the current Routes tab): saved on the seeker's record only, never in the pool, nothing sent. */
async function legacyRequest(b: any) {
  let f = await getSeeker(b.seekerId);
  if (missingFields(f.profile).length) throw new BadRequest("finish your conversation with Routes first");
  const live = await findMentor(b.mentorId);
  if (!live) throw new BadRequest("this mentor is no longer available");
  const mine = f.requests?.some((r) => r.mentorId === b.mentorId);
  // Caps and opt-outs come from the pool export only (the list already leaves opted-out people out).
  if (!mine && (live.optedOut || (live.capPerMonth != null && (live.requestsThisMonth ?? 0) >= live.capPerMonth)))
    throw new BadRequest("this person can't take more requests right now; ask someone else");
  const d = await buildDraft({ seekerId: b.seekerId, destination: b.destination, bridge: b.bridge, mentorId: b.mentorId }, draftDeps);
  const text = legacyDraftText(d, b.question);
  try {
    const reasons = groundedReasons(live, b.reasons, []).map((r) => r.text);
    f = recordRequest(f, {
      mentorId: b.mentorId, firstName: d.to || "your mentor", destination: b.destination, bridge: b.bridge || undefined,
      question: text.question, subject: d.subject, email: [text.top, text.question, text.bottom].join("\n\n"), reasons,
    });
  } catch (err) {
    if (err instanceof RangeError) throw new BadRequest(err.message);
    throw err;
  }
  await putSeeker(f);
  return journeyView(await synced(f));
}

const CAMPUS_JOURNAL_LIMIT = 100;
const CAMPUS_CHAT_LIMIT = 200;
const campusDemoStore: { messages: import("./journal").CallMessage[]; journal: import("./journal").JournalEntry[] } = {
  messages: [],
  journal: [],
};

async function resolveCallFile(
  callId: unknown,
  seekerId?: string,
  mentorTok?: unknown,
): Promise<{ f: SeekerFile; r: IntroRequest; actor: "seeker" | "mentor" }> {
  if (typeof callId !== "string" || !callId) throw new BadRequest("callId is required");
  if (typeof mentorTok === "string" && mentorTok) {
    const { f, mentorId } = await mentorRoomTarget(mentorTok);
    const r = f.requests?.find((x) => x.mentorId === mentorId && callKey(f, x) === callId);
    if (!r) throw new Forbidden("not authorized for this call");
    return { f, r, actor: "mentor" };
  }
  if (seekerId) {
    const f = await getSeeker(seekerId);
    const r = f.requests?.find((x) => callKey(f, x) === callId);
    if (r) return { f, r, actor: "seeker" };
  }
  if (demoAllowed() && !process.env.DATABASE_URL) {
    for (const s of listRecentLocalSessions(12)) {
      const f = await getSeeker(s.id);
      const r = f.requests?.find((x) => callKey(f, x) === callId);
      if (r) return { f, r, actor: "seeker" };
    }
  }
  throw new BadRequest("Call not found");
}

/**
 * Where the person's introduction stands, for their community: it opens as soon as the introduction is sent, and what
 * it shows follows this. "pending": nobody has answered, so there is no mentor, no name and no chat (a waiting row
 * would read as a rejection). "accepted": the mentor said yes and offers times; their chat appears and the time is
 * picked there. "scheduled": the call is booked. "met": it happened. Never a decline (seekerView hides it).
 */
type IntroStage = {
  stage: "none" | "pending" | "accepted" | "scheduled" | "met";
  demo: boolean;
  mentorId?: string;
  firstName?: string;
  requestId?: string | null;
  slots?: { iso: string; text: string }[];
  scheduledText?: string;
  meetingUrl?: string | null;
  /** When the call is (ISO), and the link of its room inside the app (web/call.html). */
  scheduledFor?: string;
  callUrl?: string;
};
function introStage(f: SeekerFile): IntroStage {
  const rank = (st: string) => (st === "met" ? 4 : st === "scheduled" ? 3 : st === "accepted" ? 2 : st === "sent" ? 1 : 0);
  const v = [...seekerView(f)].sort((a, b) => rank(b.status) - rank(a.status) || b.at.localeCompare(a.at))[0];
  const demo = isDemo(f.id);
  if (!v || !rank(v.status)) return { stage: "none", demo };
  if (v.status === "sent") return { stage: "pending", demo, mentorId: v.mentorId }; // no name: nobody has answered yet
  const base = { demo, mentorId: v.mentorId, firstName: v.firstName, requestId: v.requestId };
  if (v.status === "accepted") return { ...base, stage: "accepted", slots: v.slots.map((iso) => ({ iso, text: whenText(iso) })) };
  if (v.status === "scheduled") return { ...base, stage: "scheduled", scheduledText: v.scheduledFor ? whenText(v.scheduledFor) : "", scheduledFor: v.scheduledFor ?? undefined, meetingUrl: v.meetingUrl, callUrl: `/call/${callToken(f.id, v.mentorId)}` };
  return { ...base, stage: "met" };
}

/**
 * The app's call room for a link from an email, or null: not ours to open (no database, bad or cancelled link).
 * "v": the meeting link both people get (it does not say who opens it). "r": the mentor's own request link.
 */
async function callOfMeeting(token: string, kind: "v" | "r"): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const db = await sharedDb();
    const tok = readToken(await getSecret(db), token);
    if (tok?.kind !== kind) return null;
    const row = await poolGet<{ seeker_id: string; mentor_id: string }>(
      db, "SELECT seeker_id, mentor_id FROM pool_request WHERE id = ? AND status = 'accepted' AND scheduled_for IS NOT NULL AND cancelled_at IS NULL", tok.id,
    );
    if (!row || !readCallToken(callToken(row.seeker_id, row.mentor_id))) return null; // ids a call link cannot carry: the pool's page
    const room = `/call/${callToken(row.seeker_id, row.mentor_id)}`;
    if (kind === "v") return `${room}?back=${encodeURIComponent(`/reunion/${token}`)}`;
    // The mentor's own link also opens their side of the community (mentorRoomTarget reads it): the call hands it on.
    return `${room}?me=mentor&space=${encodeURIComponent(token)}&back=${encodeURIComponent(`/mentor/r/${token}`)}`;
  } catch (err) {
    console.warn(`[caminos] meeting call link: ${codeOf(err)}`);
    return null;
  }
}

type CallRoomOf = { key: string; side: CallSide; sid: string; seekerId: string; mentorId: string; names: Record<CallSide, string>; when: string; requestId: string | null };
const callNames = new Map<string, { names: Record<CallSide, string>; when: string; requestId: string | null }>();
/** Who is calling and in which room, from the signed link in the body. `full` reads the names from the record (once per call). */
async function callRoom(b: any, full = false): Promise<CallRoomOf> {
  const target = readCallToken(b?.t);
  if (!target) throw new Unauthorized("this call link is not valid");
  if (b.side !== "seeker" && b.side !== "mentor") throw new BadRequest("side must be seeker or mentor");
  if (typeof b.sid !== "string" || !/^[A-Za-z0-9_-]{6,40}$/.test(b.sid)) throw new BadRequest("sid is required");
  const key = `${target.seekerId}.${target.mentorId}`;
  let known = callNames.get(key);
  if (!known || full) {
    const f = await seekerWithPool(target.seekerId);
    const v = seekerView(f).find((x) => x.mentorId === target.mentorId);
    if (!v || (v.status !== "scheduled" && v.status !== "met")) throw new Forbidden("this call is not booked");
    const first = (v.firstName || "").trim();
    const mentor = first ? first.charAt(0).toUpperCase() + first.slice(1) : "Mentor";
    known = { names: { mentor, seeker: resolveSeekerName(f, mentor) }, when: v.scheduledFor ? whenText(v.scheduledFor) : "", requestId: v.requestId ?? null };
    callNames.set(key, known);
  }
  return { key, side: b.side, sid: b.sid, ...target, ...known };
}

/** The person's name in a community. Without one (a demo account): "You" in their own community, "Your mentee" in their mentor's. */
function resolveSeekerName(f: SeekerFile, _mentorName: string, own = false): string {
  const raw = (f.contact?.firstName || f.displayName || "").trim();
  const generic = !raw || ["you", "member", "your mentee", "mentee"].includes(raw.toLowerCase());
  if (!generic) return raw;
  return own ? "You" : "Your mentee";
}

function replacePeerToken<T>(value: T, peerFirst: string): T {
  if (typeof value === "string") return value.replace(/\{\{PEER\}\}/g, peerFirst) as T;
  if (Array.isArray(value)) return value.map((item) => replacePeerToken(item, peerFirst)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = replacePeerToken(v, peerFirst);
    return out as T;
  }
  return value;
}

// Sign-ins started in the installed app and finished in the browser (POST /api/auth/google/redirect, GET /api/auth/handoff),
// keyed by the app's g_csrf_token (Google's random value): kept 10 minutes in memory, given out once.
const HANDOFF_ID = /^[A-Za-z0-9_.-]{12,128}$/;
const HANDOFF_MS = 10 * 60_000;
const handoffs = new Map<string, { token: string; account: unknown; at: number }>();

// How the two phones of a call find each other: public STUN, plus a TURN relay when TURN_URLS (comma-separated turn:/turns:
// URLs), TURN_USERNAME and TURN_CREDENTIAL are set, so a call also connects on mobile data and strict networks. The relay
// sees only encrypted media. Without them, the two phones must reach each other directly (the same Wi-Fi usually works).
function callIceServers(): { urls: string[]; username?: string; credential?: string }[] {
  const servers: { urls: string[]; username?: string; credential?: string }[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
  const urls = (process.env.TURN_URLS ?? "").split(",").map((u) => u.trim()).filter((u) => /^turns?:/.test(u));
  if (urls.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL)
    servers.push({ urls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  return servers;
}

const routes: Record<string, (b: any) => Promise<unknown>> = {
  // Sign-in: Google (the ID token is checked with Google) or demo. Both return a session token.
  "/api/auth/google": async ({ credential }) => {
    let account;
    try { account = await verifyGoogleToken(credential, googleClientId); }
    catch (err) { throw new Unauthorized((err as Error).message); }
    const { givenName, picture, ...shown } = account;
    // The address, first name and Google picture are kept in the seeker's file, to email them the call's date and to show the mentor
    // who is asking (best effort: sign-in never waits on it). A changed or missing picture replaces the old one.
    const contact = contactOf(account);
    if (contact) {
      try {
        const f = await getSeeker(account.seekerId);
        if (!sameContact(f.contact, contact)) await putSeeker({ ...f, contact });
      } catch (err) {
        console.warn(`[caminos] could not store the seeker's contact: ${codeOf(err)}`);
      }
    }
    return { token: issueSession(account.seekerId), account: shown };
  },
  "/api/auth/demo": async ({ demoId }) => {
    if (!demoAllowed()) throw new Unauthorized("demo sign-in is off");
    const account = demoAccount(demoId);
    return { token: issueSession(account.seekerId), account }; // a demo account stores no contact
  },
  // Test mode (testmode.ts): the key from ?test=<key>, then a NORMAL signed session for a fresh test seeker with sample data.
  "/api/auth/test": async ({ key, stage }) => {
    const ok = checkTestKey(key, testKey());
    if (ok === "off") throw new NotFound("not found");
    if (ok === "bad") throw new Forbidden("wrong test key");
    if (!isStage(stage)) throw new BadRequest("unknown stage");
    const seekerId = newTestSeekerId();
    const { mentor, destination } = sampleMatch(kit); // always a kit mentor (synthetic): never a real person
    await putSeeker(seedFile(seekerId, stage, mentor, await firstNameOf(mentor.id), new Date(), destination));
    const account = { seekerId, name: "Test seeker", email: "", demo: true, test: true };
    return { token: issueSession(seekerId), account, mentorId: mentor.id, requestId: `demo_${mentor.id}` };
  },

  // Earlier sessions and the profile they built, so the page can greet a returning seeker; the journey with the pool's state.
  "/api/seeker": async ({ seekerId }: { seekerId: string }) => {
    const f = await seekerWithPool(seekerId);
    return { voice: voiceReady(), tts: ttsReady(), profile: f.profile, complete: missingFields(f.profile).length === 0, ...journeyView(f), sessions: f.sessions.map((s) => ({ id: s.id, startedAt: s.startedAt, turns: s.turns.length, done: s.done })) };
  },

  // One interview turn. The session is saved after every turn, so nothing is lost if the tab closes.
  "/api/turn": async ({ seekerId, sessionId, history, end }: { seekerId: string; sessionId: string; history: Turn[]; end?: boolean }) => {
    const f = await getSeeker(seekerId);
    const earlier = f.sessions.filter((s) => s.id !== sessionId && s.turns.length > 1);
    // The profile before this session: kept on the first turn of the session, so a re-run of the
    // same session revises from the same starting point.
    const prior = f.sessions.find((s) => s.id === sessionId)?.priorProfile ?? f.profile;
    let r: { reply: string; done: boolean; intake: Intake } | null = null;
    let mode = "script";
    // The demo interview stops at MAX_ANSWERS answers: the agent says goodbye and the routes open.
    const closing = !!end || history.filter((t) => t.role === "seeker").length >= MAX_ANSWERS;
    if (hasKey) {
      try {
        // What the agent still has to find out (the model sees it so it does not finish early).
        const soFar = f.sessions.some((s) => s.id === sessionId) ? f.profile : prior; // saved after the previous turn
        r = await interviewTurn(history, sectors, { profile: prior, sessions: earlier.length, lastSeen: earlier.at(-1)?.updatedAt.slice(0, 10), asides: asidesText(f), missing: missingFields(soFar) }, closing);
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] interview via Claude failed, using the script: ${codeOf(err)} — ${(err as Error)?.message ?? ""}`);
      }
    }
    r ??= scriptTurn(history, sectors, prior, closing);
    if (closing) r = { ...r, done: true };
    const turns: Turn[] = [...history, { role: "agent", text: r.reply }];
    // Merge over the profile from before this session, so a field the model leaves empty keeps its value.
    let profile = settleAskedTwice(mergeProfile(prior, r.intake), history);
    // When a demo presenter explicitly finishes the demo script (end=true), let any still-empty
    // required field through so routes & mentors open immediately instead of stalling on stage.
    if (end && isDemo(seekerId)) {
      for (const k of missingFields(profile)) (profile as any)[k] = "(no answer)";
    }
    // Nothing else opens until the agent has the whole profile: a goodbye before that becomes the next question.
    const missing = missingFields(profile);
    if (r.done && missing.length && !end) {
      r = { ...r, done: false, reply: "Before I look for people for you, one more thing. " + askForMissing(profile) };
      turns[turns.length - 1] = { role: "agent", text: r.reply };
    } else if (!r.done && !missing.length && missingFields(prior).length && history.some((t) => t.role === "seeker")) {
      // The profile became complete in this conversation: the agent wraps up instead of asking more (short demo interview).
      r = { ...r, done: true, reply: wrapUp(r.reply) };
      turns[turns.length - 1] = { role: "agent", text: r.reply };
    }
    await putSeeker(recordTurn(f, sessionId, turns, profile, r.done, prior));
    r = { ...r, intake: profile };
    return { ...r, mode, session: earlier.length + 1, complete: missing.length === 0 };
  },

  // Natural voice (ElevenLabs Agents + Claude). Without ELEVENLABS_* keys the page keeps the
  // browser-voice interview above.
  "/api/voice/start": async ({ seekerId }: { seekerId: string }) => {
    if (!voiceReady()) return { ready: false };
    // liveToken, liveModel, liveEdit: for the person's words while they talk (voice.ts); a null token when off, and the call starts the same.
    const [url, live] = await Promise.all([signedUrl(), liveToken()]);
    return { ready: true, signedUrl: url, liveToken: live, liveModel: LIVE_MODEL, liveEdit: liveEdit(), dynamicVariables: dynamicVariables(await getSeeker(seekerId)) };
  },

  // One spoken reply after the interview, in the interview agent's voice. Needs a session (like every route) but no seekerId.
  "/api/tts": async ({ text }: { text: string }) => {
    if (!ttsReady()) throw new NotFound();
    return new Binary(await speak(text), "audio/mpeg");
  },

  // The voice conversation runs in ElevenLabs; the page sends us the transcript after each agent
  // turn and we extract the profile apart, so the talking never waits for it.
  "/api/voice/turns": async ({ seekerId, sessionId, history, end }: { seekerId: string; sessionId: string; history: Turn[]; end?: boolean }) => {
    const f = await getSeeker(seekerId);
    const prior = f.sessions.find((s) => s.id === sessionId)?.priorProfile ?? f.profile;
    let profile = prior;
    let mode = "no profile (Claude key missing)";
    if (hasKey && history.some((t) => t.role === "seeker")) {
      try {
        profile = settleAskedTwice(mergeProfile(prior, await extractProfile(history, sectors, prior, asidesText(f))), history, !!end);
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] profile extraction failed: ${codeOf(err)}`);
        mode = "error extracting the profile";
      }
    }
    await putSeeker(recordTurn(f, sessionId, history, profile, !!end, prior));
    return { intake: profile, mode, complete: missingFields(profile).length === 0 };
  },

  // Side guide: questions about careers ("what is a BDR?"). Claude with the seeker's profile and
  // the routes on screen as context; without Claude, a small glossary.
  // Same agent as the interview: with a seekerId it reads the interview so far and earlier
  // side-panel questions from the seeker's file, and saves this exchange there for the interview.
  "/api/ask": async ({ question, history = [], intake, routes = [], seekerId, sessionId, community }) => {
    // Javi's React community asks with its own (fictional, public) community as context; nothing is saved.
    if (community !== undefined) {
      if (!hasKey) return { mode: "offline" };
      try { return { mode: "claude", ...(await askCommunity(question.trim(), history, community)) }; }
      catch (err) { console.warn(`[caminos] community guide failed: ${claudeFailure(err)}`); return { mode: "offline" }; }
    }
    const f = seekerId ? await getSeeker(seekerId) : null;
    const p: Partial<Intake> = f && f.sessions.length ? f.profile : (intake ?? {});
    const talk = f?.sessions.find((x) => x.id === sessionId)?.turns ?? f?.sessions.at(-1)?.turns ?? [];
    if (f) history = (f.asides ?? []).slice(-10).flatMap((x) => [{ role: "user", text: x.q }, { role: "guide", text: x.a }]);
    const context = [
      `Profile: ${JSON.stringify({ today: p.currentRole, likes: p.likes, dislikes: p.dislikes, wantsToChange: p.motivation, holdsThemBack: p.worries, ideas: p.insights })}`,
      talk.length ? `Your interview (latest turns):\n${talk.slice(-16).map((t) => `${t.role === "agent" ? "You" : "Person"}: ${t.text}`).join("\n")}` : "You have not done the interview yet.",
      ...routes.slice(0, 8).map((r: any) => `Destination ${String(r.destination)}: ${(r.paths ?? []).slice(0, 6).map((x: any) => (x.steps ?? []).map(String).join(" → ")).join(" | ")}`),
    ].join("\n");
    if (hasKey) {
      try {
        const answer = await askGuide(question.trim(), history, context);
        // Re-read: an interview turn may have been saved while Claude was answering.
        if (f) await putSeeker(recordAside(await getSeeker(f.id), sessionId, question.trim(), answer));
        return { answer, mode: "claude" };
      } catch (err) {
        console.warn(`[caminos] guide via Claude failed, using the glossary: ${codeOf(err)}`);
      }
    }
    const known = explainTerm(question);
    if (f && known) await putSeeker(recordAside(f, sessionId, question.trim(), known));
    return {
      answer: known ?? "Right now I can only explain the jobs and acronyms that appear in the routes (BDR, SDR, Account executive, Product owner, KYC...). Try tapping one.",
      mode: "glossary",
    };
  },

  // English for the Spanish the profiles carry (titles, kinds of company, reasons), for the screen only. {} without
  // Claude or on any failure: the page then shows the text as it is.
  "/api/english": async ({ texts }: { texts: string[] }) => {
    if (!hasKey) return { map: {} };
    try { return { map: await englishOf(texts) }; }
    catch (err) { console.warn(`[caminos] english failed: ${codeOf(err)}`); return { map: {} }; }
  },

  "/api/caminos": async ({ intake }: { intake: Intake }) => {
    const seeker = toSeeker(intake);
    const pool = await mentorPool();
    const its = discover(seeker, pool).slice(0, 6);
    const names = new Map(await Promise.all([...new Set(its.flatMap((it) => it.stories.map((st) => st.mentorId)))].map(async (id) => [id, await firstNameOf(id)] as const)));
    return its.map((it) => ({
      destination: it.destination,
      count: it.count,
      base: it.base,
      bridge: it.bridge,
      directJumps: it.directJumps,
      medianYearsToMove: it.medianYearsToMove,
      recentCount: it.recentCount,
      currentTitles: it.currentTitles.slice(0, 4),
      companyKinds: it.companyKinds,
      fit: it.fit,
      // One line per person: same start as the seeker, their own steps and where they are today.
      paths: it.stories
        .map((st) => {
          // Every job from the shared starting point to today, in order (repeats collapsed).
          const stages = pool.find((m) => m.id === st.mentorId)!.stages;
          const steps = stages.slice(st.originIndex, stages.indexOf(st.current) + 1).map((x) => x.title);
          return {
            firstName: names.get(st.mentorId), // invented name from the synthetic kit, or the pool's displayName
            // How their start matches the seeker's: shown as a badge next to the first step.
            start: { role: "same job as you", family: `also ${st.originFamily}`, area: "same sector, different job", education: "same studies" }[st.originMatch],
            steps: steps.filter((t, i) => i === 0 || t !== steps[i - 1]),
            yearsToMove: years(st.monthsToMove),
            yearsSinceArrival: years(st.monthsSinceArrival),
            companyKind: st.current.companyKind,
            fit: jobFit(seeker.workStyle, st.current.title, st.current.companyKind, st.destination).score,
          };
        })
        .sort((a, b) => b.fit - a.fit || a.yearsSinceArrival - b.yearsSinceArrival)
        .slice(0, 6),
    }));
  },

  // Opted-out and full mentors are already left out by the pool export (its own caps): the matcher skips them.
  "/api/mentors": async ({ intake, destination, bridge, claude }) => {
    const ms = await matchMentors(toSeeker(intake), await mentorPool(), { destination, bridge, useClaude: !!claude && hasKey, limit: 5 });
    return Promise.all(ms.map(async (m) => ({
      id: m.mentorId,
      firstName: await firstNameOf(m.mentorId), // invented name from the synthetic kit, or the pool's displayName
      path: [m.story.origin, ...m.story.bridges, m.story.current].map((s) => s.title),
      now: m.story.current.companyKind,
      yearsSinceArrival: years(m.story.monthsSinceArrival),
      reasons: m.reasons,
      rankedBy: m.rankedBy,
    })));
  },

  // Intro email to one mentor, as a draft in the chat. The seeker writes nothing: the agent writes it from the seeker's
  // stored interview and the chosen path (never from what the page sends), see draft.ts. Nothing is sent here; sig lets
  // /api/request check that the page returns exactly this draft.
  "/api/draft": async ({ seekerId, destination, bridge, mentorId, intake }) => {
    const d = await buildDraft({ seekerId, destination, bridge, mentorId }, draftDeps);
    // A first version of the person's own introduction, for them to edit ("" without Claude: the page writes a plain one).
    const self = hasKey ? await selfIntro((await getSeeker(seekerId)).profile, d.seeker?.destination || destination, { why: d.why, common: (d.cited ?? []).map((c) => c.text) }).catch((err) => (console.warn(`[caminos] self intro failed: ${codeOf(err)} ${(err as Error)?.message?.slice(0, 80) ?? ""}`), "")) : "";
    const out = { ...d, self, sig: signDraft(draftSigParts(seekerId, mentorId, d)) };
    if (intake === undefined) return out;
    // DEPRECATED: the current Routes tab (it sends `intake`) previews top, question and bottom, with the question it edited.
    const question = typeof intake?.question === "string" ? intake.question.slice(0, 500) : (await getSeeker(seekerId)).profile.question;
    return { ...out, ...legacyDraftText(d, question) };
  },

  // The seeker pressed "Send". The new shape (signed draft) goes to the pool and emails the mentor; the legacy shape is only saved.
  "/api/request": async (b) => (isLegacyRequest(b) ? legacyRequest(b) : poolRequest(b)),

  // What the seeker may hear: the mentors who accepted, with the slots they offered. Nothing about the rest.
  "/api/updates": async ({ seekerId }) => (process.env.DATABASE_URL ? seekerUpdatesView(await sharedDb(), seekerId) : []),

  // The seeker approves one of the offered slots: each side gets its own email with the date and the link to the meeting page.
  "/api/schedule": async ({ seekerId, requestId, when }) => {
    if (isDemo(seekerId) && requestId.startsWith("demo_")) {
      const out = demoSchedule(await getSeeker(seekerId), requestId, when);
      if (!out.ok) return out;
      await putSeeker(out.f);
      return { ok: true, scheduledFor: out.scheduledFor, meetingUrl: null };
    }
    if (!process.env.DATABASE_URL || !reachesPool(seekerId)) return { ok: false, reason: "unavailable" }; // a demo or test seeker never books in the pool
    const seekerContact = (await getSeeker(seekerId)).contact;
    return approveSchedule(await sharedDb(), { seekerId, requestId, when, seekerContact });
  },

  // Once the call slot is over the seeker says whether the mentor joined (the notification "Did <Name> join your chat?"). A "no" is a
  // no-show in the pool: that mentor is left out of the list for 30 days, so nobody is introduced to them again next week.
  // A "yes" within 24 hours of a "no" takes it back (the pool clears the no-show). Otherwise the first answer stands.
  // The answer says what happened: { ok, recorded, withdrawn?, reason?: 'call_happened' } plus the new journey, so the page
  // never says "noted" about something nobody recorded.
  "/api/no-show": async ({ seekerId, requestId, joined }) => {
    const f = await seekerWithPool(seekerId);
    const check = checkJoinAnswer(f, requestId, new Date(), joined);
    if (!check.ok) return check;
    let outcome: { recorded: boolean; withdrawn?: boolean; reason?: "call_happened" } = { recorded: false };
    if (check.answered) {
      // Nothing to record: either an earlier answer stands, or this seeker's own record shows the call happened.
      const req = (f.requests ?? []).find((x) => x.poolRequestId === requestId);
      if (!joined && !joinAnswerOf(f, requestId) && req && callHappened(req)) outcome = { recorded: false, reason: "call_happened" };
    } else {
      const takingBack = joined && joinAnswerOf(f, requestId)?.joined === false;
      let save = true;
      // A demo or test seeker has no row in the pool: the answer is only kept on their file.
      if (process.env.DATABASE_URL && reachesPool(seekerId) && !requestId.startsWith("demo_")) {
        const r = await reportNoShow(await sharedDb(), { seekerId, requestId, joined });
        if (!r.ok) return r;
        outcome = { recorded: r.recorded, ...(r.withdrawn ? { withdrawn: true } : {}), ...(r.reason ? { reason: r.reason } : {}) };
        if (r.recorded || r.withdrawn) forgetMentors(); // the cached list must drop (or take back) this mentor now, not in a minute
        if (takingBack && !r.withdrawn) save = false; // the pool did not clear the no-show (its window is over): the "no" stands
        if (r.reason === "call_happened") save = false; // the pool holds feedback for it: the call happened, but nobody said yes for the seeker (the page closes the question for this session)
      } else if (takingBack) outcome = { recorded: false, withdrawn: true }; // no pool row: nothing to clear there
      else if (!joined) outcome = { recorded: true }; // no pool row: the "no" is kept on their file
      if (save) await putSeeker(recordJoinAnswer(await getSeeker(seekerId), requestId, joined)); // re-read: the poll may have saved meanwhile
    }
    return { ok: true, ...outcome, ...journeyView(await synced(await getSeeker(seekerId))) };
  },

  // Web Push (push.ts): the seeker's phone or desktop gets the in-app notifications even when the app is closed.
  "/api/push/subscribe": async ({ seekerId, subscription }) => subscribe(seekerId, subscription),
  "/api/push/unsubscribe": async ({ seekerId, endpoint }) => {
    if (process.env.DATABASE_URL) await deletePushSub(endpoint, seekerId);
    return { ok: true };
  },

  "/api/notifications/read": async ({ seekerId, ids, all }) => {
    const seen = await seekerWithPool(seekerId);
    const f = markNotificationsRead(seen, all === true ? { all: true } : { ids });
    // Only when something changed, and merged onto a fresh read of the file: the pool round trip above is slow, and a save of
    // that older copy would undo whatever the poll or another request saved meanwhile.
    const added = (f.notificationsRead ?? []).filter((id) => !(seen.notificationsRead ?? []).includes(id));
    const saved = added.length ? await saveNotificationsRead(seekerId, added, { getSeeker, putSeeker }) : await getSeeker(seekerId);
    // The pool-synced statuses of `seen` with the read marks as stored now (including any the poll saved meanwhile).
    return { ok: true, notifications: notificationsView({ ...seen, notificationsRead: saved.notificationsRead }) };
  },

  // Demo mode: the mentor's yes, simulated (demo accounts only; their requests never reach a real mentor).
  "/api/demo/accept": async ({ seekerId, mentorId }) => {
    if (!isDemo(seekerId)) throw new BadRequest("only demo accounts can simulate a mentor's answer");
    const f = demoAccept(await getSeeker(seekerId), mentorId);
    await putSeeker(f);
    return journeyView(f);
  },

  // ---- the journey after the request (the seeker side) ----
  // DEPRECATED no-op: the agent never swaps in another mentor after a decline. Kept so the current Routes tab does not error.
  "/api/request/swapped": async ({ seekerId, mentorId }) => journeyView(markSwapped(await seekerWithPool(seekerId), mentorId)),
  "/api/meeting/met": async ({ seekerId, mentorId }) => {
    const f = markMet(await seekerWithPool(seekerId), mentorId);
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/meeting/feedback": async ({ seekerId, mentorId, history, end }: { seekerId: string; mentorId: string; history: Turn[]; end?: boolean }) => {
    const f = await getSeeker(seekerId);
    const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
    if (!r || rawStatus(r) !== "met") throw new BadRequest("tell me first that the chat took place");
    let out: { reply: string; done: boolean } | null = null;
    let mode = "script";
    if (hasKey) {
      const mentor = await findMentor(mentorId);
      // No name goes to Claude: the mentor is "the mentor", described by their path only.
      const context = [
        `The mentor${mentor ? `: path ${mentor.stages.map((x) => x.title).join(" → ")}` : ""}.`,
        r.reasons?.length ? `Why you matched them: ${r.reasons.join(" | ")}.` : "",
        r.question ? `The question the person wanted to ask them: «${r.question}».` : "",
        `Transcript added: ${r.meeting?.transcript ? "yes" : "no"}.`,
      ].filter(Boolean).join(" ");
      try { out = await feedbackTurn(history, context, !!end); mode = "claude"; }
      catch (err) { console.warn(`[caminos] feedback via Claude failed, using fixed questions: ${codeOf(err)}`); }
    }
    out ??= feedbackScriptTurn(history, r.firstName, !!end);
    await putSeeker(recordFeedback(f, mentorId, [...history, { role: "agent", text: out.reply }], out.done));
    return { ...out, mode };
  },
  // The seeker shows (or hides) how it went to the mentor: next steps and advice, never their own notes.
  "/api/meeting/share": async ({ seekerId, mentorId, share }) => {
    const f = shareWithMentor(await getSeeker(seekerId), mentorId, share !== false);
    await putSeeker(f);
    return journeyView(f);
  },
  // Demo mode: the presenter opens the demo mentor's room (demo accounts only).
  "/api/demo/mentor-room": async ({ seekerId, mentorId }) => {
    if (!isDemo(seekerId)) throw new BadRequest("only demo accounts can open the mentor's room");
    mentorRoomView(await getSeeker(seekerId), mentorId); // throws unless the chat is booked
    const tok = encodeURIComponent(mentorToken(seekerId, mentorId));
    return { url: `/mentor-room/${tok}`, communityUrl: `/community/?mentor=${tok}` };
  },

  // ---- Mentor room (/mentor-room/<token>): the token is the key, no session ----
  "/api/mentor/room": async ({ t }) => {
    const { f, mentorId } = await mentorRoomTarget(t);
    return mentorRoomView(f, mentorId);
  },
  "/api/mentor/room/turn": async ({ t, kind, history, end }) => {
    if (kind !== "interview" && kind !== "feedback") throw new BadRequest("kind is interview or feedback");
    if (!turnsOk(history, 40)) throw new BadRequest("history must be a list of up to 40 {role, text} turns");
    const { f, mentorId } = await mentorRoomTarget(t);
    // A demo seeker's mentor room replays recorded Claude answers too (src/replay.ts).
    return inDemo(isDemo(f.id), async () => {
    const view = mentorRoomView(f, mentorId);
    if (kind === "feedback" && view.status !== "met") throw new BadRequest("the feedback opens after the call");
    let out: { reply: string; done: boolean } | null = null;
    let mode = "script";
    if (hasKey) {
      const mentor = await findMentor(mentorId);
      const context = [
        mentor ? `Their path in our data: ${mentor.stages.map((x) => x.title).join(" → ")}.` : "",
        `The person they ${kind === "interview" ? "will talk" : "talked"} with starts as ${view.seeker.startsAs || "someone in another field"} and wants to reach ${view.seeker.goal || "a new job"}.`,
        view.seeker.question ? `Their question for the mentor: «${view.seeker.question}».` : "",
      ].filter(Boolean).join(" ");
      try { out = await mentorRoomTurn(kind, history, context, !!end); mode = "claude"; }
      catch (err) { console.warn(`[caminos] mentor room via Claude failed, using fixed questions: ${codeOf(err)}`); }
    }
    out ??= mentorScriptTurn(kind, history, !!end);
    let g = recordMentorTurns(f, mentorId, kind, [...history, { role: "agent", text: out.reply }], out.done);
    if (out.done) {
      // The card is rewritten after each finished conversation, so it gathers both.
      const side = g.requests!.find((x) => x.mentorId === mentorId)!.mentorSide!;
      const path = (await findMentor(mentorId))?.stages.map((x) => x.title) ?? [];
      let card = templateMentorCard(side, path);
      if (hasKey) {
        try { card = await mentorCard({ path, interview: side.interview, feedback: side.feedback }); }
        catch (err) { console.warn(`[caminos] mentor card via Claude failed, using their words: ${codeOf(err)}`); }
      }
      g = recordMentorCard(g, mentorId, card);
    }
    // Claude took a few seconds: re-read the seeker and write back only the mentor's side, so nothing the seeker saved meanwhile is lost.
    const mentorSide = g.requests!.find((x) => x.mentorId === mentorId)!.mentorSide;
    const fresh = await getSeeker(f.id);
    const saved: SeekerFile = { ...fresh, requests: (fresh.requests ?? []).map((x) => (x.mentorId === mentorId ? { ...x, mentorSide } : x)) };
    await putSeeker(saved);
    return { ...out, mode, room: mentorRoomView(saved, mentorId) };
    });
  },

  // Personalized Mentor Community via signed mentor token (/community/?mentor=<token>).
  // Returns the mentor's personalized post-call invitation + peer network + seeker's shared journal right away.
  "/api/mentor/community-bootstrap": async ({ t, refresh }) => {
    const { f, mentorId } = await mentorRoomTarget(t);
    return inDemo(isDemo(f.id), async () => {
      const view = mentorRoomView(f, mentorId);
      const r = (f.requests ?? []).find((x) => x.mentorId === mentorId)!;
      const mentorName = r.firstName || (await firstNameOf(mentorId)) || "Mentor";
      const mentor = await findMentor(mentorId);
      const input = buildPersonalizeInput({
        role: "mentor",
        profile: f.profile,
        sessions: f.sessions,
        request: r,
        mentor,
        mentorSide: r.mentorSide,
      });
      const seekerName = resolveSeekerName(f, mentorName);
      const { circle, source } = await generateCircleForPerson({
        input,
        seekerName,
        mentorName,
        hasKey,
        refresh: !!refresh,
      });
      return {
        status: "ready",
        role: "mentor",
        circle: { ...circle, journal: journalFor(f, r), directChat: messagesFor(f, r) },
        source,
        mentorToken: String(t),
        mentorSummary: {
          name: mentorName,
          path: r.mentorSide?.card?.path || mentor?.stages.map((s) => s.title).join(" → ") || "",
          hasCard: !!r.mentorSide?.card,
          interviewDone: !!view.interviewDone,
        },
      };
    });
  },

  "/api/meeting/transcript": async ({ seekerId, mentorId, transcript }) => {
    const f = recordTranscript(await getSeeker(seekerId), mentorId, transcript);
    await putSeeker(f);
    return journeyView(await synced(f));
  },
  "/api/meeting/analyze": async ({ seekerId, mentorId }) => {
    const f = await getSeeker(seekerId);
    const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
    if (!r?.meeting || rawStatus(r) !== "met") throw new BadRequest("tell me first that the chat took place");
    const mentorPath = (await findMentor(mentorId))?.stages.map((x) => x.title) ?? [r.destination];
    const goal = f.profile.destinationHint || "";
    let analysis = templateAnalysis(r, goal, mentorPath);
    if (hasKey && r.meeting.feedback.some((t) => t.role === "seeker")) {
      try {
        const out = await analyzeMeeting({
          seeker: { startsAs: f.profile.currentRole, goal: goal || r.destination },
          mentor: { firstName: "the mentor", path: mentorPath }, // no name goes to Claude
          reasons: r.reasons ?? [],
          feedback: r.meeting.feedback,
          transcript: r.meeting.transcript,
        });
        analysis = { ...out, by: "claude" };
      } catch (err) { console.warn(`[caminos] meeting analysis via Claude failed, using the plain summary: ${codeOf(err)}`); }
    }
    const saved = recordAnalysis(f, mentorId, analysis);
    await putSeeker(saved);
    return { analysis, ...journeyView(await synced(saved)) };
  },
  "/api/community/join": async ({ seekerId, name, post, displayName }) => {
    let f = joinCommunity(await getSeeker(seekerId), name, typeof displayName === "string" ? displayName : "");
    if (typeof post === "string" && post.trim()) f = addPost(f, "progress", post); // the first post tells how the first chat went
    await putSeeker(f);
    return journeyView(await synced(f));
  },
  "/api/community/post": async ({ seekerId, kind, text }) => {
    const f = addPost(await getSeeker(seekerId), kind, text);
    await putSeeker(f);
    return journeyView(await synced(f));
  },
  // Javi's React community: which member to talk to next. Uses the seeker's interview profile when there is one.
  "/api/community/recommend": async ({ seekerId, context, candidates }) => {
    if (!hasKey) return { id: null };
    const { role, goal, question, community, helping } = context;
    let profile: Partial<Intake> = {};
    if (!helping) {
      try {
        const { currentRole, destinationHint, question: q, likes, motivation, constraints } = (await getSeeker(seekerId)).profile;
        profile = { currentRole, destinationHint, question: q, likes, motivation, constraints };
      } catch { /* the demo's own role and goal are enough */ }
    }
    // A real intake takes precedence over the demo's default task; a newer community question narrows the options again.
    const hasIntake = !!(profile.question || profile.destinationHint || profile.motivation);
    const direct = candidates.filter((c: { direct?: boolean }) => c.direct === true);
    const options = direct.length && (question || !hasIntake) ? direct : candidates;
    if (options.length === 1) return { id: options[0].id };
    const roster = options.map(({ id, role, topic, story }: any) => ({ id, role, topic, story }));
    try {
      return { id: await recommendMember({ role: profile.currentRole || role, goal: profile.destinationHint || goal, question: question || profile.question, community, helping, profile }, roster) };
    } catch { return { id: null }; }
  },
  "/api/community/match": async ({ question, titles }) => {
    if (!hasKey) return { index: null };
    try { return { index: await matchCommunityQuestion(question, titles) }; }
    catch { return { index: null }; }
  },
  // Personalized post-call Community UI for the signed-in seeker (from their real interview,
  // call, feedback and analysis — never hardcoded Paquita/María).
  "/api/community/journal": async (body) => {
    if (body.callId === "campus-comillas-demo") {
      if (!demoAllowed()) throw new Forbidden("demo unavailable");
      const { id, title, note } = body;
      if (
        typeof id !== "string" || !/^[a-zA-Z0-9-]{8,64}$/.test(id) ||
        typeof title !== "string" || title.length > 100 ||
        typeof note !== "string" || !note.trim() || note.length > 3000
      ) {
        throw new BadRequest("Invalid journal entry");
      }
      const existing = campusDemoStore.journal.find((e) => e.id === id);
      if (existing) return { entry: existing };
      const entry = { id, title: title.trim(), note: note.trim(), at: Date.now() };
      campusDemoStore.journal = [entry, ...campusDemoStore.journal].slice(0, CAMPUS_JOURNAL_LIMIT);
      return { entry };
    }
    const { f, actor } = await resolveCallFile(body.callId, body.seekerId, body.t);
    if (actor !== "seeker") throw new Forbidden("only the seeker can write journal entries");
    const entry = addEntry(f, body);
    await putSeeker(f);
    return { entry };
  },
  "/api/community/chat": async (body) => {
    if (body.callId === "campus-comillas-demo") {
      if (!demoAllowed()) throw new Forbidden("demo unavailable");
      const { id, from, text } = body;
      if (
        typeof id !== "string" || !/^[a-zA-Z0-9_-]{6,64}$/.test(id) ||
        (from !== "seeker" && from !== "mentor") ||
        typeof text !== "string" || !text.trim() || text.length > 1200
      ) {
        throw new BadRequest("Invalid chat message");
      }
      const existing = campusDemoStore.messages.find((m) => m.id === id);
      if (existing) return { message: existing, messages: campusDemoStore.messages };
      const message = { id, from, text: text.trim(), at: Date.now() } as const;
      campusDemoStore.messages = [...campusDemoStore.messages, message].slice(-CAMPUS_CHAT_LIMIT);
      return { message, messages: campusDemoStore.messages };
    }
    const { f, r, actor } = await resolveCallFile(body.callId, body.seekerId, body.t);
    if (body.from !== undefined && body.from !== actor) {
      throw new Forbidden("cannot send message as the other participant");
    }
    const message = addCallMessage(f, {
      callId: body.callId,
      id: body.id,
      from: actor,
      text: body.text,
    });
    await putSeeker(f);
    return { message, messages: messagesFor(f, r)?.messages ?? [] };
  },
  "/api/community/sync": async (body) => {
    if (body.callId === "campus-comillas-demo") {
      if (!demoAllowed()) throw new Forbidden("demo unavailable");
      return { callId: body.callId, messages: campusDemoStore.messages, journal: campusDemoStore.journal };
    }
    const { f, r } = await resolveCallFile(body.callId, body.seekerId, body.t);
    return {
      callId: body.callId,
      messages: messagesFor(f, r)?.messages ?? [],
      journal: journalFor(f, r)?.entries ?? [],
    };
  },
  // Where the person's introduction stands (introStage): the community asks every few seconds while it waits.
  "/api/community/stage": async ({ seekerId }) => introStage(await seekerWithPool(seekerId)),

  // ---- The call inside the app (web/call.html, src/call.ts). No session: the signed call link is the key. ----
  "/api/call/join": async (b) => {
    const c = await callRoom(b, true);
    joinCall(c.key, c.side, c.sid);
    return {
      me: c.side,
      peerName: c.names[c.side === "seeker" ? "mentor" : "seeker"],
      when: c.when,
      requestId: c.requestId, // the name the phone app keeps this call's reminders under
      notes: liveTextReady(),
      // A demo account has nobody to email the link to: the page offers it, to open the mentor's side on another device.
      invite: isDemo(c.seekerId) && c.side === "seeker" ? `/call/${encodeURIComponent(b.t)}?me=mentor` : undefined,
      iceServers: callIceServers(),
    };
  },
  "/api/call/poll": async (b) => {
    const c = await callRoom(b);
    return pollCall(c.key, c.side, c.sid, Number.isFinite(b.after) ? Number(b.after) : 0);
  },
  "/api/call/send": async (b) => {
    const c = await callRoom(b);
    const size = JSON.stringify(b.data ?? null).length;
    if (!b.data || typeof b.data !== "object" || size > MAX_SIGNAL) throw new BadRequest("data must be a small object");
    return { ok: sendCall(c.key, c.side, c.sid, b.data) };
  },
  // A one-use key for this side's page to transcribe its own microphone (ElevenLabs, as in the interview).
  "/api/call/notes": async (b) => {
    await callRoom(b);
    return { token: await liveToken(), model: LIVE_MODEL };
  },
  "/api/call/line": async (b) => {
    const c = await callRoom(b);
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > MAX_LINE * 2) throw new BadRequest("text must be a short line");
    return { ok: addCallLine(c.key, c.side, c.sid, b.text) };
  },
  // Someone hangs up. If the two were in the call together, the chat counts as held and what was said is kept
  // as its transcript: from there the community and Routes' answers know the call (communityPersonalize.ts).
  "/api/call/end": async (b) => {
    const c = await callRoom(b, true);
    const out = endCall(c.key);
    if (out.first && out.together) {
      let f = markMet(await seekerWithPool(c.seekerId), c.mentorId);
      const text = callTranscript(out.lines, c.names, MAX_TRANSCRIPT);
      if (text) f = recordTranscript(f, c.mentorId, text);
      await putSeeker(f);
    }
    // After the call the mentor goes on to their side of the community. Their link is given here only where the app
    // already shows it to the person (a demo account, a local run: one person may play both sides); a real mentor
    // brings their own from their page (callOfMeeting).
    const space = c.side === "mentor" && (isDemo(c.seekerId) || !process.env.DATABASE_URL) ? mentorToken(c.seekerId, c.mentorId) : undefined;
    return { ok: true, held: out.together, lines: out.lines.length, space };
  },
  "/api/community/bootstrap": async ({ seekerId, mentorId, manual, refresh, role }) => {
    let f = await seekerWithPool(seekerId);
    // Mentor mode: use this session's call if present, else fall back to the most recent local demo call
    // so opening /community/?role=mentor directly lands straight on the post-call mentor invitation.
    if (role === "mentor") {
      let sourceFile = f;
      let primaryReq = pickPrimaryRequest(sourceFile, typeof mentorId === "string" ? mentorId : undefined);
      if (!primaryReq && demoAllowed() && !process.env.DATABASE_URL) {
        const recent = listRecentLocalSessions(5).find((s) => s.hasCall && s.mentorId);
        if (recent) {
          sourceFile = await seekerWithPool(recent.id);
          primaryReq = pickPrimaryRequest(sourceFile, recent.mentorId);
        }
      }
      if (primaryReq) {
        const mentor = await findMentor(primaryReq.mentorId);
        const mentorName = primaryReq.firstName || (await firstNameOf(primaryReq.mentorId)) || "Mentor";
        const seekerName = resolveSeekerName(sourceFile, mentorName);
        const input = buildPersonalizeInput({
          role: "mentor",
          profile: sourceFile.profile,
          sessions: sourceFile.sessions,
          request: primaryReq,
          mentor,
          mentorSide: primaryReq.mentorSide,
        });
        const { circle, source } = await generateCircleForPerson({
          input,
          seekerName,
          mentorName,
          hasKey,
          refresh: !!refresh,
        });
        const mToken = isDemo(sourceFile.id) || !process.env.DATABASE_URL ? mentorToken(sourceFile.id, primaryReq.mentorId) : undefined;
        return {
          status: "ready",
          role: "mentor",
          circle: { ...circle, journal: journalFor(sourceFile, primaryReq), directChat: messagesFor(sourceFile, primaryReq) },
          source,
          mentorToken: mToken,
        };
      }
      const m = f.standaloneMentor;
      if (m?.interviewDone) {
        const input = buildPersonalizeInput({
          role: "mentor",
          profile: {
            ...f.profile,
            currentRole: m.seekerStartsAs || f.profile.currentRole,
            destinationHint: m.seekerGoal || f.profile.destinationHint,
            question: m.seekerQuestion || f.profile.question,
          },
          mentorSide: m,
        });
        const { circle, source } = await generateCircleForPerson({
          input,
          seekerName: m.seekerName || "Your mentee",
          mentorName: m.name || f.contact?.firstName || f.displayName || "You",
          hasKey,
          refresh: !!refresh,
        });
        return { status: "ready", role: "mentor", circle, source };
      }
      const local = demoAllowed() && !process.env.DATABASE_URL ? listRecentLocalSessions(5) : [];
      const recentSessions = local.map((s) => ({
        ...s,
        mentorToken: s.mentorId ? mentorToken(s.id, s.mentorId) : undefined,
      }));
      return { status: "needs_context", recentSessions };
    }
    // Optional quick manual context when testing standalone without an earlier interview.
    if (manual && typeof manual === "object") {
      const txt = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
      const currentRole = txt(manual.currentRole, 120);
      const targetRole = txt(manual.targetRole, 120);
      const name = txt(manual.name, 60);
      const mentorName = txt(manual.mentorName, 60) || "Your mentor";
      const callNotes = txt(manual.callNotes, 600);
      const question = txt(manual.question, 240);
      const motivation = txt(manual.motivation, 300);
      if (!currentRole || !targetRole) throw new BadRequest("currentRole and targetRole are required");
      f = {
        ...f,
        displayName: name || f.displayName || "You",
        profile: {
          ...f.profile,
          currentRole,
          destinationHint: targetRole,
          question: question || f.profile.question,
          motivation: motivation || f.profile.motivation,
        },
        requests: [
          ...(f.requests ?? []),
          {
            at: new Date().toISOString(),
            mentorId: `manual-${Date.now().toString(36)}`,
            firstName: mentorName,
            destination: targetRole,
            question: question || `How did you move from ${currentRole} into ${targetRole}?`,
            subject: `Call about ${targetRole}`,
            email: "",
            status: "met",
            meeting: {
              metAt: new Date().toISOString(),
              feedback: callNotes ? [{ role: "seeker", text: callNotes }] : [],
              feedbackDone: !!callNotes,
            },
          },
        ],
      };
      await putSeeker(f);
    }
    if (!hasRealContext(f)) {
      const local = demoAllowed() && !process.env.DATABASE_URL ? listRecentLocalSessions(5) : [];
      const recentSessions = local.map((s) => ({
        ...s,
        mentorToken: s.mentorId ? mentorToken(s.id, s.mentorId) : undefined,
      }));
      return { status: "needs_context", recentSessions };
    }
    // Before the call the community is built from the interview alone: no mentor's path, no call, and before a yes
    // no name either. The route still shows what they can do; the mentor and the call join it when they exist.
    const intro = introStage(f);
    const hadCall = intro.stage === "met";
    const picked = pickPrimaryRequest(f, typeof mentorId === "string" ? mentorId : undefined);
    const r = hadCall ? picked : undefined;
    const mentor = r ? await findMentor(r.mentorId) : undefined;
    const mentorName = (intro.stage !== "pending" && intro.stage !== "none" && (picked?.firstName || (picked ? await firstNameOf(picked.mentorId) : ""))) || "Your mentor";
    const seekerName = resolveSeekerName(f, mentorName, true);
    const input = buildPersonalizeInput({
      role: "seeker",
      profile: f.profile,
      sessions: f.sessions,
      request: r,
      mentor,
      mentorSide: r?.mentorSide,
    });
    if (!hadCall) input.stage = "before_first_call";
    const seekerFirst = seekerName.split(/\s+/)[0] || "You";
    const mentorFirst = mentorName.split(/\s+/)[0] || "Mentor";
    const mToken = r && (isDemo(f.id) || !process.env.DATABASE_URL) ? mentorToken(f.id, r.mentorId) : undefined;
    const mentorJoined = !!r?.mentorSide?.interviewDone;
    const mentorInviteUrl = mToken ? `/community/?mentor=${encodeURIComponent(mToken)}` : undefined;
    // Run personalized community + live web-searched neural Roadmap in parallel so total wait stays ~5s.
    const [{ circle, source }, rawRoadmap] = await Promise.all([
      generateCircleForPerson({
        input,
        seekerName,
        mentorName,
        seekerPicture: f.contact?.picture,
        hasKey,
        refresh: !!refresh,
      }),
      generateRoadmapForPerson({
        input,
        seekerFirst,
        mentorFirst,
        peerFirst: "{{PEER}}",
        mentorJoined,
        mentorInviteUrl,
        hasKey,
        refresh: !!refresh,
      }),
    ]);
    const peerFirst = circle.members[3]?.first || "a peer";
    const roadmap = replacePeerToken(rawRoadmap, peerFirst);
    return {
      status: "ready",
      role: "seeker",
      // No journal and no chat with a mentor until there is one (the page keeps the journal locked meanwhile).
      circle: hadCall ? { ...circle, journal: journalFor(f, r), directChat: messagesFor(f, r) } : circle,
      roadmap: {
        ...roadmap,
        ...(hadCall ? {} : { callLabel: "", mentorDraft: "", mentorJoined: false, mentorInviteUrl: undefined }),
        callId: callKey(f, r),
        stage: intro.stage,
        intro,
      },
      source,
      seekerSummary: {
        name: seekerName,
        currentRole: f.profile.currentRole,
        goal: r?.meeting?.analysis?.targetRole || f.profile.destinationHint || r?.destination || "",
        hasAnalysis: !!r?.meeting?.analysis,
      },
    };
  },
  // Live Routes agent skill runner (Web Radar, Course Finder, Profile Coach, Community Match, or free chat).
  "/api/community/skill": async ({ seekerId, skill, prompt, history = [], context = "{}" }) => {
    if (!hasKey) return { mode: "offline" };
    let parsedCtx: Record<string, unknown> = {};
    try { parsedCtx = JSON.parse(context); } catch { /* plain text ignored */ }
    const ctxMe = (parsedCtx.me && typeof parsedCtx.me === "object" ? parsedCtx.me : {}) as { helping?: boolean; role?: string; goal?: string };
    const isCampus = parsedCtx.campus === true || parsedCtx.callId === "campus-comillas-demo";
    const isMentor = ctxMe.helping === true;

    let f: SeekerFile | undefined;
    let r: IntroRequest | undefined;
    if (!isCampus) {
      f = await getSeeker(seekerId);
      r = pickPrimaryRequest(f);
    }

    const enriched = JSON.stringify({
      ...parsedCtx,
      ...(!isCampus && !isMentor && f ? {
        seekerInterview: {
          currentRole: f.profile.currentRole,
          city: f.profile.city,
          motivation: f.profile.motivation,
          worries: f.profile.worries,
          constraints: f.profile.constraints,
          destinationHint: f.profile.destinationHint,
          question: f.profile.question,
        },
      } : {}),
      ...(!isCampus && r?.meeting?.analysis
        ? { callSummary: { targetRole: r.meeting.analysis.targetRole, nextSteps: r.meeting.analysis.nextSteps, advice: r.meeting.analysis.advice.map((a) => a.text) } }
        : !isCampus && r?.meeting?.transcript
          ? { callSummary: { transcriptExcerpt: r.meeting.transcript.slice(0, 900) } }
          : {}),
    });
    try {
      if (skill === "radar" || (skill === "chat" && asksForArticle(prompt))) {
        const roadmapDest = (parsedCtx.roadmap as { destination?: string } | undefined)?.destination;
        const goal = (isCampus
          ? [roadmapDest, ctxMe.goal, parsedCtx.goal, parsedCtx.community]
          : isMentor
            ? [parsedCtx.community, parsedCtx.goal, r?.meeting?.analysis?.targetRole, roadmapDest]
            : [r?.meeting?.analysis?.targetRole, f?.profile.destinationHint, r?.destination, ctxMe.goal, parsedCtx.goal, roadmapDest]
        ).filter((v): v is string => typeof v === "string" && !!v.trim()).join(" / ");
        const background = isCampus || isMentor
          ? (typeof ctxMe.role === "string" ? ctxMe.role : "")
          : (f?.profile.currentRole || (typeof ctxMe.role === "string" ? ctxMe.role : ""));
        const seen: string[] = [prompt, ...history.map((m: {text:string}) => m.text)].join(" ").match(/https:\/\/[^\s,]+/g) ?? [];
        if (Array.isArray(parsedCtx.readArticles)) seen.push(...parsedCtx.readArticles.filter(x => typeof x === "string"));
        const request = { goal, prompt: prompt.trim(), background, seen };
        const seed = await pickArticle(request, fieldReading(goal), editArticles);
        if (seed) return {mode:"claude", ...seed};
        const hits: ArticleHit[] = [];
        const suggested = await runRoutesSkill({skill:"radar", prompt:prompt.trim(), history, context:enriched,
          onSearch: results => hits.push(...results)}).catch(() => undefined);
        if (suggested?.resource?.kind === "article") hits.unshift(suggested.resource);
        const found = await pickArticle(request, hits, editArticles);
        return {mode:"claude", ...(found ?? curatedFallback("radar", goal, seen))};
      }
      const out = await reviewedTurn({ skill, prompt: prompt.trim(), history, context: enriched }, runRoutesSkill, judgeRoutes);
      if (!out) {
        // Nothing passed the live check: a curated answer (courses) or an honest next step, never a dead end.
        const goalText = [parsedCtx.goal, (parsedCtx.roadmap as { destination?: string } | undefined)?.destination, ctxMe.goal].filter((v): v is string => typeof v === "string").join(" / ");
        if (skill === "course" || skill === "radar") return { mode: "claude", ...curatedFallback(skill, goalText, []) };
        return { mode: "unverified" };
      }
      return { mode: "claude", ...out };
    } catch (err) {
      console.warn(`[community] Routes skill (${skill}) failed: ${claudeFailure(err)}`);
      return { mode: "offline" };
    }
  },
  // Standalone Routes mentor interview inside the phone UI (when no mentor-room token was provided).
  "/api/community/mentor-interview": async ({ seekerId, history = [], end, mentorName, seekerName, seekerStartsAs, seekerGoal, seekerQuestion, reset }) => {
    const f = await getSeeker(seekerId);
    const prev = reset ? undefined : f.standaloneMentor;
    const name = (typeof mentorName === "string" && mentorName.trim().slice(0, 60)) || prev?.name || f.contact?.firstName || f.displayName || "You";
    const sStarts = (typeof seekerStartsAs === "string" && seekerStartsAs.trim().slice(0, 120)) || prev?.seekerStartsAs || "";
    const sGoal = (typeof seekerGoal === "string" && seekerGoal.trim().slice(0, 120)) || prev?.seekerGoal || "";
    const sQuestion = (typeof seekerQuestion === "string" && seekerQuestion.trim().slice(0, 240)) || prev?.seekerQuestion || "";
    const sName = (typeof seekerName === "string" && seekerName.trim().slice(0, 60)) || prev?.seekerName || "Your mentee";

    let out: { reply: string; done: boolean } | null = null;
    let mode = "script";
    if (hasKey) {
      const context = [
        sStarts || sGoal ? `The person they talked with starts as ${sStarts || "someone in another field"} and wants to reach ${sGoal || "a new career path"}.` : "They are a mentor who just had a career chat arranged by Routes and is joining the Routes community.",
        sQuestion ? `The person's question was: «${sQuestion}».` : "",
      ].filter(Boolean).join(" ");
      try {
        out = await mentorRoomTurn("interview", history, context, !!end);
        mode = "claude";
      } catch (err) {
        console.warn(`[community] standalone mentor interview via Claude failed: ${claudeFailure(err)}`);
      }
    }
    out ??= mentorScriptTurn("interview", history, !!end);
    const turns: Turn[] = [...history, { role: "agent", text: out.reply }].slice(-40);
    let card = prev?.card;
    if (out.done) {
      card = templateMentorCard({ interview: turns, feedback: [] }, []);
      if (hasKey) {
        try { card = await mentorCard({ path: [], interview: turns, feedback: [] }); }
        catch (err) { console.warn(`[community] standalone mentor card failed: ${claudeFailure(err)}`); }
      }
    }
    const standaloneMentor = {
      interview: turns,
      interviewDone: !!out.done,
      feedback: prev?.feedback ?? [],
      feedbackDone: !!prev?.feedbackDone,
      card,
      name,
      seekerName: sName,
      seekerStartsAs: sStarts,
      seekerGoal: sGoal,
      seekerQuestion: sQuestion,
    };
    await putSeeker({ ...f, standaloneMentor });
    if (!out.done) return { reply: out.reply, done: false, mode, interview: turns };

    const input = buildPersonalizeInput({
      role: "mentor",
      profile: { ...f.profile, currentRole: sStarts || f.profile.currentRole, destinationHint: sGoal || f.profile.destinationHint, question: sQuestion || f.profile.question },
      mentorSide: standaloneMentor,
    });
    const { circle, source } = await generateCircleForPerson({
      input,
      seekerName: sName,
      mentorName: name,
      hasKey,
      refresh: true,
    });
    return { reply: out.reply, done: true, mode, interview: turns, card, bootstrap: { status: "ready", role: "mentor", circle, source } };
  },
  // Local demo helper: switch the demo tab to an existing local seeker session (demo mode without DB only).
  "/api/community/use-session": async ({ targetId }) => {
    if (!demoAllowed() || process.env.DATABASE_URL) throw new Forbidden("unavailable");
    if (!validId(targetId)) throw new BadRequest("invalid session id");
    const f = await getSeeker(targetId);
    if (!hasRealContext(f)) throw new NotFound("session not found");
    const r = pickPrimaryRequest(f);
    return {
      token: issueSession(f.id),
      account: { seekerId: f.id, name: f.contact?.firstName || f.displayName || "Seeker", email: "", demo: isDemo(f.id) },
      mentorToken: r ? mentorToken(f.id, r.mentorId) : undefined,
    };
  },
  "/api/community": async ({ seekerId }) => {
    const f = await getSeeker(seekerId);
    if (!f.community) return { feed: null };
    // Test seekers (test mode) never show up in a real seeker's community: only other test seekers see their posts.
    const members = (await communityMembers(f.community.name)).filter((m) => isTestSeeker(f.id) || !isTestSeeker(m.id));
    return { feed: communityFeed(members, f.community.name, f.id) };
  },

  // ---- DEPRECATED: the old mentor page, legacy requests only (no account: the signed link is the key) ----
  // Pool requests are answered only on the pool's pages (/mentor/r/<token>); this page refuses them.
  "/api/mentor/view": async ({ t }) => {
    const { r } = await mentorRequest(t);
    // The mentor's own page may show their own answer (a decline included); the seeker's views never do.
    return { firstName: r.firstName, email: r.email, question: r.question, status: rawStatus(r), slot: r.slot ?? null, slots: mentorSlots() };
  },
  "/api/mentor/answer": async ({ t, answer, slot }) => {
    if (!["accept", "decline", "optout"].includes(answer)) throw new BadRequest("answer must be accept, decline or optout");
    const { f, r } = await mentorRequest(t);
    // Re-read right before saving: the seeker may have written meanwhile.
    const saved = answerRequest(await getSeeker(f.id), r.mentorId, answer, slot);
    await putSeeker(saved);
    // Opt-out lives only in the pool: a pool mentor who stops requests here is suppressed there too (a kit mentor has no pool record).
    if (answer === "optout" && process.env.DATABASE_URL && !kitIds.has(r.mentorId)) {
      try {
        await optOut(await sharedDb(), { personId: r.mentorId }, "stop_link");
        forgetMentors();
      } catch (err) {
        console.warn(`[caminos] opt-out not recorded in the pool: ${codeOf(err)}`);
      }
    }
    const now = saved.requests!.find((x) => x.mentorId === r.mentorId)!;
    return { status: rawStatus(now), slot: now.slot ?? null };
  },

  // The call after a mentor accepts (pool/src/meetings.ts). Only accepted requests reach the seeker; without
  // the database (kit only, or POOL_DISABLED) there are no requests, so the list is empty.
  "/api/meetings": async ({ seekerId }) => {
    if (isTestSeeker(seekerId)) return { meetings: testMeetings(await getSeeker(seekerId), testMentorRole, meetingLinks) }; // test mode: from the file
    if (!process.env.DATABASE_URL || process.env.POOL_DISABLED === "1") return { meetings: [] };
    let list;
    try { list = await seekerMeetings(await sharedDb(), seekerId); }
    catch (err) { console.warn(`[caminos] meetings unavailable (${(err as { code?: string }).code ?? "error"})`); return { meetings: [] }; }
    const pool = await mentorPool();
    return {
      meetings: await Promise.all(list.map(async ({ requestId, mentorId, slots, meeting: m }) => {
        const now = pool.find((x) => x.id === mentorId)?.stages.at(-1);
        return {
          requestId,
          mentorName: await firstNameOf(mentorId),
          mentorRole: now ? `${now.title}${now.from ? ` desde ${now.from.slice(0, 4)}` : ""}` : "",
          // Until the seeker approves one (POST /api/schedule, main's flow), the slots the mentor offered.
          slots: m ? [] : slots,
          call: m && { when: m.scheduledFor, ...meetingLinks(m), feedbackOpen: feedbackOpen(m), feedbackGiven: !!m.seekerFeedback, prep: m.prep },
        };
      })),
    };
  },
  "/api/meetings/prep": async ({ seekerId, requestId }) => {
    if (isTestSeeker(seekerId)) {
      // Test mode: the template brief (no Claude credits, nothing stored in the pool).
      const f = await getSeeker(seekerId);
      const r = (f.requests ?? []).find((x) => x.poolRequestId === requestId && x.scheduledFor);
      if (!r) throw new BadRequest("no call booked for this request");
      return { ...templatePrep(f.profile, kit.find((m) => m.id === r.mentorId)), by: "template" };
    }
    const db = await meetingsDb();
    const m = await getMeeting(db, requestId);
    if (!m || m.seekerId !== seekerId) throw new BadRequest("no call booked for this request");
    if (m.prep) return m.prep;
    const intake = (await getSeeker(seekerId)).profile;
    const mentor = (await mentorPool()).find((x) => x.id === m.mentorId);
    let text = templatePrep(intake, mentor);
    let by: "claude" | "template" = "template";
    if (hasKey) {
      try { text = await writePrep(prepPayload(intake, mentor)); by = "claude"; }
      catch (err) { console.warn(`[caminos] brief via Claude failed, using the template: ${(err as Error).message}`); }
    }
    return savePrep(db, requestId, { ...text, by });
  },
  "/api/meetings/feedback": async ({ seekerId, requestId, rating, learned, secondTalk }) => {
    if (isTestSeeker(seekerId)) {
      // Test mode: checked like a real answer, then the call counts as held on the file (no pool row).
      try { readFeedback({ rating, learned, secondTalk }); } catch { throw new BadRequest("bad_feedback"); }
      const f = await getSeeker(seekerId);
      const r = (f.requests ?? []).find((x) => x.poolRequestId === requestId && x.scheduledFor);
      if (!r) throw new BadRequest("no call booked for this request");
      if (rawStatus(r) === "met") throw new BadRequest("already_given");
      await putSeeker(markMet(f, r.mentorId));
      return { ok: true };
    }
    const db = await meetingsDb();
    const m = await getMeeting(db, requestId);
    if (!m || m.seekerId !== seekerId) throw new BadRequest("no call booked for this request");
    try { await recordMeetingFeedback(db, requestId, "seeker", readFeedback({ rating, learned, secondTalk })); }
    catch (err) {
      const code = (err as Error).message;
      if (["bad_feedback", "too_early", "already_given"].includes(code)) throw new BadRequest(code);
      throw err;
    }
    return { ok: true };
  },
};

/** DEPRECATED: the legacy request an old mentor link points to. A pool request is never answered here. */
async function mentorRequest(t: unknown): Promise<{ f: SeekerFile; r: IntroRequest }> {
  const link = readMentorToken(t);
  if (!link) throw new Unauthorized("this link is not valid");
  const f = await getSeeker(link.seekerId);
  const r = (f.requests ?? []).find((x) => x.mentorId === link.mentorId);
  if (!r || r.via === "pool") throw new Unauthorized("this link is not valid");
  return { f, r };
}

/** What the seeker's page needs about the journey. A decline is never shown (statusOf) and nobody is swapped in. */
// What the browser may know about the seeker's requests. A pool request the mentor has not accepted (waiting, declined
// or expired, which look the same) is left out altogether: the seeker hears only "I'm contacting profiles" and, later,
// the accepts (docs/DECISIONS.md, 12 Dec 18:00: no list of sent requests, no count). Asking the same mentor again is
// answered by the pool (already_asked), which says nothing about a decline either.
const visible = (r: { via?: string; status: string }) => !(r.via === "pool" && r.status === "sent");
function journeyView(f: SeekerFile) {
  const open = new Set((f.requests ?? []).filter((r) => r.via !== "pool" && rawStatus(r) === "sent").map((r) => r.mentorId));
  const shown = seekerView(f).filter(visible);
  return {
    requests: shown.map((r) => ({
      ...r,
      // DEPRECATED (legacy requests only): in the demo the seeker's page can open the old mentor page.
      mentorLink: open.has(r.mentorId) && demoMentorLink(f.id) ? `/mentor?t=${encodeURIComponent(mentorToken(f.id, r.mentorId))}` : undefined,
    })),
    swaps: pendingSwaps(f).map((r) => ({ mentorId: r.mentorId, destination: r.destination, bridge: r.bridge ?? null })), // always []
    asked: shown.map((r) => r.mentorId),
    community: f.community ?? null,
    posts: f.posts ?? [],
    // The in-app notifications (journey.ts): built from the same record, so they carry the same rules (no waiting or declined request, no count).
    notifications: notificationsView(f),
  };
}

const REMINDER_FIRST_MS = 60_000;
const REMINDER_EVERY_MS = 15 * 60_000;
const REMINDER_PASS_TIMEOUT_MS = 5 * 60_000; // a hung pass must release the running flag

/**
 * Reminder mail (caminos/src/reminders.ts): the callback that tells the other side when a call is cancelled on its page, and
 * (only with REMINDERS=on, never with POOL_NOW set or a PUBLIC_URL that is not https://: reminderGate) a pass 60 s after
 * start and every 15 minutes, never two at once, each pass cut off after 5 minutes. Opt-in on purpose: a laptop that uses
 * the team database must not send the team's reminders; only Railway sets REMINDERS=on. The cancel notice is not a
 * reminder: it stays on whatever REMINDERS says, because the other side would otherwise wait for someone who is not coming.
 */
function startReminders(): void {
  setOnMeetingCancelled(async (c) => {
    await onMeetingCancelled(c, { db: await sharedDb() });
    // The seeker's phone, when the mentor cancelled (push.ts: off without VAPID keys). Fired, not awaited: the mentor's page never waits for a push.
    void sharedDb()
      .then((db) => onCancelledPush(c, { db }))
      .catch((err) => console.error(`[push] cancel_callback ${codeOf(err)}`));
  });
  // The other seeker-side news of a mentor's page (pool/src/web.ts): "<Name> accepted. Pick a time." and "<Name> confirmed for <time>".
  setOnRequestAccepted(async (a) => onRequestAccepted(a, { db: await sharedDb() }));
  setOnMentorConfirmed(async (c) => onMentorConfirmedPush(c, { db: await sharedDb() }));
  const gate = reminderGate();
  if (!gate.run) {
    console.log(`[reminders] ${gate.reason}`);
    return;
  }
  let running = false;
  const pass = async () => {
    if (running) return;
    running = true;
    try {
      await withTimeout(runReminders(await sharedDb()), REMINDER_PASS_TIMEOUT_MS);
      await withTimeout(runPushPass(await sharedDb()), REMINDER_PASS_TIMEOUT_MS); // "Coming up" and "Did <Name> join?" on the seeker's phone
    } catch (err) {
      console.warn(`[reminders] pass failed: ${codeOf(err)}`);
    } finally {
      running = false;
    }
  };
  setTimeout(() => {
    void pass();
    setInterval(() => void pass(), REMINDER_EVERY_MS);
  }, REMINDER_FIRST_MS);
}

http
  .createServer(async (req, res) => {
    try {
      if (await handleMentor(req, res)) return; // the mentor pages, /mentor/... (pool/)
      // «Join the call» on the meeting page both people get by email (/reunion/<token>/llamada) opens the app's own
      // call: the same room as «Join the call» in the app, so mentor and seeker meet in one place. If the link cannot be
      // read here, the pool's page answers as before.
      // The same from the mentor's own page (/mentor/r/<token>/llamada): only the mentor has that link, so there the
      // call knows who they are and, when it ends, takes them on to their side of the community.
      const emailCall = req.method === "GET" && /^\/(reunion|mentor\/r)\/([^/?]+)\/llamada\/?(\?.*)?$/.exec(req.url!);
      if (emailCall) {
        const to = await callOfMeeting(emailCall[2], emailCall[1] === "reunion" ? "v" : "r");
        if (to) {
          res.writeHead(302, { location: to, "cache-control": "no-store" });
          return res.end();
        }
      }
      if (await handleMeeting(req, res)) return; // the meeting page, /reunion/<token> (pool/)
      // The product is Javi's community app with the Routes agent inside: the root leads there (302, so it can change).
      // The React seeker web keeps its own paths (its interview is /entrevista), served by serveApp below.
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html" || req.url?.startsWith("/?"))) {
        // /?test=<key> opens test mode in the classic app (the one with the Routes agent); any other query is dropped as before.
        const q = req.url!.indexOf("?");
        const test = q >= 0 && new URLSearchParams(req.url!.slice(q + 1)).has("test");
        res.writeHead(302, { location: test ? "/comunidad/index.html" + req.url!.slice(q) : "/comunidad/" });
        return res.end();
      }
      if (req.method === "GET" && (req.url === "/community" || req.url === "/community/" || req.url?.startsWith("/community/?")) && fs.existsSync(communityReact)) {
        return send(res, 200, fs.readFileSync(communityReact, "utf8"), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && req.url === "/comunidad") { res.writeHead(301, { location: "/comunidad/" }); return res.end(); }
      if (req.method === "GET" && req.url === "/favicon.ico") { res.writeHead(302, { location: "/comunidad/assets/icon-green-192.png" }); return res.end(); }
      // The QR on the slides points here: how to add Routes to the home screen on iPhone and Android (community/install.html).
      if (req.method === "GET" && (req.url === "/install" || req.url === "/install/" || req.url?.startsWith("/install?"))) { res.writeHead(302, { location: "/comunidad/install.html" }); return res.end(); }
      if (req.method === "GET" && req.url!.startsWith("/comunidad/")) {
        let rel: string;
        // /comunidad/ (and ?demo=1, the presenter panel) is the classic app with the Routes agent: interview, mentors,
        // booking, every step up to the call. Javi's React demo (after the call) is at /comunidad/stage once built.
        const [pathname, query = ""] = req.url!.split("?");
        if (pathname === "/comunidad/stage" && fs.existsSync(communityReact)) {
          return send(res, 200, fs.readFileSync(communityReact, "utf8"), "text/html; charset=utf-8");
        }
        // Old links to Javi's demo (/comunidad/?solo, ?worker, ?student, ?alumni, ...) keep working.
        const params = new URLSearchParams(query);
        if (pathname === "/comunidad/" && ["solo", "worker", "student", "alumni", "role", "scenario", "founders"].some((k) => params.has(k))) {
          res.writeHead(302, { location: "/comunidad/stage?" + query });
          return res.end();
        }
        try { rel = decodeURIComponent(req.url!.split("?")[0].slice("/comunidad".length)).replace(/^\/+/, "") || "index.html"; }
        catch { return send(res, 404, { error: "not found" }); }
        const file = path.resolve(communityDir, rel);
        const type = MIME[path.extname(file)];
        if (!file.startsWith(communityDir + path.sep) || !type || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return send(res, 404, { error: "not found" });
        // The service worker must always be fresh (a stale one keeps a stale push handler); its scope is its own folder.
        // The page and its scripts and styles are always checked again (no-cache): the installed app keeps no stale code
        // after a deploy. Images may be cached for an hour.
        const fresh = /\.(html|js|css|webmanifest)$/.test(rel) ? { "cache-control": "no-cache" } : { "cache-control": "public, max-age=3600" };
        const extra: Record<string, string> = rel === "sw.js" ? { "cache-control": "no-cache", "service-worker-allowed": "/comunidad/" } : fresh;
        res.writeHead(200, { "content-type": type, ...extra });
        return res.end(fs.readFileSync(file));
      }
      if (req.method === "GET" && req.url === "/vendor/elevenlabs-client.js") {
        const lib = path.resolve(here, "../node_modules/@elevenlabs/client/dist/lib.iife.js");
        return send(res, 200, fs.readFileSync(lib, "utf8"), "text/javascript; charset=utf-8");
      }
      // The mentor room: the mentor's interview, their feedback after the call and what the seeker shared (web/mentor-room.html).
      if (req.method === "GET" && /^\/mentor-room\/[^/?]+(\?.*)?$/.test(req.url!)) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/mentor-room.html"), "utf8"), "text/html; charset=utf-8");
      }
      // A booked chat's call, inside the app: both people open the same signed link (web/call.html).
      if (req.method === "GET" && /^\/call\/[^/?]+(\?.*)?$/.test(req.url!)) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/call.html"), "utf8"), "text/html; charset=utf-8");
      }
      // DEPRECATED: the old mentor page (legacy requests only).
      if (req.method === "GET" && (req.url === "/mentor" || req.url!.startsWith("/mentor?"))) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/mentor.html"), "utf8"), "text/html; charset=utf-8");
      }
      // Google's redirect sign-in, used on Android phones (the popup cannot return to the page there: a blank
      // accounts.google.com/gsi/transform tab). Google POSTs the ID token here as a form; the answer stores the session where
      // the page keeps it (localStorage caminos.auth) and opens the app. This URL must be an authorised redirect URI of the
      // OAuth client. g_csrf_token is Google's double-submit check: when the cookie came back it must match the form.
      if (req.method === "POST" && req.url === "/api/auth/google/redirect") {
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 20_000) throw new BadRequest("body too large");
        }
        const form = new URLSearchParams(raw);
        const csrf = form.get("g_csrf_token") ?? "";
        const cookie = /(?:^|;\s*)g_csrf_token=([^;]+)/.exec(req.headers.cookie || "")?.[1];
        const out = (await routes["/api/auth/google"]({ credential: form.get("credential") ?? "" })) as { token: string; account: unknown };
        // Same browser storage as the page that started the sign-in (Google's double-submit cookie came back and matches):
        // keep the session there and open the app.
        if (cookie && cookie === csrf) {
          const stored = JSON.stringify(JSON.stringify({ token: out.token, account: out.account })).replace(/</g, "\\u003c");
          return send(res, 200, `<!doctype html><meta charset="utf-8"><title>Routes</title><script>try{localStorage.setItem("caminos.auth",${stored})}catch(e){}location.replace("/comunidad/")</script>`, "text/html; charset=utf-8");
        }
        // Started in the installed app, finished in the browser, which keeps its own storage: nothing is stored here (that
        // would sign this browser in on a token it did not ask for). The app collects the session with its own
        // g_csrf_token value, which only it and Google know (GET /api/auth/handoff).
        if (!HANDOFF_ID.test(csrf)) throw new BadRequest("sign-in check failed, try again");
        for (const [k, h] of handoffs) if (Date.now() - h.at > HANDOFF_MS) handoffs.delete(k);
        handoffs.set(csrf, { token: out.token, account: out.account, at: Date.now() });
        return send(res, 200, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Routes</title>
<body style="margin:0;font:16px/1.5 -apple-system,'Segoe UI',Roboto,sans-serif;color:#123737;background:#f3fbf7;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box">
<div><h1 style="font:normal 28px/1.2 Georgia,serif;margin:0 0 12px">You're signed in</h1><p style="margin:0">Close this page and go back to the Routes app: it signs you in by itself.</p></div></body></html>`, "text/html; charset=utf-8");
      }
      // The installed app collects a sign-in that finished in the browser, once, with its one-time code (see above).
      if (req.method === "GET" && req.url!.startsWith("/api/auth/handoff?")) {
        const n = new URL(req.url!, "http://local").searchParams.get("n") ?? "";
        const h = HANDOFF_ID.test(n) ? handoffs.get(n) : undefined;
        if (!h || Date.now() - h.at > HANDOFF_MS) return send(res, 200, { ready: false });
        handoffs.delete(n);
        return send(res, 200, { ready: true, token: h.token, account: h.account });
      }
      if (req.method === "GET" && req.url === "/api/config") return send(res, 200, { googleClientId, demo: demoAllowed() });
      if (req.method === "GET" && req.url === "/api/push/key") {
        const seekerId = readSession(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!seekerId) throw new Unauthorized("sign in first");
        return send(res, 200, { key: publicKeyFor(seekerId) });
      }
      if (req.method === "GET" && !/^\/(api|mentor)(\/|\?|$)/.test(req.url!) && serveApp(req.url!, res)) return;
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      // Every route but sign-in needs a session: the app is public on Railway and the routes spend
      // Claude credits. The seeker id always comes from the session token, never from the body.
      // The old mentor page's routes carry their own key: the signed link.
      let demoCall = false;
      // A call's routes carry their own key too: the signed call link both people open (callRoom below).
      if (!req.url!.startsWith("/api/auth/") && !req.url!.startsWith("/api/mentor/") && !req.url!.startsWith("/api/call/")) {
        let seekerId = readSession(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!seekerId && MENTOR_TOKEN_COMMUNITY_ROUTES.has(req.url!) && typeof b.t === "string" && b.t) {
          try {
            const target = await mentorRoomTarget(b.t);
            seekerId = target.f.id;
          } catch {
            throw new Unauthorized("sign in first");
          }
        }
        if (!seekerId) throw new Unauthorized("sign in first");
        demoCall = isDemo(seekerId);
        // The side guide shares the interview's context only when the page asks for it (it sends a sessionId).
        if (SEEKER_ROUTES.includes(req.url!) || (req.url === "/api/ask" && b.sessionId !== undefined)) b.seekerId = seekerId;
        else delete b.seekerId;
      }
      check(b, req.url!);
      // A demo account replays recorded Claude answers and never calls the API (src/replay.ts).
      return send(res, 200, await inDemo(demoCall, () => route(b)));
    } catch (err) {
      if (err instanceof Unauthorized) return send(res, 401, { error: (err as Error).message });
      if (err instanceof Forbidden) return send(res, 403, { error: (err as Error).message });
      if (err instanceof NotFound) return send(res, 404, { error: "not found" });
      if (err instanceof TtsLimit) return send(res, 429, { error: "spoken replies are over their limit" });
      if (err instanceof BadRequest || err instanceof SyntaxError || err instanceof JourneyError) return send(res, 400, { error: (err as Error).message });
      console.error(loggable(err)); // a database error is reduced to its code: its SQL and message can hold names and addresses
      return send(res, 500, { error: "server error" });
    }
  })
  // Laptops: localhost only (on the venue wifi anyone could otherwise spend our Claude credits).
  // Railway: all interfaces, so its proxy reaches the server (HOST overrides both).
  .listen(PORT, HOST, () => {
    if (process.env.DATABASE_URL) {
      void warmMentors(); // the first seeker should not wait for the pool to load
      startReminders();
    }
    console.log(`caminos on http://${HOST}:${PORT} (store: ${storeKind()}; ${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; natural voice ${voiceReady() ? "on" : "off"}; tts ${ttsReady() ? "on" : "off"}; ${googleClientId ? "Google sign-in on" : "no GOOGLE_CLIENT_ID: demo sign-in"})`);
    // Once a minute, when it changed: how many demo answers were replayed (free), recorded (paid once) or fell back.
    let lastStats = "";
    setInterval(() => {
      const st = JSON.stringify(replayStats());
      if (st !== lastStats) console.log(`[caminos] demo replay: ${st}`);
      lastStats = st;
    }, 60_000).unref();
    countReplays().then((n) => console.log(`[caminos] demo accounts: ${n} recorded Claude answers, ${recording() ? "new ones are recorded once" : "replay only, no API calls (DEMO_REPLAY=only)"}`), () => {});
  });
