// Builds the personalized post-call Community UI payload from a real seeker's interview,
// call, post-call feedback/analysis, and (when present or in mentor mode) the mentor's own
// Routes interview and profile card. No personal names or emails are sent to Claude: placeholders
// ({{MENTOR}}, {{SEEKER}}) are resolved here after generation.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claudeFailure, personalizeCommunity, type GeneratedCommunity, type PersonalizeInput } from "./claude";
import type { Intake, IntroRequest, MentorCard, MentorSide, SeekerFile, Turn } from "./interview";
import { loadSeeker } from "./interview";
import type { Mentor } from "./types";

export type PersonalizedMember = {
  id: number;
  name: string;
  first: string;
  role: string;
  topic: string;
  story: string;
  alum: boolean;
  school?: string;
  currentRole?: string;
  directory?: boolean;
  initialsAvatar?: boolean;
  picture?: string;
};

export type PersonalizedCircle = {
  title: string;
  goal: string;
  job: string;
  school?: string;
  employer: string;
  route: string;
  tags: string;
  members: PersonalizedMember[];
  questions: [string, number, string][];
  storyQuote: string;
  timeline: [string, string][];
  meetup: string;
  place: string;
  event: string;
  peer: string;
  peerMatch: string;
  question: string;
  reason: string;
  task: string;
  receipt: string;
  context: string;
  hint: string;
  placeholder: string;
  outcomes: string[];
  follow: string;
  sample: string;
  // Personalized extensions (replaces hardcoded Founders / Clinical Research UI strings)
  personalized: true;
  roleMode: "seeker" | "mentor";
  headline: string;
  inviteReason: string;
  callSummary: string;
  featuredQuestions: string[];
  questionIdeas: [string, string][];
  routesSuggestions: { question: string; text: string; link: string; label: string }[];
  practiceCopy: string;
  landedLabel: string;
  mentorHighlights?: {
    path: string;
    turningPoints: string[];
    helpsWith: string[];
    adviceStyle: string;
    aboutTheChat: string;
    seekerReady: string;
  };
};

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = () => process.env.COMMUNITY_PERSONALIZE_CACHE ?? path.resolve(here, "../../data/cache/community-personalize");
const memCache = new Map<string, GeneratedCommunity>();

const clean = (s: unknown, max = 280): string =>
  typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, max) : "";

const known = (s: unknown): string => {
  const v = clean(s, 300);
  return v && v !== "(no answer)" ? v : "";
};

const firstOf = (name: string, fallback: string): string => {
  const parts = clean(name, 80).split(/\s+/).filter(Boolean);
  return parts[0] || fallback;
};

function summarizeTurns(turns: Turn[] | undefined, maxChars = 1400): string {
  if (!turns?.length) return "";
  return turns
    .slice(-16)
    .map((t) => `${t.role === "agent" ? "Routes" : "Person"}: ${clean(t.text, 280)}`)
    .join("\n")
    .slice(0, maxChars);
}

/** Picks the most relevant request for post-call personalization: prefers analysis > met > scheduled > accepted > latest. */
export function pickPrimaryRequest(f: SeekerFile, mentorId?: string): IntroRequest | undefined {
  const reqs = f.requests ?? [];
  if (!reqs.length) return undefined;
  if (mentorId) {
    const exact = reqs.find((r) => r.mentorId === mentorId);
    if (exact) return exact;
  }
  const rank = (r: IntroRequest): number => {
    if (r.meeting?.analysis) return 5;
    if (r.status === "met" || r.meeting) return 4;
    if (r.status === "scheduled" || r.scheduledFor) return 3;
    if (r.status === "accepted") return 2;
    return 1;
  };
  return [...reqs].sort((a, b) => rank(b) - rank(a) || b.at.localeCompare(a.at))[0];
}

export function hasRealContext(f: SeekerFile): boolean {
  const p = f.profile;
  return !!(
    known(p.currentRole) ||
    known(p.destinationHint) ||
    known(p.motivation) ||
    known(p.question) ||
    f.sessions.some((s) => s.turns.some((t) => t.role === "seeker")) ||
    (f.requests && f.requests.length > 0)
  );
}

export function buildPersonalizeInput(params: {
  role: "seeker" | "mentor";
  profile: Intake;
  sessions?: { turns: Turn[] }[];
  request?: IntroRequest;
  mentor?: Mentor;
  mentorSide?: MentorSide;
}): PersonalizeInput {
  const { role, profile, sessions = [], request, mentor, mentorSide } = params;
  const side = mentorSide ?? request?.mentorSide;
  const latestTurns = sessions.at(-1)?.turns ?? [];
  const mentorPath = mentor?.stages?.length
    ? mentor.stages.map((st) => `${st.title}${st.area ? ` (${st.area})` : ""}`)
    : side?.card?.path
      ? [side.card.path]
      : request?.destination
        ? [request.destination]
        : [];

  return {
    role,
    seeker: {
      currentRole: known(profile.currentRole),
      sector: known(profile.sector),
      education: known(profile.education),
      city: known(profile.city),
      likes: known(profile.likes),
      dislikes: known(profile.dislikes),
      motivation: known(profile.motivation),
      worries: known(profile.worries),
      constraints: known(profile.constraints),
      destinationHint: known(profile.destinationHint),
      question: known(profile.question),
      insights: (profile.insights ?? []).map((x) => clean(x, 160)).filter(Boolean).slice(0, 6),
      interviewSummary: summarizeTurns(latestTurns, 1200),
    },
    mentor: {
      path: mentorPath.slice(0, 6),
      card: side?.card,
    },
    call: {
      destination: clean(request?.destination || profile.destinationHint || "", 120),
      bridge: clean(request?.bridge || "", 120) || undefined,
      question: clean(request?.question || profile.question || "", 260),
      reasons: (request?.reasons ?? []).map((x) => clean(x, 180)).filter(Boolean).slice(0, 4),
      feedbackSummary: summarizeTurns(request?.meeting?.feedback, 1000),
      transcriptExcerpt: clean(request?.meeting?.transcript || "", 1200),
      analysis: request?.meeting?.analysis,
    },
  };
}

/** Deterministic fallback built strictly from the real user's interview, call, analysis and mentor card. */
export function templateCommunity(input: PersonalizeInput): GeneratedCommunity {
  const isMentor = input.role === "mentor";
  const analysis = input.call.analysis;
  const card = input.mentor.card;
  const fromRole = input.seeker.currentRole || "your current role";
  const targetRole =
    analysis?.targetRole ||
    input.seeker.destinationHint ||
    input.call.destination ||
    (input.mentor.path.at(-1) ? input.mentor.path.at(-1)!.replace(/\s*\([^)]*\)$/, "") : "") ||
    "your next role";
  const shortTitle = targetRole.length > 32 ? targetRole.slice(0, 32).trim() : targetRole;
  const mentorNow = input.mentor.path.at(-1) || card?.path || targetRole;
  const mentorStart = input.mentor.path[0] || fromRole;
  const firstStep =
    analysis?.nextSteps?.[0] ||
    card?.seekerReady ||
    `Turn one takeaway from your call about ${targetRole} into a small action this week.`;
  const mainAdvice =
    analysis?.advice?.[0]?.text ||
    card?.turningPoints?.[0] ||
    card?.aboutTheChat ||
    `{{MENTOR}} shared practical advice on moving from ${fromRole} into ${targetRole}.`;
  const seekerQuestion = input.call.question || input.seeker.question || `What helped you make the move into ${targetRole}?`;
  const helps = card?.helpsWith?.length ? card.helpsWith : [`Breaking into ${targetRole}`, "Translating past experience", "First interviews"];
  const turning = card?.turningPoints?.length ? card.turningPoints : [`Moving from ${mentorStart} into ${targetRole}`, "Learning through real conversations"];

  const timeline = input.mentor.path.length >= 2
    ? input.mentor.path.slice(-3).map((stage, i) => ({
        when: i === 0 ? "Earlier" : i === input.mentor.path.slice(-3).length - 1 ? "Today" : "Transition",
        what: stage,
      }))
    : [
        { when: "Starting point", what: mentorStart },
        { when: "Turning point", what: turning[0] || `Focused on ${targetRole}` },
        { when: "Today", what: mentorNow },
      ];

  const experiencedPeers = [
    {
      name: "Diego Serrano",
      role: `${targetRole} · Career switcher`,
      topic: "First transition steps",
      story: `I moved into ${targetRole} from a different background by building one concrete example I could walk through in five minutes.`,
    },
    {
      name: "Carmen Morales",
      role: `Senior ${targetRole}`,
      topic: "What hiring teams look for",
      story: `When interviewing switchers for ${targetRole}, I care most about how they frame real problems from their previous work.`,
    },
    {
      name: "Tomás Navarro",
      role: `${targetRole} lead`,
      topic: "First 90 days",
      story: `The hardest part of entering ${targetRole} was learning what to ignore at first. Talking to two practitioners saved me months.`,
    },
  ];

  const exploringPeers = [
    {
      name: "Sofía Delgado",
      role: `Transitioning to ${targetRole}`,
      topic: helps[0] || `Practice for ${targetRole}`,
      story: `I'm preparing my move into ${targetRole} after work and looking for someone to compare notes and practice explaining my background.`,
    },
    {
      name: "Adrián Prieto",
      role: `Exploring ${targetRole}`,
      topic: helps[1] || "Portfolio & positioning",
      story: `I'm deciding which small project best proves my fit for ${targetRole} without going back for another full degree.`,
    },
    {
      name: "Elena Bravo",
      role: `Switching into ${targetRole}`,
      topic: helps[2] || "Interview stories",
      story: `I'm rewriting how I explain my past experience so it clicks immediately with ${targetRole} teams.`,
    },
    {
      name: "Marcos Ferrer",
      role: `Aspiring ${targetRole}`,
      topic: "Day-to-day reality",
      story: `I'm comparing different teams in ${targetRole} to understand the real day-to-day trade-offs before applying.`,
    },
  ];

  return {
    title: shortTitle,
    job: shortTitle,
    goal: targetRole,
    employer: targetRole,
    route: `${fromRole} → ${targetRole}`,
    tags: `${targetRole} ${fromRole} ${input.seeker.sector} career transition`.toLowerCase(),
    headline: isMentor
      ? `Keep helping people reach ${shortTitle}`
      : `From ${fromRole} to ${shortTitle}`,
    inviteReason: isMentor
      ? `Connect with other ${shortTitle} practitioners and help people working on ${helps[0].toLowerCase()}.`
      : `Meet people already working in ${shortTitle} and peers making the same move, building on your call with {{MENTOR}}.`,
    callSummary: isMentor
      ? card?.aboutTheChat || `You spoke with {{SEEKER}} about moving from ${fromRole} toward ${shortTitle}.`
      : mainAdvice,
    seekerProfile: {
      role: fromRole,
      topic: `Moving into ${shortTitle}`,
      story: input.seeker.motivation || input.seeker.likes || `Exploring the move from ${fromRole} into ${targetRole}. ${seekerQuestion}`,
    },
    mentorProfile: {
      role: mentorNow,
      topic: helps[0] || `Path into ${shortTitle}`,
      story: card?.path
        ? `${card.path}${card.adviceStyle ? " " + card.adviceStyle : ""}`
        : `Made the move into ${mentorNow}. ${mainAdvice}`,
      storyQuote: turning[0] || `Every career switch gets clearer after one honest conversation.`,
      timeline,
    },
    experiencedPeers,
    exploringPeers,
    answeredQuestions: [
      { title: `How did you position your previous background for ${shortTitle}?`, authorSlot: 0, date: "This week" },
      { title: `What actually mattered in your first ${shortTitle} interview?`, authorSlot: 1, date: "This week" },
      { title: `What should I build or learn first before applying?`, authorSlot: 2, date: "Last week" },
    ],
    featuredQuestions: [
      `How do you bridge from ${fromRole} into ${shortTitle} without starting from zero?`,
      `What small proof of work stands out most in ${shortTitle}?`,
      `Which skills transfer immediately into ${shortTitle}?`,
      `What surprised you most in your first six months in ${shortTitle}?`,
    ],
    questionIdeas: [
      { category: "Positioning", question: `How should I frame ${fromRole} experience when applying for ${shortTitle}?` },
      { category: "First step", question: `What small project proves readiness for ${shortTitle}?` },
      { category: "Interviews", question: `What questions come up most in first ${shortTitle} interviews?` },
      { category: "Day to day", question: `What does a typical week in ${shortTitle} actually look like?` },
      { category: "Skills", question: `Which skill gave you the biggest return when moving into ${shortTitle}?` },
      { category: "Reality check", question: `What misconception do switchers usually have about ${shortTitle}?` },
    ],
    sharedQuestion: seekerQuestion,
    reason: input.call.reasons[0] || seekerQuestion,
    task: firstStep,
    context: isMentor
      ? `You suggested focusing on: ${firstStep}`
      : `After your call with {{MENTOR}}: ${mainAdvice}`,
    hint: `Keep it small enough to finish this week and write down what changed or surprised you.`,
    placeholder: `What I tried after our call…`,
    outcomes: [
      `I completed my first step toward ${shortTitle}`,
      `I got feedback on my positioning`,
      `I booked an interview or next conversation`,
    ],
    receipt: `I followed through on your advice after our call and it immediately opened a much stronger conversation!`,
    follow: `Review progress toward ${shortTitle}`,
    sample: `{{MENTOR}} helped me see how my ${fromRole} background connects to ${shortTitle}. Next: ${firstStep}`,
    meetup: {
      title: `Breaking into ${shortTitle}`,
      place: "Online · Private audio room",
      event: `Short peer roundtable on moving into ${shortTitle}. Bring one concrete question from your week.`,
    },
    peerLabel: `Also working toward ${shortTitle}`,
    peerMatch: `Sofía is also preparing a move into ${shortTitle}. Compare notes on your next step.`,
    practiceCopy: `Compare notes and practice explaining your transition into ${shortTitle} with a peer.`,
    landedLabel: `I landed a ${shortTitle} role`,
    routesSuggestions: isMentor
      ? [
          {
            question: `How can I follow up with {{SEEKER}}?`,
            text: `Ask {{SEEKER}} how their first step went and offer one concrete reaction from your own move into ${shortTitle}.`,
            target: "partner",
            label: `Message {{SEEKER}}`,
          },
          {
            question: `Who else could I help here?`,
            text: `${exploringPeers[0].name.split(" ")[0]} is working on ${exploringPeers[0].topic.toLowerCase()} and matches what you help with.`,
            target: "peer",
            label: `Meet ${exploringPeers[0].name.split(" ")[0]}`,
          },
        ]
      : [
          {
            question: `How do I tackle my next step?`,
            text: `${firstStep} Start small and test it with Sofía, who is making a similar move.`,
            target: "peer",
            label: `Practice with Sofía`,
          },
          {
            question: `Who else made a similar move?`,
            text: `${experiencedPeers[0].name.split(" ")[0]} · ${experiencedPeers[0].role}\n“${experiencedPeers[0].story}”`,
            target: "experienced",
            label: `Meet ${experiencedPeers[0].name.split(" ")[0]}`,
          },
        ],
  };
}

function replaceNames(text: string, mentorFirst: string, seekerFirst: string): string {
  return text
    .replace(/\{\{MENTOR\}\}/g, mentorFirst)
    .replace(/\{\{SEEKER\}\}/g, seekerFirst);
}

/** Converts Claude/template output + real user names into the exact PersonalizedCircle consumed by community/react. */
export function assembleCircle(params: {
  generated: GeneratedCommunity;
  role: "seeker" | "mentor";
  seekerName: string;
  mentorName: string;
  seekerPicture?: string;
  mentorCard?: MentorCard;
}): PersonalizedCircle {
  const { generated: g, role, seekerPicture, mentorCard } = params;
  const seekerName = clean(params.seekerName, 60) || (role === "mentor" ? "Your mentee" : "You");
  const mentorName = clean(params.mentorName, 60) || "Your mentor";
  const seekerFirst = firstOf(seekerName, role === "mentor" ? "Your mentee" : "You");
  const mentorFirst = firstOf(mentorName, "Mentor");
  const sub = (s: string) => replaceNames(clean(s, 600), mentorFirst, seekerFirst);

  const fallback = templateCommunity({
    role,
    seeker: { currentRole: g.seekerProfile?.role || "", sector: "", education: "", city: "", likes: "", dislikes: "", motivation: "", worries: "", constraints: "", destinationHint: g.goal || "", question: g.sharedQuestion || "", insights: [], interviewSummary: "" },
    mentor: { path: g.mentorProfile?.role ? [g.mentorProfile.role] : [], card: mentorCard },
    call: { destination: g.goal || "", question: g.sharedQuestion || "", reasons: [], feedbackSummary: "", transcriptExcerpt: "" },
  });

  const exp = (g.experiencedPeers?.length >= 3 ? g.experiencedPeers : fallback.experiencedPeers).slice(0, 3);
  const plr = (g.exploringPeers?.length >= 4 ? g.exploringPeers : fallback.exploringPeers).slice(0, 4);

  const backupFirsts = ["Mateo", "Valeria", "Nicolás", "Clara", "Andrés", "Beatriz", "Raúl", "Luciana"];
  const takenFirsts = new Set([seekerFirst.toLowerCase(), mentorFirst.toLowerCase()]);
  const genericRoleRe = /^(peer|mentor|mentee|member|seeker|user|student|alum|alumni|helper|guide|career switcher)$/i;
  const targetJob = sub(g.job || fallback.job);
  const targetTitle = sub(g.title || fallback.title);
  const fallbackPeerRole = (id: number, alum: boolean): string => {
    if (alum) {
      if (id === 1) return `${targetJob} · Career switcher`;
      if (id === 2) return `Senior ${targetJob}`;
      return `${targetJob} Lead`;
    }
    if (id === 3) return `Moving into ${targetTitle}`;
    if (id === 4) return `Exploring ${targetTitle}`;
    if (id === 6) return `Transitioning to ${targetTitle}`;
    return `Aspiring ${targetTitle}`;
  };
  const makePeer = (id: number, p: { name: string; role: string; topic: string; story: string }, alum: boolean): PersonalizedMember => {
    let name = clean(p.name, 60) || `Member ${id}`;
    let first = firstOf(name, "Member");
    if (takenFirsts.has(first.toLowerCase())) {
      const replacement = backupFirsts.find((b) => !takenFirsts.has(b.toLowerCase())) || "Alex";
      const rest = name.split(/\s+/).slice(1).join(" ");
      name = rest ? `${replacement} ${rest}` : replacement;
      first = replacement;
    }
    takenFirsts.add(first.toLowerCase());
    const rawRole = sub(p.role);
    const resolvedRole = !rawRole || genericRoleRe.test(rawRole) ? fallbackPeerRole(id, alum) : rawRole;
    return {
      id,
      name,
      first,
      role: resolvedRole,
      topic: sub(p.topic) || targetTitle,
      story: sub(p.story),
      alum,
      initialsAvatar: true,
    };
  };

  // Exact slot layout expected by community/react:
  // 0 = real mentor, 7 = real seeker, 1/2/5 = experienced peers, 3/4/6/8 = exploring peers
  const members: PersonalizedMember[] = [
    {
      id: 0,
      name: mentorName,
      first: mentorFirst,
      role: sub(g.mentorProfile?.role || fallback.mentorProfile.role),
      topic: sub(g.mentorProfile?.topic || fallback.mentorProfile.topic),
      story: sub(g.mentorProfile?.story || fallback.mentorProfile.story),
      alum: true,
      initialsAvatar: true,
    },
    makePeer(1, exp[0], true),
    makePeer(2, exp[1], true),
    makePeer(3, plr[0], false),
    makePeer(4, plr[1], false),
    makePeer(5, exp[2], true),
    makePeer(6, plr[2], false),
    {
      id: 7,
      name: seekerName,
      first: seekerFirst,
      role: sub(g.seekerProfile?.role || fallback.seekerProfile.role),
      topic: sub(g.seekerProfile?.topic || fallback.seekerProfile.topic),
      story: sub(g.seekerProfile?.story || fallback.seekerProfile.story),
      alum: false,
      initialsAvatar: !seekerPicture,
      picture: seekerPicture,
    },
    makePeer(8, plr[3], false),
  ];

  const expSlots = [1, 2, 5];
  const rawQuestions = [
    ...(g.answeredQuestions ?? []),
    ...fallback.answeredQuestions,
  ].slice(0, 3);
  const usedSlots = new Set<number>();
  const questions: [string, number, string][] = rawQuestions.map((q, i) => {
    const preferred = expSlots[Math.min(Math.max(0, Number(q.authorSlot) || 0), 2)];
    const authorId = !usedSlots.has(preferred)
      ? preferred
      : expSlots.find((s) => !usedSlots.has(s)) ?? expSlots[i % 3];
    usedSlots.add(authorId);
    return [
      sub(q.title),
      authorId,
      clean(q.date, 24) || "This week",
    ];
  });

  const rawTimeline = (g.mentorProfile?.timeline?.length ? g.mentorProfile.timeline : fallback.mentorProfile.timeline).slice(0, 4);
  const timeline: [string, string][] = rawTimeline.map((t) => [sub(t.when), sub(t.what)]);

  const featuredQuestions = (g.featuredQuestions?.length ? g.featuredQuestions : fallback.featuredQuestions)
    .slice(0, 4)
    .map(sub);

  const questionIdeas: [string, string][] = (g.questionIdeas?.length ? g.questionIdeas : fallback.questionIdeas)
    .slice(0, 8)
    .map((x) => [clean(x.category, 30) || "Career", sub(x.question)]);

  const targetToLink = (target: "peer" | "experienced" | "partner") =>
    target === "peer" ? "match:3" : target === "experienced" ? "person:1" : "thread";

  const routesSuggestions = (g.routesSuggestions?.length ? g.routesSuggestions : fallback.routesSuggestions)
    .slice(0, 2)
    .map((s) => ({
      question: sub(s.question),
      text: sub(s.text),
      link: targetToLink(s.target),
      label: sub(s.label),
    }));

  return {
    title: sub(g.title || fallback.title),
    goal: sub(g.goal || fallback.goal),
    job: sub(g.job || fallback.job),
    employer: sub(g.employer || fallback.employer),
    route: sub(g.route || fallback.route),
    tags: clean(g.tags || fallback.tags, 200),
    members,
    questions,
    storyQuote: sub(g.mentorProfile?.storyQuote || fallback.mentorProfile.storyQuote),
    timeline,
    meetup: sub(g.meetup?.title || fallback.meetup.title),
    place: sub(g.meetup?.place || fallback.meetup.place),
    event: sub(g.meetup?.event || fallback.meetup.event),
    peer: sub(g.peerLabel || fallback.peerLabel),
    peerMatch: sub(g.peerMatch || fallback.peerMatch),
    question: sub(g.sharedQuestion || fallback.sharedQuestion),
    reason: sub(g.reason || fallback.reason),
    task: sub(g.task || fallback.task),
    receipt: sub(g.receipt || fallback.receipt),
    context: sub(g.context || fallback.context),
    hint: sub(g.hint || fallback.hint),
    placeholder: sub(g.placeholder || fallback.placeholder),
    outcomes: (g.outcomes?.length >= 2 ? g.outcomes : fallback.outcomes).slice(0, 3).map(sub),
    follow: sub(g.follow || fallback.follow),
    sample: sub(g.sample || fallback.sample),
    personalized: true,
    roleMode: role,
    headline: sub(g.headline || fallback.headline),
    inviteReason: sub(g.inviteReason || fallback.inviteReason),
    callSummary: sub(g.callSummary || fallback.callSummary),
    featuredQuestions,
    questionIdeas,
    routesSuggestions,
    practiceCopy: sub(g.practiceCopy || fallback.practiceCopy),
    landedLabel: sub(g.landedLabel || fallback.landedLabel),
    mentorHighlights: mentorCard
      ? {
          path: clean(mentorCard.path, 240),
          turningPoints: mentorCard.turningPoints.slice(0, 4),
          helpsWith: mentorCard.helpsWith.slice(0, 4),
          adviceStyle: clean(mentorCard.adviceStyle, 240),
          aboutTheChat: clean(mentorCard.aboutTheChat, 240),
          seekerReady: clean(mentorCard.seekerReady, 240),
        }
      : undefined,
  };
}

function readDiskCache(key: string): GeneratedCommunity | null {
  try {
    const file = path.join(CACHE_DIR(), `${key}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as GeneratedCommunity;
  } catch {
    return null;
  }
}

function writeDiskCache(key: string, data: GeneratedCommunity): void {
  try {
    fs.mkdirSync(CACHE_DIR(), { recursive: true });
    fs.writeFileSync(path.join(CACHE_DIR(), `${key}.json`), JSON.stringify(data));
  } catch {
    /* cache is optional */
  }
}

export async function generateCircleForPerson(params: {
  input: PersonalizeInput;
  seekerName: string;
  mentorName: string;
  seekerPicture?: string;
  hasKey: boolean;
  refresh?: boolean;
}): Promise<{ circle: PersonalizedCircle; source: "claude" | "profile" }> {
  const { input, seekerName, mentorName, seekerPicture, hasKey, refresh } = params;
  const hash = crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex").slice(0, 24);
  let generated: GeneratedCommunity | null = refresh ? null : memCache.get(hash) ?? readDiskCache(hash);
  let source: "claude" | "profile" = generated ? "claude" : "profile";

  if (!generated && hasKey) {
    try {
      generated = await personalizeCommunity(input);
      memCache.set(hash, generated);
      writeDiskCache(hash, generated);
      source = "claude";
    } catch (err) {
      console.warn(`[community] personalization via Claude failed, using real profile template: ${claudeFailure(err)}`);
    }
  }

  if (!generated) {
    generated = templateCommunity(input);
    source = "profile";
  }

  return {
    circle: assembleCircle({
      generated,
      role: input.role,
      seekerName,
      mentorName,
      seekerPicture,
      mentorCard: input.mentor.card,
    }),
    source,
  };
}

/** Local dev helper: lists saved seeker sessions that already have interview/call context (no emails). */
export function listRecentLocalSessions(limit = 5): {
  id: string;
  name: string;
  currentRole: string;
  goal: string;
  mentorId?: string;
  mentorName?: string;
  hasCall: boolean;
  hasAnalysis: boolean;
}[] {
  const dir = process.env.INTERVIEW_DIR ?? path.resolve(here, "../../data/interviews");
  if (!fs.existsSync(dir)) return [];
  try {
    const files = fs
      .readdirSync(dir)
      .filter((x) => x.endsWith(".json"))
      .map((x) => ({ name: x, mtime: fs.statSync(path.join(dir, x)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    const out: {
      id: string;
      name: string;
      currentRole: string;
      goal: string;
      mentorId?: string;
      mentorName?: string;
      hasCall: boolean;
      hasAnalysis: boolean;
    }[] = [];
    for (const file of files) {
      if (out.length >= limit) break;
      const f = loadSeeker(file.name.slice(0, -5));
      if (!hasRealContext(f)) continue;
      const r = pickPrimaryRequest(f);
      out.push({
        id: f.id,
        name: f.contact?.firstName || f.displayName || "Seeker",
        currentRole: known(f.profile.currentRole) || "Career changer",
        goal: r?.meeting?.analysis?.targetRole || known(f.profile.destinationHint) || r?.destination || "Next career step",
        mentorId: r?.mentorId,
        mentorName: r?.firstName,
        hasCall: !!r,
        hasAnalysis: !!r?.meeting?.analysis,
      });
    }
    return out;
  } catch {
    return [];
  }
}
