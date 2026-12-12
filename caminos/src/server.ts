// Demo server: npm run dev -> http://localhost:5173
// Serves Javi's community app at /comunidad/ (the root redirects there), the React seeker web (web-app/dist) at its
// own paths (/entrevista, /caminos, /charla/..., /perfil, /preguntar), the mentor page and the JSON routes below. No framework: node:http only.
//   GET  /comunidad/            -> Javi's community prototype (community/, static, fictional data, no sign-in)
//   GET  /api/config                                              -> { googleClientId } ("" = demo mode)
//   POST /api/auth/google { credential }                          -> { token, account } (ID token checked with Google)
//   POST /api/auth/demo   { demoId? }                             -> { token, account } (demo mode)
//   Every route but sign-in needs "authorization: Bearer <token>"; the seeker id comes from the token.
//   POST /api/seeker   { seekerId }                              -> profile and earlier sessions
//   POST /api/turn     { seekerId, sessionId, history, end? }    -> next line + revised profile (saved)
//   POST /api/caminos  { intake: Intake }                         -> destinations (itineraries)
//   POST /api/mentors  { intake, destination, bridge?, claude? }  -> mentors with grounded reasons
//   POST /api/draft    { intake, destination, bridge?, mentorId, reasons? } -> intro email draft (nothing is sent)
//   POST /api/request  { intake, destination, bridge?, mentorId, reasons?, question } -> saves the request (nothing is sent)
//   POST /api/ask      { question, history?, intake?, routes? }  -> side guide answer about careers
//   POST /api/meetings                                           -> the seeker's accepted requests and booked calls (never declines)
//   POST /api/meetings/prep     { requestId }                    -> the brief for one call (Claude, or the template; stored once)
//   POST /api/meetings/feedback { requestId, rating, learned, secondTalk } -> the seeker's feedback after the call
//   POST /api/voice/start { seekerId }                           -> signed URL for an ElevenLabs voice call
//   POST /api/voice/turns { seekerId, sessionId, history, end? } -> transcript saved + profile extracted
// The journey after the request (journey.ts), all with the seeker's session:
//   POST /api/request/swapped { mentorId }                 -> the agent proposed someone else for a declined request
//   POST /api/meeting/met { mentorId }                     -> the chat took place: feedback can start
//   POST /api/meeting/feedback { mentorId, history, end? } -> next line of the feedback chat (saved)
//   POST /api/meeting/transcript { mentorId, transcript }  -> meeting transcript (text from Meet/Zoom)
//   POST /api/meeting/analyze { mentorId }                 -> conclusions: match, advice, next steps, post draft
//   POST /api/community/join { name, post? }               -> joins the community of what they want to become
//   POST /api/community/post { kind, text }                -> a tip or progress post
//   POST /api/community {}                                 -> the community feed
// The mentor, without an account, through the signed link in the intro email:
//   GET  /mentor?t=<token>                                 -> the mentor's page (web/mentor.html)
//   POST /api/mentor/view { t }                            -> the intro and times to pick from
//   POST /api/mentor/answer { t, answer, slot? }           -> accept (with a time), decline, or stop requests
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors, scoreMentor } from "./index";
import {
  appMentors, displayName, feedbackOpen, getMeeting, handleMentor, meetingLinks, readFeedback, recordFeedback as recordMeetingFeedback,
  savePrep, seekerMeetings, sharedDb, warmMentors,
} from "../../pool/src/index";
import { composeIntro, groundedReasons, introPayload, introText, templateWhy, type IntroDraft } from "./intro";
import { analyzeMeeting, askGuide, draftIntroWhy, extractProfile, feedbackTurn, interviewTurn, writePrep } from "./claude";
import { prepPayload, templatePrep } from "./prep";
import { demoAccount, issueSession, mentorToken, readMentorToken, readSession, verifyGoogleToken } from "./auth";
import {
  JourneyError, addPost, answerRequest, communityFeed, feedbackScriptTurn, joinCommunity, markMet, markSwapped, mentorSlots,
  pendingSwaps, recordAnalysis, recordFeedback, recordTranscript, seekerView, templateAnalysis,
} from "./journey";
import { explainTerm } from "./glossary";
import { dynamicVariables, signedUrl, voiceReady } from "./voice";
import { askForMissing, asidesText, missingFields, mergeProfile, settleAskedTwice, recordAside, recordRequest, recordTurn, scriptTurn, statusOf, toSeeker, validId, type Intake, type SeekerFile, type Turn } from "./interview";
import { communityMembers, getSeeker, mentorLoad, putSeeker, storeKind } from "./store";
import { years } from "./text";
import { jobFit } from "./workstyle";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// Javi's community prototype is plain static files in ../community; /comunidad/ serves them.
const communityDir = path.resolve(here, "../../community");
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png" };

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
// depends on the database. Opted-out people are left out; the list is cached and refreshed in the background.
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
const sectors = [...new Set(kit.flatMap((m) => m.stages.map((s) => s.area)))].filter(Boolean).sort();
// A mentor gets at most this many requests waiting for an answer at once, from all seekers together.
const MENTOR_OPEN_CAP = 3;
// The demo shows the mentor's signed link in the seeker's chat so one person can play both sides.
// Only for demo accounts, or everyone with DEMO_MENTOR_LINK=1: otherwise a seeker could answer as the mentor.
const demoMentorLink = (seekerId: string) => seekerId.startsWith("demo-") || process.env.DEMO_MENTOR_LINK === "1";
/** The pool with each mentor's live load from the Routes requests: an opted-out or full mentor is skipped by the matcher. */
async function livePool() {
  const load = await mentorLoad();
  return (await mentorPool()).map((m) => {
    const l = load.get(m.id);
    return l ? { ...m, optedOut: m.optedOut || l.optedOut, requestsThisMonth: (m.requestsThisMonth ?? 0) + l.open, capPerMonth: Math.min(m.capPerMonth ?? MENTOR_OPEN_CAP, MENTOR_OPEN_CAP) } : m;
  });
}
const googleClientId = process.env.GOOGLE_CLIENT_ID ?? "";
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

// With Google sign-in configured, demo accounts would let anyone mint a session and spend credits.
const demoAllowed = () => !googleClientId || process.env.ALLOW_DEMO === "1";

class BadRequest extends Error {}
/** The pool database for the call routes; without it (kit only) there are no calls: a 400, not a 500. */
const meetingsDb = () => {
  if (!process.env.DATABASE_URL || process.env.POOL_DISABLED === "1") throw new BadRequest("no calls without the database");
  return sharedDb();
};
class Unauthorized extends Error {}

// Routes that act on the signed-in seeker's record: the seeker id comes from the session token.
// Journey routes check their own input (journey.ts throws JourneyError -> 400).
const JOURNEY_ROUTES = [
  "/api/request/swapped", "/api/meeting/met", "/api/meeting/feedback", "/api/meeting/transcript", "/api/meeting/analyze",
  "/api/community/join", "/api/community/post", "/api/community",
];
const MEETING_ROUTES = ["/api/meetings", "/api/meetings/prep", "/api/meetings/feedback"];
const SEEKER_ROUTES = ["/api/seeker", "/api/turn", "/api/voice/start", "/api/voice/turns", "/api/request", ...JOURNEY_ROUTES, ...MEETING_ROUTES];
const turnsOk = (h: unknown, max: number) =>
  Array.isArray(h) && h.length <= max && h.every((t: any) => (t?.role === "agent" || t?.role === "seeker") && typeof t.text === "string" && t.text.length <= 2000);

function check(b: any, path: string) {
  if (path.startsWith("/api/auth/") || path.startsWith("/api/mentor/")) return; // those modules check their own input
  if (SEEKER_ROUTES.includes(path)) {
    if (!validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  }
  if (path === "/api/seeker" || path === "/api/voice/start") return;
  // The pool calls of the React web (S1-S3): pool/src/meetings.ts.
  if (MEETING_ROUTES.includes(path)) {
    if (path !== "/api/meetings" && (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 191)) throw new BadRequest("requestId is required");
    return;
  }
  if (JOURNEY_ROUTES.includes(path)) {
    if (path.startsWith("/api/request/") || path.startsWith("/api/meeting/")) {
      if (typeof b.mentorId !== "string" || !b.mentorId || b.mentorId.length > 191) throw new BadRequest("mentorId is required");
    }
    if (path === "/api/meeting/feedback" && !turnsOk(b.history, 40)) throw new BadRequest("history must be a list of up to 40 {role, text} turns");
    if (path === "/api/meeting/transcript" && typeof b.transcript !== "string") throw new BadRequest("transcript must be text");
    if (path === "/api/community/join" && (typeof b.name !== "string" || (b.post !== undefined && typeof b.post !== "string"))) throw new BadRequest("name is required");
    if (path === "/api/community/post" && (typeof b.text !== "string" || typeof b.kind !== "string")) throw new BadRequest("kind and text are required");
    return;
  }
  if (path === "/api/ask") {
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
    const h = b?.history;
    const max = path === "/api/turn" ? 120 : 300; // spoken turns are shorter and more frequent
    if (!Array.isArray(h) || h.length > max || !h.every((t: any) => (t?.role === "agent" || t?.role === "seeker") && typeof t.text === "string" && t.text.length <= 2000))
      throw new BadRequest(`history must be a list of up to ${max} {role, text} turns`);
  } else {
    if (!b?.intake || typeof b.intake !== "object") throw new BadRequest("intake is required");
    const drafts = path === "/api/draft" || path === "/api/request";
    if (path === "/api/request" && (typeof b.question !== "string" || !b.question.trim() || b.question.length > 500)) throw new BadRequest("question (1-500 chars) is required");
    if ((path === "/api/mentors" || drafts) && typeof b.destination !== "string") throw new BadRequest("destination is required");
    // Whether the mentor exists is checked by the route, against the pool or the kit (async).
    if (drafts && (typeof b.mentorId !== "string" || !b.mentorId || b.mentorId.length > 191)) throw new BadRequest("mentorId is required");
    if (path === "/api/mentors" || drafts) {
      const i = b.intake;
      const strings = ["currentRole", "sector", "education", "city", "likes", "dislikes", "motivation", "worries", "constraints", "destinationHint", "question"];
      if (strings.some((k) => i[k] !== undefined && typeof i[k] !== "string")) throw new BadRequest("intake fields must be text");
      if ((i.insights !== undefined && !Array.isArray(i.insights)) || (i.avoidSectors !== undefined && !Array.isArray(i.avoidSectors))) throw new BadRequest("intake lists must be lists");
      if (b.bridge !== undefined && b.bridge !== null && typeof b.bridge !== "string") throw new BadRequest("bridge must be text");
    }
  }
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

function send(res: http.ServerResponse, status: number, data: unknown, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(data) : (data as string));
}

async function draft({ intake, destination, bridge, mentorId, reasons }: any): Promise<IntroDraft> {
  const seeker = toSeeker(intake);
  const mentor = await findMentor(mentorId);
  if (!mentor) throw new BadRequest("this mentor is no longer available");
  const match = scoreMentor(seeker, mentor, { destination, bridge });
  if (!match) throw new BadRequest("this mentor does not match this destination");
  const who = { role: intake.currentRole || seeker.origin.title || seeker.origin.area || "someone who wants to change jobs", city: intake.city || undefined, destination };
  const why = groundedReasons(mentor, reasons, match.reasons);
  let text = templateWhy(match, destination, who.role);
  let by: "claude" | "template" = "template";
  if (hasKey) {
    try { text = await draftIntroWhy(introPayload({ ...who, motivation: String(intake.motivation ?? "") }, mentor, match, why)); by = "claude"; }
    catch (err) { console.warn(`[caminos] intro draft via Claude failed, using the template: ${(err as Error).message}`); }
  }
  // The greeting carries only a name the seeker may see (kit or a mentor who signed up); otherwise none.
  const shown = await firstNameOf(mentorId);
  return composeIntro(shown === NEUTRAL_NAME ? "" : shown, who, text, String(intake.question ?? ""), by);
}

const routes: Record<string, (b: any) => Promise<unknown>> = {
  // Sign-in: Google (the ID token is checked with Google) or demo. Both return a session token.
  "/api/auth/google": async ({ credential }) => {
    let account;
    try { account = await verifyGoogleToken(credential, googleClientId); }
    catch (err) { throw new Unauthorized((err as Error).message); }
    return { token: issueSession(account.seekerId), account };
  },
  "/api/auth/demo": async ({ demoId }) => {
    // With Google sign-in configured, demo accounts would let anyone mint a session and spend credits.
    if (!demoAllowed()) throw new Unauthorized("demo sign-in is off");
    const account = demoAccount(demoId);
    return { token: issueSession(account.seekerId), account };
  },

  // Earlier sessions and the profile they built, so the page can greet a returning seeker.
  "/api/seeker": async ({ seekerId }: { seekerId: string }) => {
    const f = await getSeeker(seekerId);
    return { voice: voiceReady(), profile: f.profile, complete: missingFields(f.profile).length === 0, ...journeyView(f), sessions: f.sessions.map((s) => ({ id: s.id, startedAt: s.startedAt, turns: s.turns.length, done: s.done })) };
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
    if (hasKey) {
      try {
        // What the agent still has to find out (the model sees it so it does not finish early).
        const soFar = f.sessions.some((s) => s.id === sessionId) ? f.profile : prior; // saved after the previous turn
        r = await interviewTurn(history, sectors, { profile: prior, sessions: earlier.length, lastSeen: earlier.at(-1)?.updatedAt.slice(0, 10), asides: asidesText(f), missing: missingFields(soFar) }, !!end);
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] interview via Claude failed, using the script: ${(err as Error).message}`);
      }
    }
    r ??= scriptTurn(history, sectors, prior, !!end);
    const turns: Turn[] = [...history, { role: "agent", text: r.reply }];
    // Merge over the profile from before this session, so a field the model leaves empty keeps its value.
    const profile = settleAskedTwice(mergeProfile(prior, r.intake), history);
    // Nothing else opens until the agent has the whole profile: a goodbye before that becomes the next question.
    const missing = missingFields(profile);
    if (r.done && missing.length && !end) {
      r = { ...r, done: false, reply: "Before I look for people for you, one more thing. " + askForMissing(profile) };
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
    return { ready: true, signedUrl: await signedUrl(), dynamicVariables: dynamicVariables(await getSeeker(seekerId)) };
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
        profile = mergeProfile(prior, await extractProfile(history, sectors, prior, asidesText(f)));
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] profile extraction failed: ${(err as Error).message}`);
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
  "/api/ask": async ({ question, history = [], intake, routes = [], seekerId, sessionId }) => {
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
        console.warn(`[caminos] guide via Claude failed, using the glossary: ${(err as Error).message}`);
      }
    }
    const known = explainTerm(question);
    if (f && known) await putSeeker(recordAside(f, sessionId, question.trim(), known));
    return {
      answer: known ?? "Right now I can only explain the jobs and acronyms that appear in the routes (BDR, SDR, Account executive, Product owner, KYC...). Try tapping one.",
      mode: "glossary",
    };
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

  "/api/mentors": async ({ intake, destination, bridge, claude }) => {
    const ms = await matchMentors(toSeeker(intake), await livePool(), { destination, bridge, useClaude: !!claude && hasKey, limit: 5 });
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

  // Intro email to one mentor, as a draft in the chat. The seeker's question goes in verbatim.
  "/api/draft": async (b) => draft(b),

  // The seeker confirms the draft: the request is saved on their record (one per mentor, capped).
  // Nothing is sent in this MVP.
  "/api/request": async (b) => {
    let f = await getSeeker(b.seekerId);
    if (missingFields(f.profile).length) throw new BadRequest("finish your conversation with the agent first");
    const live = (await livePool()).find((m) => m.id === b.mentorId);
    if (!live) throw new BadRequest("this mentor is no longer available");
    const mine = f.requests?.some((r) => r.mentorId === b.mentorId);
    if (!mine && (live.optedOut || (live.requestsThisMonth ?? 0) >= (live.capPerMonth ?? MENTOR_OPEN_CAP)))
      throw new BadRequest("this person can't take more requests right now; ask someone else");
    const d = await draft({ ...b, intake: { ...b.intake, question: b.question } });
    try {
      const reasons = groundedReasons(live, b.reasons, []).map((r) => r.text);
      f = recordRequest(f, { mentorId: b.mentorId, firstName: d.to || "your mentor" /* pool mentor without a public name */, destination: b.destination, bridge: b.bridge || undefined, question: d.question, subject: d.subject, email: introText(d), reasons });
    } catch (err) {
      if (err instanceof RangeError) throw new BadRequest(err.message);
      throw err;
    }
    await putSeeker(f);
    return journeyView(f);
  },

  // ---- the journey after the request ----
  "/api/request/swapped": async ({ seekerId, mentorId }) => {
    const f = markSwapped(await getSeeker(seekerId), mentorId);
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/meeting/met": async ({ seekerId, mentorId }) => {
    const f = markMet(await getSeeker(seekerId), mentorId);
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/meeting/feedback": async ({ seekerId, mentorId, history, end }: { seekerId: string; mentorId: string; history: Turn[]; end?: boolean }) => {
    const f = await getSeeker(seekerId);
    const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
    if (!r || statusOf(r) !== "met") throw new BadRequest("tell me first that the chat took place");
    let out: { reply: string; done: boolean } | null = null;
    let mode = "script";
    if (hasKey) {
      const mentor = await findMentor(mentorId);
      const context = [
        `Mentor: ${r.firstName}${mentor ? `, path ${mentor.stages.map((x) => x.title).join(" → ")}` : ""}.`,
        r.reasons?.length ? `Why you matched them: ${r.reasons.join(" | ")}.` : "",
        `The question the person asked them: «${r.question}».`,
        `Transcript added: ${r.meeting?.transcript ? "yes" : "no"}.`,
      ].filter(Boolean).join(" ");
      try { out = await feedbackTurn(history, context, !!end); mode = "claude"; }
      catch (err) { console.warn(`[caminos] feedback via Claude failed, using fixed questions: ${(err as Error).message}`); }
    }
    out ??= feedbackScriptTurn(history, r.firstName, !!end);
    await putSeeker(recordFeedback(f, mentorId, [...history, { role: "agent", text: out.reply }], out.done));
    return { ...out, mode };
  },
  "/api/meeting/transcript": async ({ seekerId, mentorId, transcript }) => {
    const f = recordTranscript(await getSeeker(seekerId), mentorId, transcript);
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/meeting/analyze": async ({ seekerId, mentorId }) => {
    const f = await getSeeker(seekerId);
    const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
    if (!r?.meeting || statusOf(r) !== "met") throw new BadRequest("tell me first that the chat took place");
    const mentorPath = (await findMentor(mentorId))?.stages.map((x) => x.title) ?? [r.destination];
    const goal = f.profile.destinationHint || "";
    let analysis = templateAnalysis(r, goal, mentorPath);
    if (hasKey && r.meeting.feedback.some((t) => t.role === "seeker")) {
      try {
        const out = await analyzeMeeting({
          seeker: { startsAs: f.profile.currentRole, goal: goal || r.destination },
          mentor: { firstName: r.firstName, path: mentorPath },
          reasons: r.reasons ?? [],
          feedback: r.meeting.feedback,
          transcript: r.meeting.transcript,
        });
        analysis = { ...out, by: "claude" };
      } catch (err) { console.warn(`[caminos] meeting analysis via Claude failed, using the plain summary: ${(err as Error).message}`); }
    }
    const saved = recordAnalysis(f, mentorId, analysis);
    await putSeeker(saved);
    return { analysis, ...journeyView(saved) };
  },
  "/api/community/join": async ({ seekerId, name, post, displayName }) => {
    let f = joinCommunity(await getSeeker(seekerId), name, typeof displayName === "string" ? displayName : "");
    if (typeof post === "string" && post.trim()) f = addPost(f, "progress", post); // the first post tells how the first chat went
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/community/post": async ({ seekerId, kind, text }) => {
    const f = addPost(await getSeeker(seekerId), kind, text);
    await putSeeker(f);
    return journeyView(f);
  },
  "/api/community": async ({ seekerId }) => {
    const f = await getSeeker(seekerId);
    if (!f.community) return { feed: null };
    return { feed: communityFeed(await communityMembers(f.community.name), f.community.name, f.id) };
  },

  // ---- the mentor's side (no account: the signed link is the key) ----
  "/api/mentor/view": async ({ t }) => {
    const { f, r } = await mentorRequest(t);
    return { firstName: r.firstName, email: r.email, question: r.question, status: statusOf(r), slot: r.slot ?? null, slots: mentorSlots() };
  },
  "/api/mentor/answer": async ({ t, answer, slot }) => {
    if (!["accept", "decline", "optout"].includes(answer)) throw new BadRequest("answer must be accept, decline or optout");
    const { f, r } = await mentorRequest(t);
    // Re-read right before saving: the seeker may have written meanwhile.
    const saved = answerRequest(await getSeeker(f.id), r.mentorId, answer, slot);
    await putSeeker(saved);
    const now = saved.requests!.find((x) => x.mentorId === r.mentorId)!;
    return { status: statusOf(now), slot: now.slot ?? null };
  },

  // The call after a mentor accepts (pool/src/meetings.ts). Only accepted requests reach the seeker; without
  // the database (kit only, or POOL_DISABLED) there are no requests, so the list is empty.
  "/api/meetings": async ({ seekerId }) => {
    if (!process.env.DATABASE_URL || process.env.POOL_DISABLED === "1") return { meetings: [] };
    let list;
    try { list = await seekerMeetings(await sharedDb(), seekerId); }
    catch (err) { console.warn(`[caminos] meetings unavailable (${(err as { code?: string }).code ?? "error"})`); return { meetings: [] }; }
    const pool = await mentorPool();
    return {
      meetings: await Promise.all(list.map(async ({ requestId, mentorId, meeting: m }) => {
        const now = pool.find((x) => x.id === mentorId)?.stages.at(-1);
        return {
          requestId,
          mentorName: await firstNameOf(mentorId),
          mentorRole: now ? `${now.title}${now.from ? ` desde ${now.from.slice(0, 4)}` : ""}` : "",
          call: m && { when: m.scheduledFor, ...meetingLinks(m), feedbackOpen: feedbackOpen(m), feedbackGiven: !!m.seekerFeedback, prep: m.prep },
        };
      })),
    };
  },
  "/api/meetings/prep": async ({ seekerId, requestId }) => {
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

async function mentorRequest(t: unknown): Promise<{ f: SeekerFile; r: NonNullable<SeekerFile["requests"]>[number] }> {
  const link = readMentorToken(t);
  if (!link) throw new Unauthorized("this link is not valid");
  const f = await getSeeker(link.seekerId);
  const r = (f.requests ?? []).find((x) => x.mentorId === link.mentorId);
  if (!r) throw new Unauthorized("this link is not valid");
  return { f, r };
}

/** What the seeker's page needs about the journey. Declines are never shown, only swapped. */
function journeyView(f: SeekerFile) {
  return {
    // The mentor link would be in the email; in this demo the seeker's page can open it.
    requests: seekerView(f).map((r) => ({ ...r, mentorLink: r.status === "sent" && demoMentorLink(f.id) ? `/mentor?t=${encodeURIComponent(mentorToken(f.id, r.mentorId))}` : undefined })),
    swaps: pendingSwaps(f).map((r) => ({ mentorId: r.mentorId, destination: r.destination, bridge: r.bridge ?? null })),
    asked: (f.requests ?? []).map((r) => r.mentorId),
    community: f.community ?? null,
    posts: f.posts ?? [],
  };
}

http
  .createServer(async (req, res) => {
    try {
      if (await handleMentor(req, res)) return; // the mentor pages, /mentor/... (pool/)
      // The product is Javi's community app with the Routes agent inside: the root leads there (302, so it can change).
      // The React seeker web keeps its own paths (its interview is /entrevista), served by serveApp below.
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html" || req.url?.startsWith("/?"))) {
        res.writeHead(302, { location: "/comunidad/" });
        return res.end();
      }
      if (req.method === "GET" && req.url === "/comunidad") { res.writeHead(301, { location: "/comunidad/" }); return res.end(); }
      if (req.method === "GET" && req.url!.startsWith("/comunidad/")) {
        let rel: string;
        try { rel = decodeURIComponent(req.url!.split("?")[0].slice("/comunidad".length)).replace(/^\/+/, "") || "index.html"; }
        catch { return send(res, 404, { error: "not found" }); }
        const file = path.resolve(communityDir, rel);
        const type = MIME[path.extname(file)];
        if (!file.startsWith(communityDir + path.sep) || !type || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return send(res, 404, { error: "not found" });
        res.writeHead(200, { "content-type": type });
        return res.end(fs.readFileSync(file));
      }
      if (req.method === "GET" && req.url === "/vendor/elevenlabs-client.js") {
        const lib = path.resolve(here, "../node_modules/@elevenlabs/client/dist/lib.iife.js");
        return send(res, 200, fs.readFileSync(lib, "utf8"), "text/javascript; charset=utf-8");
      }
      if (req.method === "GET" && (req.url === "/mentor" || req.url!.startsWith("/mentor?"))) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/mentor.html"), "utf8"), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && req.url === "/api/config") return send(res, 200, { googleClientId, demo: demoAllowed() });
      if (req.method === "GET" && !/^\/(api|mentor)(\/|\?|$)/.test(req.url!) && serveApp(req.url!, res)) return;
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      // The interview is per signed-in seeker: the id comes from the session token, not the body.
      // Every route but sign-in needs a session: the app is public on Railway and the routes spend
      // Claude credits. The seeker id always comes from the session token, never from the body.
      // The mentor's routes carry their own key: the signed link from the intro email.
      if (!req.url!.startsWith("/api/auth/") && !req.url!.startsWith("/api/mentor/")) {
        const seekerId = readSession(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!seekerId) throw new Unauthorized("sign in first");
        // The side guide shares the interview's context only when the page asks for it (it sends a sessionId).
        if (SEEKER_ROUTES.includes(req.url!) || (req.url === "/api/ask" && b.sessionId !== undefined)) b.seekerId = seekerId;
        else delete b.seekerId;
      }
      check(b, req.url!);
      return send(res, 200, await route(b));
    } catch (err) {
      if (err instanceof Unauthorized) return send(res, 401, { error: (err as Error).message });
      if (err instanceof BadRequest || err instanceof SyntaxError || err instanceof JourneyError) return send(res, 400, { error: (err as Error).message });
      console.error(err);
      return send(res, 500, { error: "server error" });
    }
  })
  // Laptops: localhost only (on the venue wifi anyone could otherwise spend our Claude credits).
  // Railway: all interfaces, so its proxy reaches the server (HOST overrides both).
  .listen(PORT, HOST, () => {
    if (process.env.DATABASE_URL) void warmMentors(); // the first seeker should not wait for the pool to load
    console.log(`caminos on http://${HOST}:${PORT} (store: ${storeKind()}; ${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; natural voice ${voiceReady() ? "on" : "off"}; ${googleClientId ? "Google sign-in on" : "no GOOGLE_CLIENT_ID: demo sign-in"})`);
  });
