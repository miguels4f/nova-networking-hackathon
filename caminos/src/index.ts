// Public surface of part 2 (Caminos + mentor match). The app imports from here only.
export type { Itinerary, Match, Mentor, Origin, Reason, Seeker, Stage, Story } from "./types";
export { discover, storyOf, startedAtOrigin } from "./discover";
export { matchByRules, scoreMentor, reasonIsGrounded, fieldValue, available } from "./match";
export { rerank, MODEL } from "./claude";
export { kitMentors, kitSeeker, kitProfile } from "./kit";

import type { Match, Mentor, Seeker } from "./types";
import { matchByRules } from "./match";
import { rerank } from "./claude";

/** Step 2 of the flow: the seeker chose a destination (and maybe a bridge). Rules, then Claude. */
export async function matchMentors(
  seeker: Seeker,
  pool: Mentor[],
  opts: { destination: string; bridge?: string; useClaude?: boolean; limit?: number },
): Promise<Match[]> {
  const byRules = matchByRules(seeker, pool, { ...opts, limit: Math.max(opts.limit ?? 10, 10) });
  const ranked = opts.useClaude ? await rerank(seeker, byRules, pool, opts) : byRules;
  return ranked.slice(0, opts.limit ?? 10);
}
