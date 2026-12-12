// Demo server: npm run dev -> http://localhost:5173
// Serves web/index.html and the JSON routes below. No framework: node:http only.
//   GET  /api/config                                              -> { googleClientId } ("" = demo mode)
//   POST /api/auth/google { credential }                          -> { token, account } (ID token checked with Google)
//   POST /api/auth/demo   { demoId? }                             -> { token, account } (demo mode)
//   /api/seeker and /api/turn need "authorization: Bearer <token>"; the seeker id comes from the token.
//   POST /api/seeker   { seekerId }                              -> profile and earlier sessions
//   POST /api/turn     { seekerId, sessionId, history, end? }    -> next line + revised profile (saved)
//   POST /api/caminos  { intake: Intake }                         -> destinations (itineraries)
//   POST /api/mentors  { intake, destination, bridge?, claude? }  -> mentors with grounded reasons
//   POST /api/ask      { question, history?, intake?, routes? }  -> side guide answer about careers
//   POST /api/voice/start { seekerId }                           -> signed URL for an ElevenLabs voice call
//   POST /api/voice/turns { seekerId, sessionId, history, end? } -> transcript saved + profile extracted
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors } from "./index";
import { appMentors, displayName, handleMentor, warmMentors } from "../../pool/src/index";
import { askGuide, extractProfile, interviewTurn } from "./claude";
import { explainTerm } from "./glossary";
import { dynamicVariables, signedUrl, voiceReady } from "./voice";
import { demoAccount, issueSession, readSession, verifyGoogleToken } from "./auth";
import { loadSeeker, mergeProfile, recordTurn, saveSeeker, scriptTurn, toSeeker, validId, type Intake, type Turn } from "./interview";
import { years } from "./text";
import { jobFit } from "./workstyle";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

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

class BadRequest extends Error {}
class Unauthorized extends Error {}

// Routes that read or write one seeker's interview: they need a session token.
const SEEKER_ROUTES = ["/api/seeker", "/api/turn", "/api/voice/start", "/api/voice/turns"];

function check(b: any, path: string) {
  if (path.startsWith("/api/auth/")) return; // the auth module checks its own input
  if (SEEKER_ROUTES.includes(path)) {
    if (!validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  }
  if (path === "/api/seeker" || path === "/api/voice/start") return;
  if (path === "/api/ask") {
    if (typeof b?.question !== "string" || !b.question.trim() || b.question.length > 500) throw new BadRequest("question (1-500 chars) is required");
    const h = b.history ?? [];
    if (!Array.isArray(h) || h.length > 20 || !h.every((t: any) => (t?.role === "user" || t?.role === "guide") && typeof t.text === "string" && t.text.length <= 3000))
      throw new BadRequest("history must be up to 20 {role, text} turns");
    if (b.routes !== undefined && (!Array.isArray(b.routes) || JSON.stringify(b.routes).length > 20000)) throw new BadRequest("routes too large");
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
    if (path === "/api/mentors" && typeof b.destination !== "string") throw new BadRequest("destination is required");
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
    return { token: issueSession(account.seekerId), account };
  },
  "/api/auth/demo": async ({ demoId }) => {
    const account = demoAccount(demoId);
    return { token: issueSession(account.seekerId), account };
  },

  // Earlier sessions and the profile they built, so the page can greet a returning seeker.
  "/api/seeker": async ({ seekerId }: { seekerId: string }) => {
    const f = loadSeeker(seekerId);
    return { voice: voiceReady(), profile: f.profile, sessions: f.sessions.map((s) => ({ id: s.id, startedAt: s.startedAt, turns: s.turns.length, done: s.done })) };
  },

  // One interview turn. The session is saved after every turn, so nothing is lost if the tab closes.
  "/api/turn": async ({ seekerId, sessionId, history, end }: { seekerId: string; sessionId: string; history: Turn[]; end?: boolean }) => {
    const f = loadSeeker(seekerId);
    const earlier = f.sessions.filter((s) => s.id !== sessionId && s.turns.length > 1);
    // The profile before this session: kept on the first turn of the session, so a re-run of the
    // same session revises from the same starting point.
    const prior = f.sessions.find((s) => s.id === sessionId)?.priorProfile ?? f.profile;
    let r: { reply: string; done: boolean; intake: Intake } | null = null;
    let mode = "script";
    if (hasKey) {
      try {
        r = await interviewTurn(history, sectors, { profile: prior, sessions: earlier.length, lastSeen: earlier.at(-1)?.updatedAt.slice(0, 10) }, !!end);
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] interview via Claude failed, using the script: ${(err as Error).message}`);
      }
    }
    r ??= scriptTurn(history, sectors, prior, !!end);
    const turns: Turn[] = [...history, { role: "agent", text: r.reply }];
    // Merge over the profile from before this session, so a field the model leaves empty keeps its value.
    const profile = mergeProfile(prior, r.intake);
    saveSeeker(recordTurn(f, sessionId, turns, profile, r.done, prior));
    r = { ...r, intake: profile };
    return { ...r, mode, session: earlier.length + 1 };
  },

  // Natural voice (ElevenLabs Agents + Claude). Without ELEVENLABS_* keys the page keeps the
  // browser-voice interview above.
  "/api/voice/start": async ({ seekerId }: { seekerId: string }) => {
    if (!voiceReady()) return { ready: false };
    return { ready: true, signedUrl: await signedUrl(), dynamicVariables: dynamicVariables(loadSeeker(seekerId)) };
  },

  // The voice conversation runs in ElevenLabs; the page sends us the transcript after each agent
  // turn and we extract the profile apart, so the talking never waits for it.
  "/api/voice/turns": async ({ seekerId, sessionId, history, end }: { seekerId: string; sessionId: string; history: Turn[]; end?: boolean }) => {
    const f = loadSeeker(seekerId);
    const prior = f.sessions.find((s) => s.id === sessionId)?.priorProfile ?? f.profile;
    let profile = prior;
    let mode = "sin perfil (falta la key de Claude)";
    if (hasKey && history.some((t) => t.role === "seeker")) {
      try {
        profile = mergeProfile(prior, await extractProfile(history, sectors, prior));
        mode = "claude";
      } catch (err) {
        console.warn(`[caminos] profile extraction failed: ${(err as Error).message}`);
        mode = "error al extraer el perfil";
      }
    }
    saveSeeker(recordTurn(f, sessionId, history, profile, !!end, prior));
    return { intake: profile, mode };
  },

  // Side guide: questions about careers ("¿qué es un BDR?"). Claude with the seeker's profile and
  // the routes on screen as context; without Claude, a small glossary.
  "/api/ask": async ({ question, history = [], intake, routes = [] }) => {
    const p: Partial<Intake> = intake ?? {};
    const context = [
      `Su puesto hoy: ${p.currentRole || "no lo sabemos"}. Le gusta: ${p.likes || "-"}. No le gusta: ${p.dislikes || "-"}.`,
      ...routes.slice(0, 8).map((r: any) => `Destino ${String(r.destination)}: ${(r.paths ?? []).slice(0, 6).map((x: any) => (x.steps ?? []).map(String).join(" → ")).join(" | ")}`),
    ].join("\n");
    if (hasKey) {
      try {
        return { answer: await askGuide(question.trim(), history, context), mode: "claude" };
      } catch (err) {
        console.warn(`[caminos] guide via Claude failed, using the glossary: ${(err as Error).message}`);
      }
    }
    return {
      answer: explainTerm(question) ?? "Ahora mismo solo puedo explicarte los puestos y siglas que salen en las rutas (BDR, SDR, Account executive, Product owner, KYC…). Prueba a pulsar uno.",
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
      yearsSinceArrival: years(m.story.monthsSinceArrival),
      reasons: m.reasons,
      rankedBy: m.rankedBy,
    })));
  },
};

http
  .createServer(async (req, res) => {
    try {
      if (await handleMentor(req, res)) return; // the mentor pages, /mentor/... (pool/)
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/index.html"), "utf8"), "text/html; charset=utf-8");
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
      if (SEEKER_ROUTES.includes(req.url ?? "")) {
        const seekerId = readSession(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!seekerId) throw new Unauthorized("sign in first");
        b.seekerId = seekerId;
      }
      check(b, req.url!);
      return send(res, 200, await route(b));
    } catch (err) {
      if (err instanceof Unauthorized) return send(res, 401, { error: (err as Error).message });
      if (err instanceof BadRequest || err instanceof SyntaxError) return send(res, 400, { error: (err as Error).message });
      console.error(err);
      return send(res, 500, { error: (err as Error).message });
    }
  })
  // Laptops: localhost only (on the venue wifi anyone could otherwise spend our Claude credits).
  // Railway: all interfaces, so its proxy reaches the server (HOST overrides both).
  .listen(PORT, HOST, () => {
    if (process.env.DATABASE_URL) void warmMentors(); // the first seeker should not wait for the pool to load
    console.log(`caminos on http://${HOST}:${PORT} (${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; voz natural ${voiceReady() ? "on" : "off"}; ${googleClientId ? "Google sign-in on" : "no GOOGLE_CLIENT_ID: demo sign-in"})`);
  });
