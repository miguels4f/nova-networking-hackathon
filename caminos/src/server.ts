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
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors } from "./index";
import { interviewTurn } from "./claude";
import { demoAccount, issueSession, readSession, verifyGoogleToken } from "./auth";
import { loadSeeker, mergeProfile, recordTurn, saveSeeker, scriptTurn, toSeeker, validId, type Intake, type Turn } from "./interview";
import { years } from "./text";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 5173);
const pool = kitMentors();
const sectors = [...new Set(pool.flatMap((m) => m.stages.map((s) => s.area)))].filter(Boolean).sort();
const googleClientId = process.env.GOOGLE_CLIENT_ID ?? "";
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

class BadRequest extends Error {}
class Unauthorized extends Error {}

function check(b: any, path: string) {
  if (path.startsWith("/api/auth/")) return; // the auth module checks its own input
  if (path === "/api/seeker" || path === "/api/turn") {
    if (!validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  }
  if (path === "/api/seeker") return;
  if (path === "/api/turn") {
    if (!validId(b?.sessionId)) throw new BadRequest("sessionId is required");
    const h = b?.history;
    if (!Array.isArray(h) || h.length > 120 || !h.every((t: any) => (t?.role === "agent" || t?.role === "seeker") && typeof t.text === "string" && t.text.length <= 2000))
      throw new BadRequest("history must be a list of up to 120 {role, text} turns");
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
    return { profile: f.profile, sessions: f.sessions.map((s) => ({ id: s.id, startedAt: s.startedAt, turns: s.turns.length, done: s.done })) };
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

  "/api/caminos": async ({ intake }: { intake: Intake }) => {
    const its = discover(toSeeker(intake), pool);
    return its.slice(0, 6).map((it) => ({
      destination: it.destination,
      count: it.count,
      base: it.base,
      bridge: it.bridge,
      directJumps: it.directJumps,
      medianYearsToMove: it.medianYearsToMove,
      recentCount: it.recentCount,
      currentTitles: it.currentTitles.slice(0, 4),
      companyKinds: it.companyKinds,
    }));
  },

  "/api/mentors": async ({ intake, destination, bridge, claude }) => {
    const ms = await matchMentors(toSeeker(intake), pool, { destination, bridge, useClaude: !!claude && hasKey, limit: 5 });
    return ms.map((m) => ({
      id: m.mentorId,
      firstName: kitProfile(m.mentorId).firstName, // invented name from the synthetic kit
      path: [m.story.origin, ...m.story.bridges, m.story.current].map((s) => s.title),
      yearsSinceArrival: years(m.story.monthsSinceArrival),
      reasons: m.reasons,
      rankedBy: m.rankedBy,
    }));
  },
};

http
  .createServer(async (req, res) => {
    try {
      if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
        return send(res, 200, fs.readFileSync(path.resolve(here, "../web/index.html"), "utf8"), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && req.url === "/api/config") return send(res, 200, { googleClientId });
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      // The interview is per signed-in seeker: the id comes from the session token, not the body.
      if (req.url === "/api/seeker" || req.url === "/api/turn") {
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
  // Localhost only: on the venue wifi anyone could otherwise spend our Claude credits.
  .listen(PORT, "127.0.0.1", () => console.log(`caminos demo on http://localhost:${PORT} (${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; ${googleClientId ? "Google sign-in on" : "no GOOGLE_CLIENT_ID: demo sign-in"})`));
