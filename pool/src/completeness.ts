import { all, get, parseJsonArray, type Db } from "./db";
import { personOptedOut } from "./suppression";
import { AREAS, type Completeness, type Level, type MissingField, type StageRow } from "./types";

// Per person: which level (ready, B, C) and what is missing. Mentor-facing matching gaps (education,
// current_job, job_dates, city) make level C. job_area is derivable (normalisation) and never
// triggers C. email is an outreach gap. help, calls_per_month and audience are the onboarding gaps.

const sourceRank = (source: string) => (source === "mentor" ? 0 : source === "nova" ? 1 : source.startsWith("community:") ? 2 : 3);

/**
 * The trajectory to use: the first source by precedence mentor > nova > community > kit that has a
 * real trajectory (two or more stages). A source with only a current job (the usual alumni export)
 * is a fallback: it is used only when no source has a trajectory, so it never replaces one.
 */
export function chooseStages(db: Db, personId: string): { source: string; stages: StageRow[] } | null {
  const rows = all<StageRow>(db, "SELECT * FROM stage WHERE person_id = ? ORDER BY ord", personId);
  const count = (source: string) => rows.filter((r) => r.source === source).length;
  const sources = [...new Set(rows.map((r) => r.source))].sort((a, b) => sourceRank(a) - sourceRank(b) || a.localeCompare(b));
  const source = sources.find((s) => count(s) >= 2) ?? sources[0];
  return source ? { source, stages: rows.filter((r) => r.source === source) } : null;
}

type ProfileRow = { help_types: string | null; topic: string | null; calls_per_month: number | null; audience: string | null; confirmed_at: string | null };

export const getProfile = (db: Db, personId: string) =>
  get<ProfileRow>(db, "SELECT help_types, topic, calls_per_month, audience, confirmed_at FROM mentor_profile WHERE person_id = ?", personId);

const MATCHING_GAPS: MissingField[] = ["education", "current_job", "job_dates", "city"];

export function completeness(db: Db, personId: string): Completeness {
  const missing: MissingField[] = [];
  const person = get<{ city: string | null }>(db, "SELECT city FROM person WHERE id = ?", personId);
  if (!person) throw new Error(`Unknown person ${personId}`);

  if (!get(db, "SELECT 1 AS x FROM education WHERE person_id = ? LIMIT 1", personId)) missing.push("education");

  const stages = chooseStages(db, personId)?.stages ?? [];
  if (!stages.some((s) => s.is_current)) missing.push("current_job");
  // A missing end on a past job would be read as "still there" by caminos, so it counts as a gap.
  if (stages.some((s) => !s.from_ym || (!s.is_current && !s.to_ym))) missing.push("job_dates");
  if (stages.some((s) => !(AREAS as readonly string[]).includes(s.area ?? ""))) missing.push("job_area");
  if (!person.city?.trim()) missing.push("city");

  const hasEmail = !!get(db, "SELECT 1 AS x FROM contact WHERE person_id = ? AND kind = 'email' LIMIT 1", personId);
  const contactable = hasEmail && !personOptedOut(db, personId);
  if (!contactable) missing.push("email");

  const profile = getProfile(db, personId);
  const helpTypes = parseJsonArray(profile?.help_types);
  const audience = parseJsonArray(profile?.audience);
  if (!profile?.topic?.trim() && !helpTypes.length) missing.push("help");
  if (profile?.calls_per_month == null) missing.push("calls_per_month");
  if (!audience.length) missing.push("audience");

  const ordered = (Object.keys(ORDER) as MissingField[]).filter((m) => missing.includes(m));
  const level: Level = ordered.some((m) => MATCHING_GAPS.includes(m))
    ? "C"
    : profile?.confirmed_at && !ordered.some((m) => ["help", "calls_per_month", "audience"].includes(m))
      ? "ready"
      : "B";
  return { personId, level, matchable: level !== "C" && !ordered.includes("job_area"), contactable, missing: ordered };
}

const ORDER: Record<MissingField, number> = {
  education: 0, current_job: 1, job_dates: 2, job_area: 3, city: 4, email: 5, help: 6, calls_per_month: 7, audience: 8,
};

/** Every person who can be a mentor. */
export function allCompleteness(db: Db): Completeness[] {
  return all<{ id: string }>(db, `SELECT id FROM person WHERE roles LIKE '%"mentor"%' ORDER BY id`).map((p) => completeness(db, p.id));
}
