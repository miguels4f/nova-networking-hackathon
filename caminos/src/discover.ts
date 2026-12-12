import type { Itinerary, Mentor, Origin, Seeker, Stage, Story } from "./types";
import { NOW, dice, median, monthsBetween, overlap, sameRole, years } from "./text";
import { jobFit } from "./workstyle";
import { FAMILIES, sharedFamily } from "./families";

// Part 2 of docs/IDEA.md, "Caminos": find people in the pool who started where the seeker is and
// then moved, and group their stories into destinations the seeker can choose from.
// Rule: nothing is invented. Every number comes from dated stages.

const isCurrent = (st: Stage) => st.to === null;

/** Today's job. Some people hold two at once (25 of 200 in the kit): take the one started last. */
export function currentStage(m: Mentor): Stage | null {
  const open = m.stages.filter(isCurrent);
  if (open.length) return open.reduce((a, b) => (b.from >= a.from ? b : a));
  return m.stages[m.stages.length - 1] ?? null;
}

type Level = "role" | "family" | "area";

/**
 * How a stage matches the seeker's origin: same job, same kind of job in the same sector (a bank
 * manager and an insurance salesman both sell to clients), same sector only, or not at all.
 */
function stageMatch(st: Stage, origin: Origin): Level | null {
  if (origin.title && sameRole(st.title, origin.title)) return "role";
  if (!origin.area || st.area !== origin.area) return null;
  if (origin.title && sharedFamily(origin.title, st.title)) return "family";
  return "area";
}

/** Below this many close stories (same job or same kind of job), sector-only ones are shown too. */
export const MIN_CLOSE = 3;

export const sameEducation = (a: string, b: string) => dice(a, b) >= 0.5;

/** Did this person start where the seeker is? Used for the base ("k of N"). */
export function startedAtOrigin(m: Mentor, origin: Origin, levels: Level[] = ["role", "family", "area"]): boolean {
  if (origin.title || origin.area) return m.stages.some((st) => levels.includes(stageMatch(st, origin) as Level));
  return !!origin.education && sameEducation(m.education, origin.education);
}

/**
 * The mentor's move out of the seeker's origin, or null if they never were there or never left.
 * Origin by job or sector: the last stage there, and today they work in another sector.
 * Origin by degree only (students): their whole path from the first job.
 */
export function storyOf(m: Mentor, origin: Origin): Story | null {
  const current = currentStage(m);
  if (!current) return null;

  let originIndex = -1;
  let originMatch: Story["originMatch"] = "area";
  if (origin.title || origin.area) {
    // Prefer the last stage with the same role; otherwise the last stage in the same sector.
    for (const level of ["role", "family", "area"] as const) {
      for (let i = m.stages.length - 1; i >= 0; i--) {
        if (stageMatch(m.stages[i], origin) === level) {
          originIndex = i;
          originMatch = level;
          break;
        }
      }
      if (originIndex >= 0) break;
    }
    if (originIndex < 0) return null;
    const from = m.stages[originIndex];
    // They must have left: today in another sector, and the origin is not their current job.
    if (from === current || current.area === from.area) return null;
  } else if (origin.education && sameEducation(m.education, origin.education)) {
    originIndex = 0;
    originMatch = "education";
  } else {
    return null;
  }

  // Arrival: the first stage of the run of stages in the current sector that ends today.
  const currentIndex = m.stages.indexOf(current);
  let arrivalIndex = currentIndex;
  while (arrivalIndex - 1 > originIndex && m.stages[arrivalIndex - 1].area === current.area) arrivalIndex--;
  if (originMatch === "education" && arrivalIndex === originIndex) arrivalIndex = currentIndex;

  const originStage = m.stages[originIndex];
  const arrival = m.stages[arrivalIndex];
  const left = originMatch === "education" ? originStage.from : (originStage.to ?? arrival.from);
  return {
    mentorId: m.id,
    origin: originStage,
    originIndex,
    originMatch,
    ...(originMatch === "family" ? { originFamily: FAMILIES[sharedFamily(origin.title!, originStage.title)!].label } : {}),
    bridges: m.stages.slice(originIndex + 1, arrivalIndex),
    arrival,
    current,
    destination: current.area,
    monthsToMove: Math.max(0, monthsBetween(left, arrival.from)),
    monthsSinceArrival: Math.max(0, monthsBetween(arrival.from, NOW)),
  };
}

const usable = (m: Mentor, seeker: Seeker) => !(seeker.excludeIds ?? []).includes(m.id);

/** Most common first step after the origin, grouping titles that name the same job. */
function commonBridge(stories: Story[]): { title: string; count: number } | null {
  const groups: { title: string; count: number }[] = [];
  for (const s of stories) {
    const first = s.bridges[0];
    if (!first) continue;
    const g = groups.find((x) => sameRole(x.title, first.title));
    if (g) g.count++;
    else groups.push({ title: first.title, count: 1 });
  }
  groups.sort((a, b) => b.count - a.count);
  const top = groups[0];
  if (!top) return null;
  // One person's step is a story, not a pattern: only call it "the" bridge when 2+ share it,
  // or when the destination has a single story.
  return top.count >= 2 || stories.length === 1 ? top : null;
}

function matchesHint(it: Itinerary, hint?: string): boolean {
  if (!hint) return false;
  return overlap(hint, it.destination) >= 0.5 || it.currentTitles.some((t) => overlap(hint, t) >= 0.5);
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** All destinations reached by people who started where the seeker is, best first. */
export function discover(seeker: Seeker, pool: Mentor[]): Itinerary[] {
  const people = pool.filter((m) => usable(m, seeker));
  const all = people.map((m) => storyOf(m, seeker.origin)).filter((s): s is Story => s !== null);
  // Start from the same place: same job or same kind of job. Sector-only matches (a data scientist
  // at the seeker's bank) only when there are too few of those; the page labels each one.
  const close = all.filter((s) => s.originMatch === "role" || s.originMatch === "family");
  const closeOnly = close.length >= MIN_CLOSE;
  const stories = closeOnly ? close : all;
  const base = people.filter((m) => startedAtOrigin(m, seeker.origin, closeOnly ? ["role", "family"] : undefined)).length;

  const byDest = new Map<string, Story[]>();
  for (const s of stories) byDest.set(s.destination, [...(byDest.get(s.destination) ?? []), s]);

  const avoid = new Set(seeker.avoidSectors ?? []);
  const its: Itinerary[] = [...byDest.entries()].filter(([d]) => !avoid.has(d)).map(([destination, ss]) => {
    // Inside a destination: closest origin first, then most recent arrival.
    const sorted = [...ss].sort(
      (a, b) =>
        rankOrigin(a) - rankOrigin(b) || a.monthsSinceArrival - b.monthsSinceArrival || a.mentorId.localeCompare(b.mentorId),
    );
    return {
      destination,
      count: ss.length,
      base,
      bridge: commonBridge(ss),
      directJumps: ss.filter((s) => s.bridges.length === 0).length,
      medianYearsToMove: years(median(ss.map((s) => s.monthsToMove))),
      recentCount: ss.filter((s) => s.monthsSinceArrival <= 36).length,
      companyKinds: uniq(sorted.map((s) => s.current.companyKind)).slice(0, 3),
      currentTitles: uniq(sorted.map((s) => s.current.title)),
      fit: destinationFit(sorted, seeker),
      stories: sorted,
    };
  });

  return its.sort(
    (a, b) =>
      Number(matchesHint(b, seeker.destinationHint)) - Number(matchesHint(a, seeker.destinationHint)) ||
      rankScore(b) - rankScore(a) ||
      b.count - a.count ||
      b.recentCount - a.recentCount ||
      roleShare(b) - roleShare(a) ||
      a.destination.localeCompare(b.destination),
  );
}

/** Average fit of today's jobs in a destination with the seeker's work style, and the reasons. */
function destinationFit(stories: Story[], seeker: Seeker): Itinerary["fit"] {
  if (!seeker.workStyle) return { score: 0, why: [] };
  const fits = stories.map((s) => jobFit(seeker.workStyle, s.current.title, s.current.companyKind, s.destination));
  const score = Math.round((fits.reduce((t, f) => t + f.score, 0) / stories.length) * 10) / 10;
  const counts = new Map<string, number>();
  for (const f of fits) for (const w of new Set(f.why.map((x) => x.text))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const why = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `${t} (${n} of ${stories.length})`);
  return { score, why };
}

// More people who did it is better evidence; a better fit with what they like weighs double.
const rankScore = (it: Itinerary) => it.count + 2 * it.fit.score;

const rankOrigin = (s: Story) => ({ role: 0, family: 1, area: 2, education: 3 })[s.originMatch];
const roleShare = (it: Itinerary) => it.stories.filter((s) => s.originMatch === "role").length / it.count;
