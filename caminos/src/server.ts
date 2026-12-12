// Demo server: npm run dev -> http://localhost:5173
// Serves web/index.html and three JSON routes. No framework: node:http only.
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
import { remoteCommunity, remoteProfile } from "./communityRemote";
import { demoAccount, issueSession, readSession } from "./auth";
import { addPost, joinCommunity, communityFeed, communityKey, JourneyError } from "./journey";
import { getSeeker, putSeeker, communityMembers } from "./store";
import { recommendMember, askCommunity, matchCommunityQuestion, askGuide, claudeFailure, extractProfile, interviewTurn } from "./claude";
import { explainTerm } from "./glossary";
import { dynamicVariables, signedUrl, voiceReady } from "./voice";
import { loadSeeker, mergeProfile, recordTurn, saveSeeker, scriptTurn, toSeeker, validId, type Intake, type Turn } from "./interview";
import { years } from "./text";
import { jobFit } from "./workstyle";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 5173);
const pool = kitMentors();
const sectors = [...new Set(pool.flatMap((m) => m.stages.map((s) => s.area)))].filter(Boolean).sort();
const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

class BadRequest extends Error {}

function check(b: any, path: string) {
  if (["/api/seeker", "/api/turn", "/api/voice/start", "/api/voice/turns"].includes(path)) {
    if (!validId(b?.seekerId)) throw new BadRequest("seekerId is required");
  }
  if (path === "/api/seeker" || path === "/api/voice/start") return;
  if (path === "/api/auth/demo" || path === "/api/community") return;
  if (path === "/api/community/join" || path === "/api/community/post") {
    if (path.endsWith("/join") ? typeof b?.name !== "string" : typeof b?.text !== "string") throw new BadRequest("Invalid community request");
    return;
  }
  if (path === "/api/community/recommend") {
    const {context,candidates}=b;
    const valid=(v:unknown)=>typeof v==="string" && v.length<=600;
    if (!context || typeof context.helping!=="boolean" ||
        ![context.role,context.goal,context.question,context.community].every(valid) ||
        !Array.isArray(candidates) || !candidates.length || candidates.length>12 ||
        !candidates.every(c=>Number.isInteger(c?.id) && c.id>=0 && [c.role,c.topic,c.story].every(valid)))
      throw new BadRequest("Invalid recommendation context");
    return;
  }
  if (path === "/api/community/match") {
    if (typeof b?.question !== "string" || !b.question.trim() || b.question.length > 240 ||
        !Array.isArray(b.titles) || !b.titles.length || b.titles.length > 20 ||
        b.titles.some((s: unknown) => typeof s !== "string" || s.length > 240)) throw new BadRequest("Invalid community questions");
    return;
  }
  if (path === "/api/ask") {
    if (typeof b?.question !== "string" || !b.question.trim() || b.question.length > 500) throw new BadRequest("question (1-500 chars) is required");
    const h = b.history ?? [];
    if (!Array.isArray(h) || h.length > 20 || !h.every((t: any) => (t?.role === "user" || t?.role === "guide") && typeof t.text === "string" && t.text.length <= 3000))
      throw new BadRequest("history must be up to 20 {role, text} turns");
    // The whole roster of a community (about 60 short public profiles) fits well under this.
    if (b.community !== undefined && (typeof b.community !== "string" || b.community.length > 40000)) throw new BadRequest("Invalid community context");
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
  return raw ? JSON.parse(raw) : {};
}

function send(res: http.ServerResponse, status: number, data: unknown, type = "application/json") {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(data) : (data as string));
}

const routes: Record<string, (b: any) => Promise<unknown>> = {
  "/api/auth/demo": async ({demoId}) => {
    const account = demoAccount(demoId);
    return {account, token:issueSession(account.seekerId)};
  },
  "/api/community/join": async ({seekerId,name,displayName}) => {
    const f = await getSeeker(seekerId);
    if (f.community && communityKey(f.community.name) !== communityKey(name)) throw new JourneyError("Already in another community");
    if (!f.community) await putSeeker(joinCommunity(f,name,typeof displayName==="string"?displayName:""));
    return {ok:true};
  },
  "/api/community/post": async ({seekerId,kind,text}) => {
    await putSeeker(addPost(await getSeeker(seekerId),kind,text));
    return {ok:true};
  },
  "/api/community": async ({seekerId}) => {
    const f = await getSeeker(seekerId);
    if (!f.community) return {feed:null};
    const name = f.community.name;
    return {feed:communityFeed(await communityMembers(name),name,seekerId)};
  },
  "/api/community/recommend": async ({seekerId,context,candidates}) => {
    if (!hasKey) return {id:null};
    const {role,goal,question,community,helping}=context;
    let profile:Partial<Intake> = {};
    if (!helping) {
      try {
        const saved = process.env.ROUTES_RAILWAY==="1"
          ? await remoteProfile(seekerId) : (await getSeeker(seekerId)).profile;
        const {currentRole,destinationHint,question:initialQuestion,likes,motivation,constraints}=saved;
        profile={currentRole,destinationHint,question:initialQuestion,likes,motivation,constraints};
      } catch { /* The demo can use its existing local role and goal. */ }
    }
    // A real intake takes precedence over the demo's default task. A newer
    // community question can narrow the options again.
    const hasIntake = !!(profile.question || profile.destinationHint || profile.motivation);
    const direct = candidates.filter((c:{direct?:boolean})=>c.direct===true);
    const options = direct.length && (question || !hasIntake) ? direct : candidates;
    if (options.length===1) return {id:options[0].id};
    const roster=options.map(({id,role,topic,story}:any)=>({id,role,topic,story}));
    try {
      return {id:await recommendMember({role:profile.currentRole || role,goal:profile.destinationHint || goal,question:question || profile.question,community,helping,profile},roster)};
    } catch (err) {
      console.warn(`[community] recommendation unavailable: ${claudeFailure(err)}`);
      return {id:null};
    }
  },
  "/api/community/match": async ({question, titles}) => {
    if (!hasKey) return {index: null};
    try { return {index: await matchCommunityQuestion(question, titles)}; }
    catch (err) {
      console.warn(`[community] question matching unavailable: ${claudeFailure(err)}`);
      return {index: null};
    }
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
  "/api/ask": async ({ question, history = [], intake, routes = [], community }) => {
    if (community !== undefined) {
      if (!hasKey) return {mode:"offline"};
      // {answer, action}: the text and the one button the phone may show under it.
      try { return {mode:"claude",...(await askCommunity(question.trim(),history,community))}; }
      catch (err) {
        console.warn(`[community] Routes agent unavailable: ${claudeFailure(err)}`);
        return {mode:"offline"};
      }
    }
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
    const its = discover(seeker, pool);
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
      fit: it.fit,
      // One line per person: same start as the seeker, their own steps and where they are today.
      paths: it.stories
        .map((st) => {
          // Every job from the shared starting point to today, in order (repeats collapsed).
          const stages = pool.find((m) => m.id === st.mentorId)!.stages;
          const steps = stages.slice(st.originIndex, stages.indexOf(st.current) + 1).map((x) => x.title);
          return {
            firstName: kitProfile(st.mentorId).firstName, // invented name from the synthetic kit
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
      if (req.method === "GET" && req.url?.split("?")[0].match(/^\/(community|comunidad)\/?$/)) {
        const community = path.resolve(here, "../../community/dist/index.html");
        if (!fs.existsSync(community)) {
          return send(res, 503, "Community needs a build. Run npm ci && npm run build in community/.", "text/plain; charset=utf-8");
        }
        return send(res, 200, fs.readFileSync(community, "utf8"), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && req.url === "/vendor/elevenlabs-client.js") {
        const lib = path.resolve(here, "../node_modules/@elevenlabs/client/dist/lib.iife.js");
        return send(res, 200, fs.readFileSync(lib, "utf8"), "text/javascript; charset=utf-8");
      }
      const route = req.method === "POST" && routes[req.url ?? ""];
      if (!route) return send(res, 404, { error: "not found" });
      const b = await body(req);
      if (!b || typeof b !== "object" || Array.isArray(b)) throw new BadRequest("Expected object");
      if (req.url === "/api/auth/demo" && process.env.GOOGLE_CLIENT_ID && process.env.ALLOW_DEMO !== "1") return send(res,401,{error:"Demo disabled"});
      if (req.headers.origin && req.headers.origin !== "http://" + req.headers.host) return send(res,403,{error:"Wrong origin"});
      if (req.url!.startsWith("/api/community") || (req.url === "/api/ask" && b.community !== undefined)) {
        const id = readSession(req.headers.authorization?.replace(/^Bearer /,""));
        if (!id) return send(res,401,{error:"Sign in required"});
        b.seekerId = id;
      }
      check(b, req.url!);
      if (process.env.ROUTES_RAILWAY === "1" && ["/api/community","/api/community/join","/api/community/post"].includes(req.url!))
        return send(res,200,await remoteCommunity(req.url!,b));
      return send(res, 200, await route(b));
    } catch (err) {
      if (err instanceof JourneyError || err instanceof BadRequest || err instanceof SyntaxError) return send(res, 400, { error: (err as Error).message });
      console.error("Request failed", (err as NodeJS.ErrnoException).code);
      return send(res, 500, { error: "Request failed" });
    }
  })
  // Localhost only: on the venue wifi anyone could otherwise spend our Claude credits.
  .listen(PORT, "127.0.0.1", () => {
    console.log(`caminos demo on http://localhost:${PORT} (${hasKey ? "Claude on" : "no API key: fixed script, rules order"}; voz natural ${voiceReady() ? "on" : "off"})`);
    console.log(`community demo on http://localhost:${PORT}/community/ (Routes agent: ${hasKey ? "Claude" : "local examples, no API key"})`);
  });
