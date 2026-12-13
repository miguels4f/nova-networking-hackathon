import { asSeniority } from "./types";
import { all, clock, daysAgo, get, parseJsonArray, type Db } from "./db";
import { completenessOf, getProfile, loadMentorFacts, pickStages, type ProfileRow } from "./completeness";
import { scrubCompany } from "./guard";
import { NO_SHOW_DAYS } from "./reminders";
import type { PoolMentor, PoolStage } from "./contract";
import type { MentorCard, StageRow } from "./types";

// Export: the store -> PoolMentor[] (caminos' Mentor plus the finer sector). Only people complete
// enough to match are exported; matching never sees invented values. A mentor a seeker reported as a no-show in the
// last 30 days is left out (reminders.ts recordNoShow).

type EduRow = { source: string; degree_raw: string; degree: string | null; university: string | null };

const eduRank = (source: string) => (source === "mentor" ? 0 : source === "nova" ? 1 : source.startsWith("community:") ? 2 : 3);

type Degree = { name: string; university: string | null };

/** Degrees, canonical when normalised, deduplicated across sources (a university found anywhere is kept). Rows in seq order. */
function degreesOf(rows: EduRow[]): Degree[] {
  const byKey = new Map<string, Degree>();
  for (const r of [...rows].sort((a, b) => eduRank(a.source) - eduRank(b.source))) {
    const name = r.degree ?? r.degree_raw;
    const key = name.toLowerCase();
    const prev = byKey.get(key);
    if (!prev) byKey.set(key, { name, university: r.university });
    else prev.university ??= r.university;
  }
  return [...byKey.values()];
}

const SELECT_EDU = "SELECT source, degree_raw, degree, university FROM pool_education WHERE person_id = ? ORDER BY seq";

export async function educationEntries(db: Db, personId: string): Promise<Degree[]> {
  return degreesOf(await all<EduRow>(db, SELECT_EDU, personId));
}

const degreeLabel = (e: Degree) => (e.university ? `${e.name} (${e.university})` : e.name);

/** Degrees as "Name (University)". */
export const educationList = async (db: Db, personId: string): Promise<string[]> => (await educationEntries(db, personId)).map(degreeLabel);

/** Where the person came from: kit, Nova, or any community ("alumni"). */
const originOf = (sources: string[]): PoolMentor["source"] => (sources.includes("kit") ? "kit" : sources.includes("nova") ? "nova" : "alumni");

type RequestCounts = { open: number; all: number };

/** Not onboarded: cap 1, counting open requests of the last 30 days. Onboarded: 2 x calls per month, counting every request of the last 30 days. */
function capsOf(profile: ProfileRow | undefined, counts: RequestCounts): { requestsThisMonth: number; capPerMonth: number } {
  const onboarded = !!profile?.confirmed_at && profile.calls_per_month != null;
  // Open requests count for 30 days: one that is never answered must not block a mentor for good.
  if (!onboarded) return { requestsThisMonth: counts.open, capPerMonth: 1 };
  return { requestsThisMonth: counts.all, capPerMonth: 2 * profile.calls_per_month! };
}

/** Requests and cap this month, the same numbers for the export and the request flow. */
export async function mentorCaps(db: Db, personId: string): Promise<{ requestsThisMonth: number; capPerMonth: number }> {
  const row = await get<{ open_n: string | number | null; n: number }>(
    db,
    "SELECT SUM(status = 'sent') AS open_n, COUNT(*) AS n FROM pool_request WHERE mentor_id = ? AND created_at >= ?",
    personId,
    daysAgo(30),
  );
  return capsOf(await getProfile(db, personId), { open: Number(row?.open_n ?? 0), all: Number(row?.n ?? 0) });
}

function exportStages(rows: StageRow[], personCity: string): PoolStage[] {
  return [...(pickStages(rows)?.stages ?? [])]
    .sort((a, b) => (a.from_ym ?? "").localeCompare(b.from_ym ?? "") || a.ord - b.ord)
    .map((s) => ({
      // The employer never leaves the pool: caminos sends titles to Claude. A title that was only the employer's name becomes a neutral one.
      title: scrubCompany(s.title, s.company) || "Puesto",
      area: s.area ?? "",
      ...(s.sector ? { sector: s.sector } : {}),
      ...(asSeniority(s.seniority) ? { seniority: asSeniority(s.seniority) } : {}), // Desconocido is never exported
      companyKind: s.company_kind ?? "",
      city: s.city ?? personCity,
      from: s.from_ym ?? "",
      to: s.is_current ? null : s.to_ym,
    }));
}

function canHelpOf(p: ProfileRow | undefined): string | undefined {
  const parts = [p?.topic?.trim(), parseJsonArray(p?.help_types).join(", ")].filter(Boolean);
  return parts.length ? parts.join(". ") : undefined;
}

/**
 * The export. Each table is read once and the list is assembled in memory (about ten queries whatever the
 * number of mentors); per person it would be thousands, which over the network is minutes.
 */
export async function poolMentors(db: Db): Promise<PoolMentor[]> {
  const matchable = (await loadMentorFacts(db)).filter((f) => completenessOf(f).matchable);
  const [eduRows, sourceRows, requestRows, noShows] = await Promise.all([
    all<EduRow & { person_id: string }>(db, "SELECT person_id, source, degree_raw, degree, university FROM pool_education ORDER BY seq"),
    all<{ person_id: string; source: string }>(db, "SELECT person_id, source FROM pool_source_record"),
    all<{ mentor_id: string; open_n: string | number | null; n: number }>(
      db,
      "SELECT mentor_id, SUM(status = 'sent') AS open_n, COUNT(*) AS n FROM pool_request WHERE created_at >= ? GROUP BY mentor_id",
      daysAgo(30),
    ),
    // A no-show reported by a seeker keeps the mentor out of the list for NO_SHOW_DAYS days (the talk: do not introduce the same person again next week).
    all<{ mentor_id: string }>(db, "SELECT DISTINCT mentor_id FROM pool_request WHERE no_show_by = 'mentor' AND no_show_at >= ?", new Date(clock().getTime() - NO_SHOW_DAYS * 24 * 60 * 60_000).toISOString()),
  ]);
  const noShow = new Set(noShows.map((r) => r.mentor_id));
  const education = new Map<string, EduRow[]>();
  for (const r of eduRows) (education.get(r.person_id) ?? education.set(r.person_id, []).get(r.person_id)!).push(r);
  const sources = new Map<string, string[]>();
  for (const r of sourceRows) (sources.get(r.person_id) ?? sources.set(r.person_id, []).get(r.person_id)!).push(r.source);
  const requests = new Map(requestRows.map((r) => [r.mentor_id, { open: Number(r.open_n ?? 0), all: Number(r.n) }]));
  return matchable.filter((f) => !noShow.has(f.personId)).map((f) => ({
    id: f.personId,
    source: originOf(sources.get(f.personId) ?? []),
    education: degreesOf(education.get(f.personId) ?? []).map(degreeLabel).join(" + "),
    city: f.city!,
    stages: exportStages(f.stageRows, f.city!),
    canHelpWith: canHelpOf(f.profile),
    inboundPerMonth: f.profile?.inbound_per_month || undefined,
    ...capsOf(f.profile, requests.get(f.personId) ?? { open: 0, all: 0 }),
    optedOut: f.optedOut,
  }));
}

/** Name and contacts, for the UI and the email sender only. */
export async function mentorCard(db: Db, personId: string): Promise<MentorCard> {
  const p = await get<{ name: string | null; city: string | null }>(db, "SELECT name, city FROM pool_person WHERE id = ?", personId);
  if (!p) throw new Error(`Unknown person ${personId}`);
  const contacts = await all<{ kind: string; value: string }>(db, "SELECT kind, value FROM pool_contact WHERE person_id = ? ORDER BY kind, value", personId);
  return {
    id: personId,
    name: p.name,
    emails: contacts.filter((c) => c.kind === "email").map((c) => c.value),
    phones: contacts.filter((c) => c.kind === "phone").map((c) => c.value),
    city: p.city,
    communities: (await all<{ community_id: string }>(db, "SELECT community_id FROM pool_membership WHERE person_id = ? ORDER BY community_id", personId)).map((m) => m.community_id),
  };
}
