// Builds and caches the seeker's post-call neural-graph Career Roadmap + proactive Instinct drops.
// Runs Claude with live web_search (real articles & courses) and falls back cleanly to a
// deterministic roadmap grounded strictly in the real interview & call when offline.
import { reviewCandidates } from "./judge";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  claudeFailure, judgeRoutes,
  generateCareerRoadmap,
  type GeneratedProfileRewrite,
  type GeneratedResource,
  type GeneratedRoadmap,
  type PersonalizeInput,
} from "./claude";

export type CareerRoadmapNode = {
  id: "build" | "learn" | "profile" | "community";
  kind: "build" | "learn" | "profile" | "community";
  label: string;
  phase: string;
  title: string;
  summary: string;
  whyFromCall: string;
  microSteps: string[];
  resource?: GeneratedResource;
  profileRewrite?: GeneratedProfileRewrite;
  communityPeerId?: number;
};

export type CareerProactiveDrop = {
  id: string;
  skill: "briefing" | "radar" | "course" | "profile" | "community";
  skillLabel: string;
  time: string;
  text: string;
  resource?: GeneratedResource;
  profileRewrite?: GeneratedProfileRewrite;
  action?: { label: string; link: string };
};

export type CareerRoadmap = {
  originLabel: string;
  originSub: string;
  callLabel: string;
  destinationLabel: string;
  headline: string;
  mentorDraft: string;
  mentorJoined: boolean;
  mentorInviteUrl?: string;
  nodes: CareerRoadmapNode[];
  proactiveDrops: CareerProactiveDrop[];
  source: "claude_web" | "claude" | "profile";
};

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = () => process.env.COMMUNITY_ROADMAP_CACHE ?? path.resolve(here, "../../data/cache/community-roadmap");
const memCache = new Map<string, { roadmap: GeneratedRoadmap; usedWebSearch: boolean }>();

const clean = (s: unknown, max = 300): string =>
  typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, max) : "";

const safeUrl = (u: unknown): string =>
  typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "";

function replaceTokens(text: string, mentorFirst: string, seekerFirst: string, peerFirst: string): string {
  return clean(text, 500)
    .replace(/\{\{MENTOR\}\}/g, mentorFirst)
    .replace(/\{\{SEEKER\}\}/g, seekerFirst)
    .replace(/\{\{PEER\}\}/g, peerFirst);
}

export function templateRoadmap(input: PersonalizeInput): GeneratedRoadmap {
  const from = input.seeker.currentRole || "Current role";
  const target = input.call.analysis?.targetRole || input.seeker.destinationHint || input.call.destination || "Target role";
  const city = input.seeker.city ? `Your interview · ${input.seeker.city}` : "From your interview";
  const step1 =
    input.call.analysis?.nextSteps?.[0] ||
    `Build one small practical proof-of-work project tailored to ${target}.`;
  const advice =
    input.call.analysis?.advice?.[0]?.text ||
    `{{MENTOR}} recommended leading with concrete examples from your ${from} background.`;

  return {
    originLabel: from.slice(0, 36),
    originSub: city,
    destinationLabel: target.slice(0, 36),
    headline: `Your route toward ${target}`,
    mentorDraft: `Hi {{MENTOR}}, thank you again for taking the time to talk! Your advice about ${target} really clicked — I'm going to start with one small project and I'd love to share it with you once it takes shape.`,
    nodes: [
      {
        id: "build",
        kind: "build",
        label: "First project",
        phase: "Build",
        title: step1,
        summary: `Turn the main takeaway from your call with {{MENTOR}} into something concrete you can share.`,
        whyFromCall: advice,
        microSteps: [
          `Pick one real problem from your ${from} experience`,
          `Build a tiny working prototype at your own pace`,
        ],
      },
      {
        id: "learn",
        kind: "learn",
        label: "Focused learning",
        phase: "Learn",
        title: `Practical skills for ${target}`,
        summary: `Skip long degrees — focus only on the practical tools that directly help your move into ${target}.`,
        whyFromCall: `Builds naturally on your ${from} foundation.`,
        microSteps: [
          `Explore one hands-on module`,
          `Apply one idea directly to your small project`,
        ],
      },
      {
        id: "profile",
        kind: "profile",
        label: "Profile and radar",
        phase: "Position",
        title: `Reframe your profile for ${target}`,
        summary: `Highlight your ${from} background as a genuine advantage for ${target} teams.`,
        whyFromCall: advice,
        microSteps: [
          `Update your LinkedIn headline`,
          `Replace task lists with one problem-solved story`,
        ],
        profileRewrite: {
          headlineBefore: from,
          headlineAfter: `${from} → Building practical ${target} solutions`,
          bulletBefore: `Responsible for day-to-day technical tasks in ${from}.`,
          bulletAfter: `Solved high-stakes operational bottlenecks in ${from}; now translating domain rigor into hands-on ${target} workflows.`,
          why: `Positions your past experience as client-ready advantage instead of starting from zero.`,
        },
      },
      {
        id: "community",
        kind: "community",
        label: "Peer and mentor",
        phase: "Connect",
        title: `Trade notes with {{PEER}} and stay in touch with {{MENTOR}}`,
        summary: `Bounce your first draft off {{PEER}} in your community and share an update with {{MENTOR}} whenever you're ready.`,
        whyFromCall: `Warm feedback from peers and a quick note back to {{MENTOR}} keeps momentum alive.`,
        microSteps: [
          `Say hi to {{PEER}} to compare notes`,
          `Send {{MENTOR}} a short update once you try something`,
        ],
      },
    ],
    proactiveDrops: [
      {
        id: "drop-1",
        skill: "briefing",
        skillLabel: "Routes",
        text: `Hey {{SEEKER}} — I just mapped your route after your call with {{MENTOR}}. Whenever you're ready, I'm here to help you move toward ${target} at your own pace.`,
        actionType: "roadmap",
        actionLabel: "View route",
      },
      {
        id: "drop-4",
        skill: "profile",
        skillLabel: "Profile idea",
        text: `Quick idea for your LinkedIn headline so your ${from} background stands out for ${target}:`,
        profileRewrite: {
          headlineBefore: from,
          headlineAfter: `${from} → Building practical ${target} solutions`,
          bulletBefore: `Responsible for day-to-day technical tasks in ${from}.`,
          bulletAfter: `Solved high-stakes operational bottlenecks in ${from}; now translating domain rigor into hands-on ${target} workflows.`,
          why: `Positions your past experience as a selling point.`,
        },
        actionType: "none",
        actionLabel: "",
      },
      {
        id: "drop-5",
        skill: "community",
        skillLabel: "Community",
        text: `By the way, {{PEER}} is also moving toward ${target}. Want me to introduce you two, or should we start with your first step?`,
        actionType: "peer",
        actionLabel: "Meet {{PEER}}",
      },
    ],
  };
}

function hydrateResource(r: GeneratedResource | undefined, sub: (s: string) => string): GeneratedResource | undefined {
  if (!r) return undefined;
  const url = safeUrl(r.url);
  if (!url) return undefined;
  return {
    title: sub(r.title || "Recommended resource").slice(0, 140),
    url,
    source: clean(r.source || new URL(url).hostname.replace(/^www\./, ""), 40),
    why: sub(r.why || ""),
    kind: r.kind === "course" ? "course" : "article",
  };
}

function hydrateRewrite(p: GeneratedProfileRewrite | undefined, sub: (s: string) => string): GeneratedProfileRewrite | undefined {
  if (!p || !p.headlineAfter) return undefined;
  return {
    headlineBefore: sub(p.headlineBefore || ""),
    headlineAfter: sub(p.headlineAfter || ""),
    bulletBefore: sub(p.bulletBefore || ""),
    bulletAfter: sub(p.bulletAfter || ""),
    why: sub(p.why || ""),
  };
}

function readDiskCache(key: string): { roadmap: GeneratedRoadmap; usedWebSearch: boolean } | null {
  try {
    const file = path.join(CACHE_DIR(), `${key}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as { roadmap: GeneratedRoadmap; usedWebSearch: boolean };
  } catch {
    return null;
  }
}

function writeDiskCache(key: string, data: { roadmap: GeneratedRoadmap; usedWebSearch: boolean }): void {
  try {
    fs.mkdirSync(CACHE_DIR(), { recursive: true });
    fs.writeFileSync(path.join(CACHE_DIR(), `${key}.json`), JSON.stringify(data));
  } catch {
    /* cache is optional */
  }
}

/** Sentence case for a short label: the first word and real acronyms keep their capitals ("Ship Small Tools" ->
 *  "Ship small tools", "AI Engineer" -> "AI engineer"). Applied before names are filled in, so a name keeps its own. */
const PROPER = new Set(["Python", "Java", "Rust", "Swift", "Excel", "Claude", "Gemini", "Anthropic", "Google", "Microsoft", "Amazon", "Meta", "Apple", "Kaggle", "Coursera", "Docker", "Kubernetes", "React", "Figma", "Notion", "Tableau", "Salesforce", "Stripe", "Madrid", "Barcelona", "Spain", "Europe", "Spanish", "English", "Routes"]);
export const sentenceCase = (t: string) => t.trim().split(/\s+/).map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) && !PROPER.has(w) ? w.toLowerCase() : w)).join(" ");
/** At most n characters, never cut inside a word ("What I learned as a forward-depl" was a label once). */
export const fitWords = (t: string, n: number) => {
  const s = t.trim();
  if (s.length <= n) return s;
  return s.slice(0, n + 1).replace(/\s+\S*$/, "") || s.slice(0, n);
};
/** "From aerospace engineer to AI engineer": the model's own line when it has exactly that form, ours otherwise. */
export function plainHeadline(written: string, origin: string, destination: string): string {
  const w = sentenceCase(written.trim().replace(/\.$/, ""));
  if (/^From \S.{1,40} to \S.{1,40}$/.test(w) && !/[,;:!?]/.test(w) && w.split(/\s+/).length <= 10) return w;
  const lower = (t: string) => t.trim().replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()); // "Aerospace engineer" -> "aerospace engineer"; "AI engineer" stays
  return origin.trim() && destination.trim() ? `From ${lower(origin)} to ${lower(destination)}` : `Your route toward ${destination.trim() || "what comes next"}`;
}

export async function generateRoadmapForPerson(params: {
  input: PersonalizeInput;
  seekerFirst: string;
  mentorFirst: string;
  peerFirst: string;
  mentorJoined?: boolean;
  mentorInviteUrl?: string;
  hasKey: boolean;
  refresh?: boolean;
}): Promise<CareerRoadmap> {
  const { input, seekerFirst, mentorFirst, peerFirst, mentorJoined = false, mentorInviteUrl, hasKey, refresh } = params;
  const hash = crypto.createHash("sha256").update("roadmap-v4:" + JSON.stringify(input)).digest("hex").slice(0, 24);
  let cached = refresh ? null : memCache.get(hash) ?? readDiskCache(hash);
  let source: CareerRoadmap["source"] = cached ? (cached.usedWebSearch ? "claude_web" : "claude") : "profile";

  if (!cached && hasKey) {
    try {
      cached = await generateCareerRoadmap(input);
      memCache.set(hash, cached);
      writeDiskCache(hash, cached);
      source = cached.usedWebSearch ? "claude_web" : "claude";
    } catch (err) {
      console.warn(`[community] roadmap via Claude failed, using real profile roadmap: ${claudeFailure(err)}`);
    }
  }

  const fallback = templateRoadmap(input);
  const g = cached?.roadmap ?? fallback;
  const sub = (s: string) => replaceTokens(s, mentorFirst, seekerFirst, peerFirst);

  const byKind = new Map<string, (typeof g.nodes)[number]>();
  for (const n of g.nodes ?? []) if (n?.kind) byKind.set(n.kind, n);
  const kinds: ("build" | "learn" | "profile" | "community")[] = ["build", "learn", "profile", "community"];

  const nodes: CareerRoadmapNode[] = kinds.map((kind, idx) => {
    const raw = byKind.get(kind) ?? fallback.nodes[idx];
    const fb = fallback.nodes[idx];
    return {
      id: kind,
      kind,
      label: fitWords(sub(sentenceCase(raw.label || fb.label)), 28),
      phase: sub(raw.phase || fb.phase).slice(0, 32),
      title: sub(raw.title || fb.title),
      summary: sub(raw.summary || fb.summary),
      whyFromCall: sub(raw.whyFromCall || fb.whyFromCall),
      microSteps: (Array.isArray(raw.microSteps) && raw.microSteps.length ? raw.microSteps : fb.microSteps)
        .slice(0, 3)
        .map(sub),
      resource: hydrateResource(raw.resource, sub),
      profileRewrite: hydrateRewrite(raw.profileRewrite ?? fb.profileRewrite, sub),
      communityPeerId: kind === "community" ? 3 : undefined,
    };
  });

  const actionToLink = (t?: string) => {
    switch (t) {
      case "roadmap": return "page:Roadmap";
      case "community": return "page:Home";
      case "peer": return "match:3";
      case "mentor": return "thread";
      default: return "";
    }
  };

  const rawDrops = Array.isArray(g.proactiveDrops) && g.proactiveDrops.length ? g.proactiveDrops : fallback.proactiveDrops;
  const proactiveDrops: CareerProactiveDrop[] = rawDrops.slice(0, 6).map((d, i) => {
    const link = actionToLink(d.actionType);
    const label = d.actionLabel ? sub(d.actionLabel) : "";
    return {
      id: clean(d.id, 30) || `drop-${i + 1}`,
      skill: d.skill || "briefing",
      skillLabel: clean(d.skillLabel, 40) || "Routes",
      time: i === 0 ? "Just now" : "Active skill",
      text: sub(d.text || ""),
      resource: hydrateResource(d.resource, sub),
      profileRewrite: hydrateRewrite(d.profileRewrite, sub),
      action: link && label ? { label, link } : undefined,
    };
  });

  // Check disk and memory hits too. A working URL can expire after generation.
  const cards = [...nodes, ...proactiveDrops].filter(item => item.resource);
  const approved = hasKey && cards.length
    ? await reviewCandidates(cards, {
        from: input.seeker.currentRole, goal: g.destinationLabel,
      }, judgeRoutes).catch(() => new Set<number>())
    : new Set<number>();
  cards.forEach((card, i) => { if (!approved.has(i)) delete card.resource; });

  return {
    originLabel: fitWords(sub(sentenceCase(g.originLabel || fallback.originLabel)), 40),
    originSub: sub(g.originSub || fallback.originSub).slice(0, 50),
    callLabel: `Call with ${mentorFirst}`,
    destinationLabel: fitWords(sub(sentenceCase(g.destinationLabel || fallback.destinationLabel)), 40),
    // The line on top of the route says one plain thing, "From <job today> to <job they want>". Anything else the
    // model writes there (it used to turn poetic: "Your aerospace rigor, a calm path into AI") is replaced by ours.
    headline: plainHeadline(sub(g.headline || ""), sub(sentenceCase(g.originLabel || fallback.originLabel)), sub(sentenceCase(g.destinationLabel || fallback.destinationLabel))),
    mentorDraft: sub(g.mentorDraft || fallback.mentorDraft),
    mentorJoined,
    mentorInviteUrl,
    nodes,
    proactiveDrops,
    source,
  };
}
