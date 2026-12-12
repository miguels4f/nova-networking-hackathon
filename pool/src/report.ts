import { all, get, type Db } from "./db";
import { allCompleteness } from "./completeness";
import { personOptedOut } from "./suppression";
import type { Level, MissingField } from "./types";

// Counts only: no names, no contacts. The university report and `npm run status` read from here.

export type CommunityReport = {
  communityId: string;
  members: number;
  matchable: number;
  byLevel: Record<Level, number>;
  requests: number;
  accepted: number;
  meetings: number;
  secondConversations: number;
  roleSwitches: number;
};

const n = (db: Db, sql: string, ...p: string[]) => get<{ n: number }>(db, sql, ...p)!.n;

export function reportCommunity(db: Db, communityId: string): CommunityReport {
  const members = "SELECT person_id FROM membership WHERE community_id = ?";
  const ids = new Set(all<{ person_id: string }>(db, members, communityId).map((r) => r.person_id));
  const levels = allCompleteness(db).filter((c) => ids.has(c.personId));
  const byLevel: Record<Level, number> = { ready: 0, B: 0, C: 0 };
  for (const c of levels) byLevel[c.level]++;
  const pairs = all<{ k: number }>(
    db,
    `SELECT COUNT(*) AS k FROM event WHERE type = 'meeting_held' AND person_id IN (${members})
     GROUP BY person_id, json_extract(data, '$.seekerId')`,
    communityId,
  );
  return {
    communityId,
    members: n(db, "SELECT COUNT(*) AS n FROM membership WHERE community_id = ?", communityId),
    matchable: levels.filter((c) => c.matchable).length,
    byLevel,
    requests: n(db, `SELECT COUNT(*) AS n FROM request WHERE mentor_id IN (${members})`, communityId),
    accepted: n(db, `SELECT COUNT(*) AS n FROM request WHERE status = 'accepted' AND mentor_id IN (${members})`, communityId),
    meetings: n(db, `SELECT COUNT(*) AS n FROM event WHERE type = 'meeting_held' AND person_id IN (${members})`, communityId),
    secondConversations: pairs.filter((p) => p.k >= 2).length,
    roleSwitches: n(db, `SELECT COUNT(*) AS n FROM event WHERE type = 'role_switch' AND (community_id = ? OR person_id IN (${members}))`, communityId, communityId),
  };
}

export type PoolStatus = {
  people: number;
  mentors: number;
  bySource: Record<string, number>;
  byLevel: Record<Level, number>;
  missing: Partial<Record<MissingField, number>>;
  matchable: number;
  contactable: number;
  optedOut: number;
  communities: { id: string; members: number; matchable: number }[];
};

/** Everything `npm run status` prints. Counts only. */
export function poolStatus(db: Db): PoolStatus {
  const comps = allCompleteness(db);
  const byLevel: Record<Level, number> = { ready: 0, B: 0, C: 0 };
  const missing: Partial<Record<MissingField, number>> = {};
  for (const c of comps) {
    byLevel[c.level]++;
    for (const m of c.missing) missing[m] = (missing[m] ?? 0) + 1;
  }
  const matchable = new Set(comps.filter((c) => c.matchable).map((c) => c.personId));
  const bySource: Record<string, number> = {};
  for (const r of all<{ source: string; k: number }>(db, "SELECT source, COUNT(*) AS k FROM source_record GROUP BY source ORDER BY source")) bySource[r.source] = r.k;
  return {
    people: n(db, "SELECT COUNT(*) AS n FROM person"),
    mentors: comps.length,
    bySource,
    byLevel,
    missing,
    matchable: matchable.size,
    contactable: comps.filter((c) => c.contactable).length,
    optedOut: all<{ id: string }>(db, "SELECT id FROM person").filter((p) => personOptedOut(db, p.id)).length,
    communities: all<{ community_id: string; person_id: string }>(db, "SELECT community_id, person_id FROM membership ORDER BY community_id").reduce<PoolStatus["communities"]>((acc, m) => {
      let c = acc.find((x) => x.id === m.community_id);
      if (!c) acc.push((c = { id: m.community_id, members: 0, matchable: 0 }));
      c.members++;
      if (matchable.has(m.person_id)) c.matchable++;
      return acc;
    }, []),
  };
}
