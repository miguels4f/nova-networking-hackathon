// Demo server: npm run dev -> http://localhost:5173
// Serves web/index.html and the JSON routes below. No framework: node:http only.
//   GET  /comunidad/            -> Javi's community prototype (community/, static, fictional data, no sign-in)
//   GET  /api/config                                              -> { googleClientId } ("" = demo mode)
//   POST /api/auth/google { credential }                          -> { token, account } (ID token checked with Google)
//   POST /api/auth/demo   { demoId? }                             -> { token, account } (demo mode)
//   /api/seeker and /api/turn need "authorization: Bearer <token>"; the seeker id comes from the token.
//   POST /api/seeker   { seekerId }                              -> profile and earlier sessions
//   POST /api/turn     { seekerId, sessionId, history, end? }    -> next line + revised profile (saved)
//   POST /api/caminos  { intake: Intake }                         -> destinations (itineraries)
//   POST /api/mentors  { intake, destination, bridge?, claude? }  -> mentors with grounded reasons
//   POST /api/draft    { destination, bridge?, mentorId } -> { to, subject, top, bottom, by, cited, sig }: the intro
//                      email the agent writes (the seeker writes nothing); nothing is sent. sig signs what the server wrote.
//   POST /api/request  { mentorId, subject, top, bottom, cited, sig } -> { ok: true } | { ok: false, reason: already_asked | seeker_cap | unavailable }
//                      records the request and emails the mentor (400 if the draft was changed); the seeker sees the same on any mail outcome;
//                      { ok: true } with nothing recorded for a kit mentor or without DATABASE_URL (a dry run)
//   POST /api/updates  {}                                         -> [{ requestId, mentorFirstName, slots, proposal, scheduledFor, meetingUrl }]
//                      only requests a mentor accepted (a decline or a pending request never shows); [] without DATABASE_URL
//   POST /api/schedule { requestId, when }                        -> { ok: true, scheduledFor, meetingUrl } | { ok: false, reason: ScheduleError code }
//                      the seeker approves one offered slot; each side gets its own email with the date and the link
//   GET  /mentor/..., /reunion/<token>                            -> mentor pages and the meeting page (pool/, need DATABASE_URL)
//   POST /api/ask      { question, history?, intake?, routes? }  -> side guide answer about careers
//   POST /api/voice/start { seekerId }                           -> signed URL for an ElevenLabs voice call
//   POST /api/voice/turns { seekerId, sessionId, history, end? } -> transcript saved + profile extracted
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors } from "./index";
import { appMentors, displayName, handleMeeting, handleMentor, sharedDb, warmMentors } from "../../pool/src/index";
import { buildDraft } from "./draft";
import { BadRequest, loggable } from "./errors";
import { askGuide, draftIntroWhy, extractProfile, interviewTurn } from "./claude";
import { checkDraft, demoAccount, issueSession, readSession, signDraft, verifyGoogleToken } from "./auth";
import { approveSchedule, introDryRun, requestIntro, seekerUpdatesView } from "./outreach";
import { explainTerm } from "./glossary";
import { dynamicVariables, signedUrl, voiceReady } from "./voice";
import { asidesText, mergeProfile, recordAside, recordTurn, scriptTurn, toSeeker, validId, type Intake, type Turn } from "./interview";
import { getSeeker, putSeeker, storeKind } from "./store";
import { years } from "./text";
import { jobFit } from "./workstyle";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// Javi's community prototype is plain static files in ../community; /comunidad/ serves them.
const communityDir = path.resolve(here, "../../community");
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png" };

const PORT = Number(process.env.PORT ?? 5173);
const HOST = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT ? "0.0.0.0" : "127.0.0.1");
const kit = kitMentors();
// The mentor pool: the team's MySQL through pool/ when DATABASE_URL is set, the kit otherwise. The kit is also the
// fallback when the database is down or the pool is still empty (or POOL_DISABLED=1): the seeker flow never
// depends on the database. Opted-out people are left out; the list is cached and refreshed in the background.
const mentorPool = async () => (process.env.DATABASE_URL ? await appMentors(kit) : kit);
// What a seeker may see as a mentor's first name: a kit id has the survey's fictitious one; pool ids ask the pool.
const NEUTRAL_NAME = "Alguien que hizo este camino";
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
const googleClientId = process.env.GOOGLE_CLIENT_ID ?? "";
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

// Routes that read or write the signed-in seeker's own data: the id comes from the session token.
const SEEKER_ROUTES = ["/api/seeker", "/api/turn", "/api/voice/start", "/api/voice/turns"];

class Unauthorized extends Error {}

function check(b: any, path: string) {
  if (path.startsWith("/api/auth/")) return; // the auth module checks its own input
  if (SEEKER_ROUTES.includes(path) || path === "/api/draft" || path === "/api/request" || path === "/api/updates" || path === "/api/schedule") {
    if (!validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  }
  if (path === "/api/seeker" || path === "/api/voice/start" || path === "/api/updates") return;
  if (path === "/api/request") {
    const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
    const cited = b.cited;
    if (!text(b.mentorId, 191) || !text(b.subject, 200) || !text(b.top, 5000) || !text(b.bottom, 5000) || !text(b.sig, 200)) throw new BadRequest("mentorId, subject, top, bottom and sig are required text");
    if (!Array.isArray(cited) || cited.length > 3 || !cited.every((c: any) => c && typeof c === "object" && text(c.text, 1000) && text(c.field, 100) && typeof c.value === "string" && c.value.length <= 3000))
      throw new BadRequest("cited must be up to 3 {text, field, value} reasons");
    return;
  }
  if (path === "/api/schedule") {
    if (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 191) throw new BadRequest("requestId is required");
    if (typeof b.when !== "string" || !b.when || b.when.length > 40) throw new BadRequest("when is required");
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
    // /api/draft reads the profile from the seeker's stored file: it takes no intake from the page.
    if (path !== "/api/draft" && (!b?.intake || typeof b.intake !== "object")) throw new BadRequest("intake is required");
    if ((path === "/api/mentors" || path === "/api/draft") && typeof b.destination !== "string") throw new BadRequest("destination is required");
    // Whether the mentor exists is checked by the route, against the pool or the kit (async).
    if (path === "/api/draft" && (typeof b.mentorId !== "string" || !b.mentorId || b.mentorId.length > 191)) throw new BadRequest("mentorId is required");
    if (path === "/api/mentors") {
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

const routes: Record<string, (b: any) => Promise<unknown>> = {
  // Sign-in: Google (the ID token is checked with Google) or demo. Both return a session token.
  "/api/auth/google": async ({ credential }) => {
    let account;
    try { account = await verifyGoogleToken(credential, googleClientId); }
    catch (err) { throw new Unauthorized((err as Error).message); }
    const { givenName, ...shown } = account;
    // The address and first name are kept in the seeker's file, only to email them the call's date (best effort: sign-in never waits on it).
    const firstName = givenName || account.name.trim().split(/\s+/)[0] || "";
    if (account.email) {
      try {
        const f = await getSeeker(account.seekerId);
        if (f.contact?.email !== account.email || f.contact.firstName !== firstName) await putSeeker({ ...f, contact: { email: account.email, firstName } });
      } catch (err) {
        console.warn(`[caminos] could not store the seeker's contact: ${(err as { code?: string }).code ?? "error"}`);
      }
    }
    return { token: issueSession(account.seekerId), account: shown };
  },
  "/api/auth/demo": async ({ demoId }) => {
    // With Google sign-in configured, demo accounts would let anyone mint a session and spend credits.
    if (googleClientId && process.env.ALLOW_DEMO !== "1") throw new Unauthorized("demo sign-in is off");
    const account = demoAccount(demoId);
    return { token: issueSession(account.seekerId), account }; // a demo account stores no contact
  },

  // Earlier sessions and the profile they built, so the page can greet a returning seeker.
  "/api/seeker": async ({ seekerId }: { seekerId: string }) => {
    const f = await getSeeker(seekerId);
    return { voice: voiceReady(), profile: f.profile, sessions: f.sessions.map((s) => ({ id: s.id, startedAt: s.startedAt, turns: s.turns.length, done: s.done })) };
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
        r = await interviewTurn(history, sectors, { profile: prior, sessions: earlier.length, lastSeen: earlier.at(-1)?.updatedAt.slice(0, 10), asides: asidesText(f) }, !!end);
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] interview via Claude failed, using the script: ${(err as Error).message}`);
      }
    }
    r ??= scriptTurn(history, sectors, prior, !!end);
    const turns: Turn[] = [...history, { role: "agent", text: r.reply }];
    // Merge over the profile from before this session, so a field the model leaves empty keeps its value.
    const profile = mergeProfile(prior, r.intake);
    await putSeeker(recordTurn(f, sessionId, turns, profile, r.done, prior));
    r = { ...r, intake: profile };
    return { ...r, mode, session: earlier.length + 1 };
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
    let mode = "sin perfil (falta la key de Claude)";
    if (hasKey && history.some((t) => t.role === "seeker")) {
      try {
        profile = mergeProfile(prior, await extractProfile(history, sectors, prior, asidesText(f)));
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] profile extraction failed: ${(err as Error).message}`);
        mode = "error al extraer el perfil";
      }
    }
    await putSeeker(recordTurn(f, sessionId, history, profile, !!end, prior));
    return { intake: profile, mode };
  },

  // Side guide: questions about careers ("¿qué es un BDR?"). Claude with the seeker's profile and
  // the routes on screen as context; without Claude, a small glossary.
  // Same agent as the interview: with a seekerId it reads the interview so far and earlier
  // side-panel questions from the seeker's file, and saves this exchange there for the interview.
  "/api/ask": async ({ question, history = [], intake, routes = [], seekerId, sessionId }) => {
    const f = seekerId ? await getSeeker(seekerId) : null;
    const p: Partial<Intake> = f && f.sessions.length ? f.profile : (intake ?? {});
    const talk = f?.sessions.find((x) => x.id === sessionId)?.turns ?? f?.sessions.at(-1)?.turns ?? [];
    if (f) history = (f.asides ?? []).slice(-10).flatMap((x) => [{ role: "user", text: x.q }, { role: "guide", text: x.a }]);
    const context = [
      `Perfil: ${JSON.stringify({ hoy: p.currentRole, leGusta: p.likes, noLeGusta: p.dislikes, quiereCambiar: p.motivation, leFrena: p.worries, ideas: p.insights })}`,
      talk.length ? `Vuestra entrevista (últimos turnos):\n${talk.slice(-16).map((t) => `${t.role === "agent" ? "Tú" : "Persona"}: ${t.text}`).join("\n")}` : "Todavía no habéis hecho la entrevista.",
      ...routes.slice(0, 8).map((r: any) => `Destino ${String(r.destination)}: ${(r.paths ?? []).slice(0, 6).map((x: any) => (x.steps ?? []).map(String).join(" → ")).join(" | ")}`),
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
      answer: known ?? "Ahora mismo solo puedo explicarte los puestos y siglas que salen en las rutas (BDR, SDR, Account executive, Product owner, KYC…). Prueba a pulsar uno.",
      mode: "glosario",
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
            start: { role: "mismo puesto que tú", family: `también ${st.originFamily}`, area: "mismo sector, otro puesto", education: "mismos estudios" }[st.originMatch],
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
  "/api/draft": async ({ seekerId, destination, bridge, mentorId }) => {
    const d = await buildDraft(
      { seekerId, destination, bridge, mentorId },
      {
        getSeeker,
        mentors: mentorPool,
        // The greeting carries only a name the seeker may see (kit or a mentor who signed up); otherwise none.
        shownName: async (id) => { const n = await firstNameOf(id); return n === NEUTRAL_NAME ? "" : n; },
        claude: hasKey ? draftIntroWhy : null,
        log: console.warn,
      },
    );
    return { ...d, sig: signDraft([seekerId, mentorId, d.subject, d.top, d.bottom, JSON.stringify(d.cited)]) };
  },

  // The seeker pressed "Enviar": record the request and email the mentor. The answer is the same whether the mail went or not.
  "/api/request": async ({ seekerId, mentorId, subject, top, bottom, cited, sig }) => {
    if (!checkDraft([seekerId, mentorId, subject, top, bottom, JSON.stringify(cited)], sig)) throw new BadRequest("the draft changed, ask for it again");
    // Nothing to record (no database, or a kit mentor): the demo must not dead-end on it, so it answers ok like a request that went.
    if (introDryRun({ mentorId, hasDatabase: !!process.env.DATABASE_URL, kitIds })) return { ok: true };
    return requestIntro(await sharedDb(), { seekerId, mentorId, subject, top, bottom, cited });
  },

  // What the seeker may hear: the mentors who accepted, with the slots they offered. Nothing about the rest.
  "/api/updates": async ({ seekerId }) => (process.env.DATABASE_URL ? seekerUpdatesView(await sharedDb(), seekerId) : []),

  // The seeker approves one of the offered slots: each side gets its own email with the date and the link to the meeting page.
  "/api/schedule": async ({ seekerId, requestId, when }) => {
    if (!process.env.DATABASE_URL) return { ok: false, reason: "unavailable" };
    const seekerContact = (await getSeeker(seekerId)).contact;
    return approveSchedule(await sharedDb(), { seekerId, requestId, when, seekerContact });
  },
};

http
  .createServer(async (req, res) => {
    try {
      if (await handleMentor(req, res)) return; // the mentor pages, /mentor/... (pool/)
      if (await handleMeeting(req, res)) return; // the meeting page, /reunion/<token> (pool/)
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/index.html"), "utf8"), "text/html; charset=utf-8");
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
      if (req.method === "GET" && req.url === "/api/config") return send(res, 200, { googleClientId });
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      // The interview is per signed-in seeker: the id comes from the session token, not the body.
      // Every route but sign-in needs a session: the app is public on Railway and the routes spend
      // Claude credits. The seeker id always comes from the session token, never from the body.
      if (!req.url!.startsWith("/api/auth/")) {
        const seekerId = readSession(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!seekerId) throw new Unauthorized("sign in first");
        const seekerRoutes = [...SEEKER_ROUTES, "/api/draft", "/api/request", "/api/updates", "/api/schedule"];
        // The side guide shares the interview's context only when the page asks for it (it sends a sessionId).
        if (seekerRoutes.includes(req.url!) || (req.url === "/api/ask" && b.sessionId !== undefined)) b.seekerId = seekerId;
        else delete b.seekerId;
      }
      check(b, req.url!);
      return send(res, 200, await route(b));
    } catch (err) {
      if (err instanceof Unauthorized) return send(res, 401, { error: (err as Error).message });
      if (err instanceof BadRequest || err instanceof SyntaxError) return send(res, 400, { error: (err as Error).message });
      console.error(loggable(err)); // a database error is reduced to its code: its SQL and message can hold names and addresses
      return send(res, 500, { error: "server error" });
    }
  })
  // Laptops: localhost only (on the venue wifi anyone could otherwise spend our Claude credits).
  // Railway: all interfaces, so its proxy reaches the server (HOST overrides both).
  .listen(PORT, HOST, () => {
    if (process.env.DATABASE_URL) void warmMentors(); // the first seeker should not wait for the pool to load
    console.log(`caminos on http://${HOST}:${PORT} (store: ${storeKind()}; ${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; voz natural ${voiceReady() ? "on" : "off"}; ${googleClientId ? "Google sign-in on" : "no GOOGLE_CLIENT_ID: demo sign-in"})`);
  });
