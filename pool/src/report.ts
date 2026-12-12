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

const n = async (db: Db, sql: string, ...p: string[]) => (await get<{ n: number }>(db, sql, ...p))!.n;

export async function reportCommunity(db: Db, communityId: string): Promise<CommunityReport> {
  const members = "SELECT person_id FROM pool_membership WHERE community_id = ?";
  const ids = new Set((await all<{ person_id: string }>(db, members, communityId)).map((r) => r.person_id));
  const levels = (await allCompleteness(db)).filter((c) => ids.has(c.personId));
  const byLevel: Record<Level, number> = { ready: 0, B: 0, C: 0 };
  for (const c of levels) byLevel[c.level]++;
  const pairs = await all<{ k: number }>(
    db,
    `SELECT COUNT(*) AS k FROM pool_event WHERE type = 'meeting_held' AND person_id IN (${members})
     GROUP BY person_id, json_extract(data, '$.seekerId')`,
    communityId,
  );
  return {
    communityId,
    members: await n(db, "SELECT COUNT(*) AS n FROM pool_membership WHERE community_id = ?", communityId),
    matchable: levels.filter((c) => c.matchable).length,
    byLevel,
    requests: await n(db, `SELECT COUNT(*) AS n FROM pool_request WHERE mentor_id IN (${members})`, communityId),
    accepted: await n(db, `SELECT COUNT(*) AS n FROM pool_request WHERE status = 'accepted' AND mentor_id IN (${members})`, communityId),
    meetings: await n(db, `SELECT COUNT(*) AS n FROM pool_event WHERE type = 'meeting_held' AND person_id IN (${members})`, communityId),
    secondConversations: pairs.filter((p) => p.k >= 2).length,
    roleSwitches: await n(db, `SELECT COUNT(*) AS n FROM pool_event WHERE type = 'role_switch' AND (community_id = ? OR person_id IN (${members}))`, communityId, communityId),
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
export async function poolStatus(db: Db): Promise<PoolStatus> {
  const comps = await allCompleteness(db);
  const byLevel: Record<Level, number> = { ready: 0, B: 0, C: 0 };
  const missing: Partial<Record<MissingField, number>> = {};
  for (const c of comps) {
    byLevel[c.level]++;
    for (const m of c.missing) missing[m] = (missing[m] ?? 0) + 1;
  }
  const matchable = new Set(comps.filter((c) => c.matchable).map((c) => c.personId));
  const bySource: Record<string, number> = {};
  for (const r of await all<{ source: string; k: number }>(db, "SELECT source, COUNT(*) AS k FROM pool_source_record GROUP BY source ORDER BY source")) bySource[r.source] = r.k;
  let optedOut = 0;
  for (const p of await all<{ id: string }>(db, "SELECT id FROM pool_person")) if (await personOptedOut(db, p.id)) optedOut++;
  const memberships = await all<{ community_id: string; person_id: string }>(db, "SELECT community_id, person_id FROM pool_membership ORDER BY community_id, person_id");
  return {
    people: await n(db, "SELECT COUNT(*) AS n FROM pool_person"),
    mentors: comps.length,
    bySource,
    byLevel,
    missing,
    matchable: matchable.size,
    contactable: comps.filter((c) => c.contactable).length,
    optedOut,
    communities: memberships.reduce<PoolStatus["communities"]>((acc, m) => {
      let c = acc.find((x) => x.id === m.community_id);
      if (!c) acc.push((c = { id: m.community_id, members: 0, matchable: 0 }));
      c.members++;
      if (matchable.has(m.person_id)) c.matchable++;
      return acc;
    }, []),
  };
}
