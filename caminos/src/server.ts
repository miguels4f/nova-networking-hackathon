// Demo server: npm run dev -> http://localhost:5173
// Serves web/index.html and three JSON routes. No framework: node:http only.
//   POST /api/turn     { history: Turn[] }                       -> next question + profile so far
//   POST /api/caminos  { intake: Intake }                         -> destinations (itineraries)
//   POST /api/mentors  { intake, destination, bridge?, claude? }  -> mentors with grounded reasons
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discover, kitMentors, kitProfile, matchMentors } from "./index";
import { interviewTurn } from "./claude";
import { scriptTurn, toSeeker, type Intake, type Turn } from "./interview";
import { years } from "./text";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 5173);
const pool = kitMentors();
const sectors = [...new Set(pool.flatMap((m) => m.stages.map((s) => s.area)))].filter(Boolean).sort();
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

class BadRequest extends Error {}

function check(b: any, path: string) {
  if (path === "/api/turn") {
    const h = b?.history;
    if (!Array.isArray(h) || h.length > 30 || !h.every((t: any) => (t?.role === "agent" || t?.role === "seeker") && typeof t.text === "string"))
      throw new BadRequest("history must be a list of up to 30 {role, text} turns");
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
  return raw ? JSON.parse(raw) : {};
}

function send(res: http.ServerResponse, status: number, data: unknown, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(data) : (data as string));
}

const routes: Record<string, (b: any) => Promise<unknown>> = {
  "/api/turn": async ({ history }: { history: Turn[] }) => {
    if (hasKey) {
      try {
        return { ...(await interviewTurn(history, sectors)), mode: "claude" };
      } catch (err) {
        console.warn(`[caminos] interview via Claude failed, using the script: ${(err as Error).message}`);
      }
    }
    return { ...scriptTurn(history, sectors), mode: "script" };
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
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      check(b, req.url!);
      return send(res, 200, await route(b));
    } catch (err) {
      if (err instanceof BadRequest || err instanceof SyntaxError) return send(res, 400, { error: (err as Error).message });
      console.error(err);
      return send(res, 500, { error: (err as Error).message });
    }
  })
  // Localhost only: on the venue wifi anyone could otherwise spend our Claude credits.
  .listen(PORT, "127.0.0.1", () => console.log(`caminos demo on http://localhost:${PORT} (${hasKey ? "Claude on" : "no API key: fixed script, rules order"})`));
