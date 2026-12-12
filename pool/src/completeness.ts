import { all, get, getSecret, parseJsonArray, type Db } from "./db";
import { emailHash, personOptedOut } from "./suppression";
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
export function pickStages(rows: StageRow[]): { source: string; stages: StageRow[] } | null {
  const count = (source: string) => rows.filter((r) => r.source === source).length;
  const sources = [...new Set(rows.map((r) => r.source))].sort((a, b) => sourceRank(a) - sourceRank(b) || a.localeCompare(b));
  const source = sources.find((s) => count(s) >= 2) ?? sources[0];
  return source ? { source, stages: rows.filter((r) => r.source === source) } : null;
}

export async function chooseStages(db: Db, personId: string): Promise<{ source: string; stages: StageRow[] } | null> {
  return pickStages(await all<StageRow>(db, "SELECT * FROM pool_stage WHERE person_id = ? ORDER BY ord", personId));
}

export type ProfileRow = {
  help_types: string | null;
  topic: string | null;
  calls_per_month: number | null;
  audience: string | null;
  confirmed_at: string | null;
  inbound_per_month?: string | null; // only the bulk read (loadMentorFacts) fetches it
};

export const getProfile = (db: Db, personId: string) =>
  get<ProfileRow>(db, "SELECT help_types, topic, calls_per_month, audience, confirmed_at FROM pool_mentor_profile WHERE person_id = ?", personId);

const MATCHING_GAPS: MissingField[] = ["education", "current_job", "job_dates", "city"];

/** Everything completeness needs about one person, read once. One person (completeness) or all mentors (loadMentorFacts) fill the same shape. */
export type PersonFacts = {
  personId: string;
  city: string | null;
  hasEducation: boolean;
  stageRows: StageRow[];
  hasEmail: boolean;
  optedOut: boolean;
  profile: ProfileRow | undefined;
};

export function completenessOf(f: PersonFacts): Completeness {
  const missing: MissingField[] = [];
  if (!f.hasEducation) missing.push("education");

  const stages = pickStages(f.stageRows)?.stages ?? [];
  if (!stages.some((s) => s.is_current)) missing.push("current_job");
  // A missing end on a past job would be read as "still there" by caminos, so it counts as a gap.
  if (stages.some((s) => !s.from_ym || (!s.is_current && !s.to_ym))) missing.push("job_dates");
  if (stages.some((s) => !(AREAS as readonly string[]).includes(s.area ?? ""))) missing.push("job_area");
  if (!f.city?.trim()) missing.push("city");

  const contactable = f.hasEmail && !f.optedOut;
  if (!contactable) missing.push("email");

  const profile = f.profile;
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
  return { personId: f.personId, level, matchable: level !== "C" && !ordered.includes("job_area"), contactable, missing: ordered };
}

export async function completeness(db: Db, personId: string): Promise<Completeness> {
  const person = await get<{ city: string | null }>(db, "SELECT city FROM pool_person WHERE id = ?", personId);
  if (!person) throw new Error(`Unknown person ${personId}`);
  return completenessOf({
    personId,
    city: person.city,
    hasEducation: !!(await get(db, "SELECT 1 AS x FROM pool_education WHERE person_id = ? LIMIT 1", personId)),
    stageRows: await all<StageRow>(db, "SELECT * FROM pool_stage WHERE person_id = ? ORDER BY ord", personId),
    hasEmail: !!(await get(db, "SELECT 1 AS x FROM pool_contact WHERE person_id = ? AND kind = 'email' LIMIT 1", personId)),
    optedOut: await personOptedOut(db, personId),
    profile: await getProfile(db, personId),
  });
}

const group = <T extends { person_id: string }>(rows: T[]): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const r of rows) (out.get(r.person_id) ?? out.set(r.person_id, []).get(r.person_id)!).push(r);
  return out;
};

/**
 * The facts of every mentor, with one read per table instead of a handful of queries per person: over the
 * network the difference is minutes against seconds. Same answers as completeness(), person by person.
 */
export async function loadMentorFacts(db: Db): Promise<PersonFacts[]> {
  const [people, educated, stages, emails, suppressed, profiles, secret] = await Promise.all([
    all<{ id: string; city: string | null }>(db, `SELECT id, city FROM pool_person WHERE roles LIKE '%"mentor"%' ORDER BY id`),
    all<{ person_id: string }>(db, "SELECT DISTINCT person_id FROM pool_education"),
    all<StageRow>(db, "SELECT * FROM pool_stage ORDER BY ord"),
    all<{ person_id: string; value: string }>(db, "SELECT person_id, value FROM pool_contact WHERE kind = 'email'"),
    all<{ email_hash: string; person_id: string | null }>(db, "SELECT email_hash, person_id FROM pool_suppression"),
    all<ProfileRow & { person_id: string }>(db, "SELECT person_id, help_types, topic, calls_per_month, audience, confirmed_at, inbound_per_month FROM pool_mentor_profile"),
    getSecret(db),
  ]);
  const hasEducation = new Set(educated.map((r) => r.person_id));
  const stageRows = group(stages);
  const emailsOf = group(emails);
  const hashes = new Set(suppressed.map((r) => r.email_hash));
  const optedOutIds = new Set(suppressed.flatMap((r) => (r.person_id ? [r.person_id] : [])));
  const profileOf = new Map(profiles.map((p) => [p.person_id, p]));
  return people.map((p) => {
    const own = emailsOf.get(p.id) ?? [];
    return {
      personId: p.id,
      city: p.city,
      hasEducation: hasEducation.has(p.id),
      stageRows: stageRows.get(p.id) ?? [],
      hasEmail: own.length > 0,
      optedOut: optedOutIds.has(p.id) || own.some((e) => hashes.has(emailHash(e.value, secret))),
      profile: profileOf.get(p.id),
    };
  });
}

const ORDER: Record<MissingField, number> = {
  education: 0, current_job: 1, job_dates: 2, job_area: 3, city: 4, email: 5, help: 6, calls_per_month: 7, audience: 8,
};

/** Every person who can be a mentor. */
export async function allCompleteness(db: Db): Promise<Completeness[]> {
  return (await loadMentorFacts(db)).map(completenessOf);
}
