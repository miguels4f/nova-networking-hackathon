import { all, daysAgo, get, parseJsonArray, type Db } from "./db";
import { allCompleteness, chooseStages, getProfile } from "./completeness";
import { personOptedOut } from "./suppression";
import type { PoolMentor, PoolStage } from "./contract";
import type { MentorCard } from "./types";

// Export: the store -> PoolMentor[] (caminos' Mentor plus the finer sector). Only people complete
// enough to match are exported; matching never sees invented values.

type EduRow = { source: string; degree_raw: string; degree: string | null; university: string | null };

const eduRank = (source: string) => (source === "mentor" ? 0 : source === "nova" ? 1 : source.startsWith("community:") ? 2 : 3);

type Degree = { name: string; university: string | null };

/** Degrees, canonical when normalised, deduplicated across sources (a university found anywhere is kept). */
export function educationEntries(db: Db, personId: string): Degree[] {
  const rows = all<EduRow>(db, "SELECT source, degree_raw, degree, university FROM education WHERE person_id = ? ORDER BY rowid", personId).sort(
    (a, b) => eduRank(a.source) - eduRank(b.source),
  );
  const byKey = new Map<string, Degree>();
  for (const r of rows) {
    const name = r.degree ?? r.degree_raw;
    const key = name.toLowerCase();
    const prev = byKey.get(key);
    if (!prev) byKey.set(key, { name, university: r.university });
    else prev.university ??= r.university;
  }
  return [...byKey.values()];
}

/** Degrees as "Name (University)". */
export const educationList = (db: Db, personId: string): string[] =>
  educationEntries(db, personId).map((e) => (e.university ? `${e.name} (${e.university})` : e.name));

/** Where the person came from: kit, Nova, or any community ("alumni"). */
function originSource(db: Db, personId: string): PoolMentor["source"] {
  const sources = all<{ source: string }>(db, "SELECT source FROM source_record WHERE person_id = ?", personId).map((r) => r.source);
  return sources.includes("kit") ? "kit" : sources.includes("nova") ? "nova" : "alumni";
}

/** Requests and cap this month, the same numbers for the export and the request flow. */
export function mentorCaps(db: Db, personId: string): { requestsThisMonth: number; capPerMonth: number } {
  const profile = getProfile(db, personId);
  const onboarded = !!profile?.confirmed_at && profile.calls_per_month != null;
  const count = (sql: string, ...p: string[]) => get<{ n: number }>(db, sql, personId, ...p)!.n;
  if (!onboarded) {
    // Open requests count for 30 days: one that is never answered must not block a mentor for good.
    return { requestsThisMonth: count("SELECT COUNT(*) AS n FROM request WHERE mentor_id = ? AND status = 'sent' AND created_at >= ?", daysAgo(30)), capPerMonth: 1 };
  }
  return {
    requestsThisMonth: count("SELECT COUNT(*) AS n FROM request WHERE mentor_id = ? AND created_at >= ?", daysAgo(30)),
    capPerMonth: 2 * profile.calls_per_month!,
  };
}

function exportStages(db: Db, personId: string, personCity: string): PoolStage[] {
  const chosen = chooseStages(db, personId)?.stages ?? [];
  return [...chosen]
    .sort((a, b) => (a.from_ym ?? "").localeCompare(b.from_ym ?? "") || a.ord - b.ord)
    .map((s) => ({
      title: s.title,
      area: s.area ?? "",
      ...(s.sector ? { sector: s.sector } : {}),
      ...(s.seniority ? { seniority: s.seniority } : {}),
      companyKind: s.company_kind ?? "",
      city: s.city ?? personCity,
      from: s.from_ym ?? "",
      to: s.is_current ? null : s.to_ym,
    }));
}

function canHelpWith(db: Db, personId: string): string | undefined {
  const p = getProfile(db, personId);
  const parts = [p?.topic?.trim(), parseJsonArray(p?.help_types).join(", ")].filter(Boolean);
  return parts.length ? parts.join(". ") : undefined;
}

export function poolMentors(db: Db): PoolMentor[] {
  return allCompleteness(db)
    .filter((c) => c.matchable)
    .map((c) => {
      const person = get<{ city: string }>(db, "SELECT city FROM person WHERE id = ?", c.personId)!;
      const inbound = get<{ inbound_per_month: string | null }>(db, "SELECT inbound_per_month FROM mentor_profile WHERE person_id = ?", c.personId)?.inbound_per_month;
      return {
        id: c.personId,
        source: originSource(db, c.personId),
        education: educationList(db, c.personId).join(" + "),
        city: person.city,
        stages: exportStages(db, c.personId, person.city),
        canHelpWith: canHelpWith(db, c.personId),
        inboundPerMonth: inbound || undefined,
        ...mentorCaps(db, c.personId),
        optedOut: personOptedOut(db, c.personId),
      };
    });
}

/** Name and contacts, for the UI and the email sender only. */
export function mentorCard(db: Db, personId: string): MentorCard {
  const p = get<{ name: string | null; city: string | null }>(db, "SELECT name, city FROM person WHERE id = ?", personId);
  if (!p) throw new Error(`Unknown person ${personId}`);
  const contacts = all<{ kind: string; value: string }>(db, "SELECT kind, value FROM contact WHERE person_id = ? ORDER BY kind, value", personId);
  return {
    id: personId,
    name: p.name,
    emails: contacts.filter((c) => c.kind === "email").map((c) => c.value),
    phones: contacts.filter((c) => c.kind === "phone").map((c) => c.value),
    city: p.city,
    communities: all<{ community_id: string }>(db, "SELECT community_id FROM membership WHERE person_id = ? ORDER BY community_id", personId).map((m) => m.community_id),
  };
}
