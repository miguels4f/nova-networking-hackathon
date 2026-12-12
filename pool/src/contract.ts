// The mentor pool contract with caminos (caminos/README.md, "The mentor pool contract").
// COPY of Stage and Mentor from caminos/src/types.ts (branch claude/project-thread-8fag76) until
// caminos is on main. When it lands, replace the copies with:
//   export type { Mentor, Stage, YearMonth } from "../../caminos/src/types";
// and keep PoolStage / PoolMentor below. Do not change the copied shapes here: change caminos.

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
  inboundPerMonth?: string; // how many cold messages they get (kit P24 bucket)
  requestsThisMonth?: number; // requests we already sent them
  capPerMonth?: number; // the cap they chose at onboarding
  optedOut?: boolean; // asked not to receive more requests
};

/** What the pool exports: a Mentor whose stages also carry the finer sector tag and the seniority. */
export type PoolStage = Stage & { sector?: string; seniority?: string };
export type PoolMentor = Omit<Mentor, "stages"> & { stages: PoolStage[] };
