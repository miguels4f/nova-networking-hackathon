// Shared shapes for part 2 of docs/IDEA.md (Caminos + "Cómo elegimos al mentor").
// Any mentor pool (the organisers' kit, Nova Recruiter profiles, alumni) is turned into Mentor[]
// by an adapter; everything else in this module only sees these types.
import type { WorkStyle } from "./workstyle";

/** Year and month, "YYYY-MM". */
export type YearMonth = string;

export type Stage = {
  title: string;
  area: string; // sector, e.g. "Finanzas y seguros"
  companyKind: string; // what the company is, never needed to be its name
  city: string;
  from: YearMonth;
  to: YearMonth | null; // null = current job
};

export type Mentor = {
  id: string;
  source: "kit" | "nova" | "alumni";
  education: string; // degree(s) as one string; university when the source has it
  city: string;
  stages: Stage[]; // oldest first
  canHelpWith?: string; // what they say they can help with (kit P22, onboarding answer)
  story?: string; // their career in their own words, and what changed lately (kit trayectoria + cambios_recientes)
  answersWhen?: string; // what makes them answer a stranger (kit P25)
  inboundPerMonth?: string; // how many cold messages they get (kit P24 bucket)
  requestsThisMonth?: number; // requests we already sent them
  capPerMonth?: number; // the cap they chose at onboarding
  optedOut?: boolean; // asked not to receive more requests
};

/** Where the seeker is today. At least one field. */
export type Origin = { area?: string; title?: string; education?: string };

export type Seeker = {
  origin: Origin;
  city?: string;
  destinationHint?: string; // free text: a sector or a job title, if they already have one
  avoidSectors?: string[]; // sectors they said they don't want (from the interview)
  workStyle?: WorkStyle; // what energises and drains them at work (from the interview)
  question?: string; // their own words, carried to the mentor as is
  about?: string; // what moves them, what holds them back, likes, limits (from the interview), one line each
  excludeIds?: string[]; // themselves, mentors who already said no
};

/** One person's move: where they started (the seeker's origin), the steps in between, and today. */
export type Story = {
  mentorId: string;
  origin: Stage; // the stage that matches the seeker's origin
  originIndex: number; // index of that stage in mentor.stages
  originMatch: "role" | "family" | "area" | "education";
  originFamily?: string; // when originMatch is "family": what the two jobs share ("trato comercial con clientes")
  bridges: Stage[]; // stages between the origin and the first stage in the destination
  arrival: Stage; // first stage in the destination sector
  current: Stage;
  destination: string; // destination sector (current stage area)
  monthsToMove: number; // from leaving the origin to arriving in the destination
  monthsSinceArrival: number;
};

/** Stories grouped by destination: one possible new path for the seeker. */
export type Itinerary = {
  destination: string;
  count: number; // people who did it
  base: number; // people in the pool who started where the seeker is
  bridge: { title: string; count: number } | null; // most common first step, null if most jumped directly
  directJumps: number;
  medianYearsToMove: number;
  recentCount: number; // arrived in the last 3 years
  companyKinds: string[];
  currentTitles: string[];
  fit: { score: number; why: string[] }; // how today's jobs in this destination fit their work style
  stories: Story[];
};

/** A reason must cite one field of the mentor's profile; reasons that cite nothing are dropped. */
export type Reason = { text: string; field: string; value: string };

export type Match = {
  mentorId: string;
  score: number;
  reasons: Reason[];
  story: Story;
  rankedBy: "rules" | "claude";
};
