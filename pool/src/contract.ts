// The mentor pool contract with caminos (caminos/README.md, "The mentor pool contract").
// The shapes belong to caminos: change them there, not here.
import type { Mentor, Stage } from "../../caminos/src/types";

export type { Mentor, Stage, YearMonth } from "../../caminos/src/types";

/** What the pool exports: a Mentor whose stages also carry the finer sector tag and the seniority. */
export type PoolStage = Stage & { sector?: string; seniority?: string };
export type PoolMentor = Omit<Mentor, "stages"> & { stages: PoolStage[] };
