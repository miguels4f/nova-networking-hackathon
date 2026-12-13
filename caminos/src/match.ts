import type { Match, Mentor, Reason, Seeker, Stage } from "./types";
import { normalize, overlap, sameRole, years } from "./text";
import { MIN_CLOSE, sameEducation, storyOf } from "./discover";
import { jobFit } from "./workstyle";

// "How we choose the mentor" (docs/IDEA.md), the rules half:
// 1. hard filter: started where the seeker is and is now in the chosen destination;
// 2. a score from the signals in the table, each one with a reason that cites a profile field;
// 3. skip mentors at their cap or who opted out.
// claude.ts then reorders the top 10 with reasons that must also cite a field.

export type MatchOptions = {
  destination: string; // the itinerary the seeker chose (a sector)
  bridge?: string; // the bridge role the seeker chose, if any
  limit?: number;
};

/** Read a field of a mentor by path, e.g. "education" or "stages[2].title". */
export function fieldValue(m: Mentor, field: string): string | undefined {
  const st = /^stages\[(\d+)\]\.(title|area|companyKind|city|from|to)$/.exec(field);
  if (st) {
    const stage = m.stages[Number(st[1])];
    if (!stage) return undefined;
    const v = stage[st[2] as keyof typeof stage];
    return v === null ? "today" : String(v);
  }
  if (["education", "city", "canHelpWith", "inboundPerMonth", "story", "answersWhen"].includes(field)) {
    const v = m[field as keyof Mentor];
    return v == null ? undefined : String(v);
  }
  return undefined;
}

/** A reason stands only if its field exists and holds the value it quotes. */
export function reasonIsGrounded(m: Mentor, r: Reason): boolean {
  const v = fieldValue(m, r.field);
  if (!v || !normalize(r.value) || !r.text.trim()) return false;
  return normalize(v).includes(normalize(r.value));
}

const SATURATION: Record<string, number> = { "Más de 50": -2, "21-50": -1 };
// Kit P25 answers that say they reply to people changing careers or starting out.
const ANSWERS_CHANGERS = /otra profesi|recicl|empezando|que empieza|quiere cambiar|cambiar de|reconvers|junior|estudiante|primer trabajo|career chang|changing career|starting out|just starting/i;

export function available(m: Mentor): boolean {
  if (m.optedOut) return false;
  if (m.capPerMonth != null && (m.requestsThisMonth ?? 0) >= m.capPerMonth) return false;
  return true;
}

/** Score one mentor for one seeker. Returns null when the hard filter fails. */
export function scoreMentor(seeker: Seeker, m: Mentor, opts: MatchOptions): Match | null {
  const story = storyOf(m, seeker.origin);
  if (!story || story.destination !== opts.destination || !available(m)) return null;

  const reasons: Reason[] = [];
  let score = 0;
  const at = (s: Stage) => `stages[${m.stages.indexOf(s)}]`;

  // Started where you are. "You are where I was" is reason no. 1 to answer a stranger (46 of 200, kit).
  if (story.originMatch === "role") {
    score += 3;
    reasons.push({ text: `They were «${story.origin.title}», like you`, field: `${at(story.origin)}.title`, value: story.origin.title });
  } else if (story.originMatch === "family") {
    score += 2.5;
    reasons.push({ text: `They were «${story.origin.title}»: also ${story.originFamily}, like you`, field: `${at(story.origin)}.title`, value: story.origin.title });
  } else if (story.originMatch === "area") {
    score += 1.5;
    reasons.push({ text: `They started in ${story.origin.area}, like you`, field: `${at(story.origin)}.area`, value: story.origin.area });
  }

  // Same degree: the strongest shared identity.
  if (seeker.origin.education && m.education && sameEducation(m.education, seeker.origin.education)) {
    score += 2;
    reasons.push({ text: `They studied the same as you: ${m.education}`, field: "education", value: m.education });
  }

  // Jumped recently (1 to 3 years): still remembers how, and usually less saturated.
  const y = years(story.monthsSinceArrival);
  if (story.monthsSinceArrival >= 12 && story.monthsSinceArrival <= 36) {
    score += 2;
    reasons.push({ text: `They arrived ${y} ${y === 1 ? "year" : "years"} ago: they still remember the jump`, field: `${at(story.arrival)}.from`, value: story.arrival.from });
  } else if (story.monthsSinceArrival < 12) {
    score += 1;
    reasons.push({ text: `They have just arrived (since ${story.arrival.from})`, field: `${at(story.arrival)}.from`, value: story.arrival.from });
  } else {
    score += 0.5;
  }

  // Went through the bridge role the seeker chose.
  if (opts.bridge) {
    const b = story.bridges.find((s) => sameRole(s.title, opts.bridge!));
    if (b) {
      score += 2;
      reasons.push({ text: `They went through «${b.title}», the bridge role you chose`, field: `${at(b)}.title`, value: b.title });
    }
  }

  // Today's job fits what energises the seeker (and doesn't lean on what drains them).
  const fit = jobFit(seeker.workStyle, story.current.title, story.current.companyKind, story.destination);
  score += fit.score;
  const liked = fit.why.filter((w) => w.text.endsWith("you like it") && !w.text.endsWith("you don't like it"));
  if (liked.length) {
    reasons.push({
      text: `Today they are «${story.current.title}»: ${liked.map((w) => w.text.split(":")[0].toLowerCase()).join(", ")}, which you like`,
      field: `${at(story.current)}.title`,
      value: story.current.title,
    });
  }

  // Can help with what the seeker asks or worries about (a cheap word check; Claude does the real reading).
  const asks = [seeker.question, seeker.about].filter(Boolean).join(" ");
  if (asks && m.canHelpWith && overlap(asks, m.canHelpWith) >= 0.25) {
    score += 1;
    reasons.push({ text: `They say they can help with: ${m.canHelpWith}`, field: "canHelpWith", value: m.canHelpWith });
  }

  // Says they answer people who are changing careers or starting out: the seeker is one of them.
  const hook = m.answersWhen ? ANSWERS_CHANGERS.exec(m.answersWhen) : null;
  if (hook) {
    score += 1;
    reasons.push({ text: `They answer people who are changing careers or starting out: «${m.answersWhen}»`, field: "answersWhen", value: m.answersWhen! });
  }

  if (seeker.city && m.city && normalize(seeker.city) === normalize(m.city)) {
    score += 1;
    reasons.push({ text: `They live in ${m.city}, like you`, field: "city", value: m.city });
  }

  // Not saturated. In the kit, the 34 who get 20+ messages a month protect themselves.
  score += SATURATION[m.inboundPerMonth ?? ""] ?? 0;
  if (m.requestsThisMonth && m.capPerMonth) score -= m.requestsThisMonth / m.capPerMonth;

  return { mentorId: m.id, score, reasons: reasons.filter((r) => reasonIsGrounded(m, r)), story, rankedBy: "rules" };
}

/** Mentors for the chosen destination, best first, by the rules alone. */
export function matchByRules(seeker: Seeker, pool: Mentor[], opts: MatchOptions): Match[] {
  const exclude = new Set(seeker.excludeIds ?? []);
  // Same rule as discover(): with enough people from the same (kind of) job, sector-only matches drop out.
  const isClose = (o?: string) => o === "role" || o === "family";
  const close = pool.filter((m) => !exclude.has(m.id) && isClose(storyOf(m, seeker.origin)?.originMatch)).length;
  return pool
    .filter((m) => !exclude.has(m.id))
    .map((m) => scoreMentor(seeker, m, opts))
    .filter((x): x is Match => x !== null && (close < MIN_CLOSE || isClose(x.story.originMatch) || x.story.originMatch === "education"))
    .sort((a, b) => b.score - a.score || a.story.monthsSinceArrival - b.story.monthsSinceArrival || a.mentorId.localeCompare(b.mentorId))
    .slice(0, opts.limit ?? 10);
}
