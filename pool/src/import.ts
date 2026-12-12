import crypto from "node:crypto";
import { all, get, logEvent, now, parseJsonArray, run, tx, type Db } from "./db";
import { scrubCompany } from "./guard";
import { isSuppressed, normEmail, personOptedOut } from "./suppression";
import { toYm } from "./sources/dates";
import { AREAS, asSeniority, type CommunityDef, type ImportCounts, type ImportRow, type ImportStage } from "./types";

// Import: ImportRow[] -> the store. One transaction per call. Records merge only on a hard key
// (same source key, an explicit link, the same normalised email or phone), never on name.

/** Phone as '+' and digits. A bare 9-digit number is read as Spanish (+34). Null if not a phone. */
export function normPhone(phone: string): string | null {
  let s = phone.trim().replace(/[\s().-]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  const digits = s.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (s.startsWith("+")) return `+${digits}`;
  return digits.length === 9 ? `+34${digits}` : `+${digits}`;
}

/**
 * The stricter reading for a number a mentor gives us to call: '+' or '00' then 8 to 15 digits, or
 * exactly 9 Spanish digits starting with 6, 7, 8 or 9 (read as +34). Only spaces, dots, dashes and
 * brackets are separators: any other character (an extension, letters) rejects the number instead
 * of being folded into it. Null if it is not a phone we can call.
 */
export function normCallPhone(phone: string): string | null {
  const s = phone.trim().replace(/[\s().-]/g, "");
  if (/^(\+|00)\d{8,15}$/.test(s)) return `+${s.replace(/^(\+|00)/, "")}`;
  if (/^[6-9]\d{8}$/.test(s)) return `+34${s}`;
  return null;
}

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const isArea = (s: string | null | undefined): s is string => !!s && (AREAS as readonly string[]).includes(s);
const empty = (v: unknown) => v == null || v === "" || v === "[]";
const uniq = <T>(xs: T[]) => [...new Set(xs)];
const sha12 = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);

export const newPersonId = (source: string, sourceKey: string) => `p_${sha12(`${source}:${sourceKey}`)}`;

/** A linkTo that points at an existing person, for sources that only know the person id. */
export async function linkToPerson(db: Db, personId: string): Promise<ImportRow["linkTo"]> {
  const r = await get<{ source: string; source_key: string }>(db, "SELECT source, source_key FROM pool_source_record WHERE person_id = ? LIMIT 1", personId);
  if (!r) throw new Error(`Person ${personId} has no source record`);
  return { source: r.source, sourceKey: r.source_key };
}

export async function importRows(db: Db, rows: ImportRow[], communities: CommunityDef[] = []): Promise<ImportCounts> {
  const counts: ImportCounts = { imported: 0, merged: 0, skippedOptedOut: 0, conflicts: 0, pendingLink: 0 };
  await tx(db, async (db) => {
    for (const c of communities) await upsertCommunity(db, c);
    for (const row of rows) await importOne(db, row, counts);
  });
  return counts;
}

async function upsertCommunity(db: Db, c: CommunityDef): Promise<void> {
  await run(
    db,
    `INSERT INTO pool_community (id, kind, name, provides) VALUES (?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE kind = incoming.kind, name = incoming.name, provides = incoming.provides`,
    c.id,
    c.kind,
    c.name,
    c.provides,
  );
}

const sourceOwner = async (db: Db, source: string, key: string) =>
  (await get<{ person_id: string }>(db, "SELECT person_id FROM pool_source_record WHERE source = ? AND source_key = ?", source, key))?.person_id;

const contactOwner = async (db: Db, kind: string, value: string) =>
  (await get<{ person_id: string }>(db, "SELECT person_id FROM pool_contact WHERE kind = ? AND value = ?", kind, value))?.person_id;

/** People this row points at through hard keys, in resolution order, without repeats. */
async function candidates(db: Db, row: ImportRow, emails: string[], phones: string[]): Promise<string[]> {
  const ids: string[] = [];
  const add = (id: string | undefined) => id && !ids.includes(id) && ids.push(id);
  add(await sourceOwner(db, row.source, row.sourceKey));
  if (row.linkTo) add(await sourceOwner(db, row.linkTo.source, row.linkTo.sourceKey));
  for (const e of emails) add(await contactOwner(db, "email", e));
  for (const p of phones) add(await contactOwner(db, "phone", p));
  return ids;
}

async function importOne(db: Db, row: ImportRow, counts: ImportCounts): Promise<void> {
  const emails = uniq((row.emails ?? []).map(normEmail).filter(isEmail));
  const phones = uniq((row.phones ?? []).map((p) => normPhone(p)).filter((p): p is string => !!p));
  const found = await candidates(db, row, emails, phones);

  // A row linked to someone who is not in the store yet (the kit is imported later) waits for the
  // next ingest; importing it now would create a second person when that someone arrives.
  if (row.linkTo && !found.length) {
    counts.pendingLink++;
    return;
  }

  if (await anySuppressed(db, emails, found)) {
    counts.skippedOptedOut++;
    await logEvent(db, "skipped_opted_out", { communityId: row.membership?.community, data: { source: row.source } });
    return;
  }

  let personId = found[0];
  if (found.length > 1) {
    counts.conflicts++;
    await logEvent(db, "conflict", { personId, data: { kept: personId, other: found.slice(1) } });
  }
  const created = !personId;
  if (!personId) personId = newPersonId(row.source, row.sourceKey);
  counts[created ? "imported" : "merged"]++;

  if (row.membership) await ensureCommunity(db, row.membership.community);
  await writePerson(db, personId, row, created);
  await writeSourceRecord(db, personId, row);
  await writeContacts(db, personId, row.source, emails, phones);
  await writeEducation(db, personId, row);
  await writeStages(db, personId, row);
  await writeMembership(db, personId, row);
  await writeMentor(db, personId, row);
  await logEvent(db, "imported", { personId, communityId: row.membership?.community, data: { source: row.source, created } });
}

/** The row's emails or the people it points at are on the opt-out list. */
async function anySuppressed(db: Db, emails: string[], found: string[]): Promise<boolean> {
  for (const e of emails) if (await isSuppressed(db, e)) return true;
  for (const id of found) if (await personOptedOut(db, id)) return true;
  return false;
}

async function ensureCommunity(db: Db, id: string): Promise<void> {
  await run(db, "INSERT INTO pool_community (id, kind, name, provides) VALUES (?, 'other', ?, 'mentors') ON DUPLICATE KEY UPDATE id = id", id, id);
}

async function rowRoles(db: Db, row: ImportRow): Promise<string[]> {
  const roles = new Set<string>();
  const provides = row.membership
    ? (await get<{ provides: string }>(db, "SELECT provides FROM pool_community WHERE id = ?", row.membership.community))?.provides
    : undefined;
  if (provides === "seekers") roles.add("seeker");
  else if (provides === "both") roles.add("mentor").add("seeker");
  else roles.add("mentor");
  if (row.source === "mentor") roles.add("mentor");
  return [...roles];
}

type PersonRow = { name: string | null; city: string | null; country: string | null; languages: string | null; roles: string };

async function writePerson(db: Db, id: string, row: ImportRow, created: boolean): Promise<void> {
  const roles = await rowRoles(db, row);
  const languages = row.languages?.length ? JSON.stringify(row.languages) : null;
  if (created) {
    await run(
      db,
      `INSERT INTO pool_person (id, name, city, country, languages, roles, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      row.name || null,
      row.city || null,
      row.country || null,
      languages,
      JSON.stringify(roles),
      now(),
      now(),
    );
    return;
  }
  const prev = (await get<PersonRow>(db, "SELECT name, city, country, languages, roles FROM pool_person WHERE id = ?", id))!;
  // Fill empty fields, never blank one. A mentor's own answer may correct the city.
  const city = row.source === "mentor" && row.city ? row.city : prev.city || row.city || null;
  await run(
    db,
    "UPDATE pool_person SET name = ?, city = ?, country = ?, languages = ?, roles = ?, updated_at = ? WHERE id = ?",
    prev.name || row.name || null,
    city,
    prev.country || row.country || null,
    prev.languages || languages,
    JSON.stringify(uniq([...parseJsonArray(prev.roles), ...roles])),
    now(),
    id,
  );
}

async function writeSourceRecord(db: Db, personId: string, row: ImportRow): Promise<void> {
  const { raw, ...rest } = row;
  await run(
    db,
    `INSERT INTO pool_source_record (source, source_key, person_id, legal_basis, raw, imported_at) VALUES (?, ?, ?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE legal_basis = incoming.legal_basis, raw = incoming.raw, imported_at = incoming.imported_at`,
    row.source,
    row.sourceKey,
    personId,
    row.legalBasis,
    JSON.stringify(raw ?? rest),
    now(),
  );
}

// A contact that exists stays as it is (a no-op update rather than INSERT IGNORE, so a value too long for its column is an error, not a silent cut).
const INSERT_CONTACT = (kind: "email" | "phone") =>
  `INSERT INTO pool_contact (person_id, kind, value, source) VALUES (?, '${kind}', ?, ?) ON DUPLICATE KEY UPDATE value = value`;

async function writeContacts(db: Db, personId: string, source: string, emails: string[], phones: string[]): Promise<void> {
  for (const e of emails) await run(db, INSERT_CONTACT("email"), personId, e, source);
  for (const p of phones) await run(db, INSERT_CONTACT("phone"), personId, p, source);
}

type EduRow = { degree_raw: string; degree: string | null; field: string | null; university: string | null };

/** Replace this source's education rows; normalised values survive when the raw text is unchanged. */
async function writeEducation(db: Db, personId: string, row: ImportRow): Promise<void> {
  const edu = (row.education ?? []).filter((e) => e.degree?.trim());
  if (!edu.length) return;
  const prev = new Map(
    (await all<EduRow>(db, "SELECT degree_raw, degree, field, university FROM pool_education WHERE person_id = ? AND source = ?", personId, row.source)).map((r) => [r.degree_raw, r]),
  );
  await run(db, "DELETE FROM pool_education WHERE person_id = ? AND source = ?", personId, row.source);
  for (const e of edu) {
    const raw = e.degree.trim();
    const old = prev.get(raw);
    await run(
      db,
      `INSERT INTO pool_education (person_id, source, degree_raw, degree, field, university, end_year) VALUES (?, ?, ?, ?, ?, ?, ?) AS incoming
       ON DUPLICATE KEY UPDATE degree = incoming.degree, field = incoming.field, university = incoming.university, end_year = incoming.end_year`,
      personId,
      row.source,
      raw,
      old?.degree ?? null,
      old?.field ?? null,
      e.university?.trim() || old?.university || null,
      e.endYear ?? null,
    );
  }
}

type StagePrev = { ord: number; title: string; area: string | null; sector: string | null; seniority: string | null; role_family: string | null };

/** The stages a row carries: its full trajectory, or just the current job. */
function rowStages(row: ImportRow): ImportStage[] {
  if (row.stages?.length) return row.stages;
  if (row.current) return [{ ...row.current, current: true, to: null }];
  return [];
}

/** Replace this source's stages; area, sector, seniority and role survive when ord and title are unchanged. */
async function writeStages(db: Db, personId: string, row: ImportRow): Promise<void> {
  const stages = rowStages(row).filter((s) => s.title?.trim());
  if (!stages.length) return;
  const prev = new Map(
    (await all<StagePrev>(db, "SELECT ord, title, area, sector, seniority, role_family FROM pool_stage WHERE person_id = ? AND source = ?", personId, row.source)).map((r) => [r.ord, r]),
  );
  await run(db, "DELETE FROM pool_stage WHERE person_id = ? AND source = ?", personId, row.source);
  for (const [i, s] of stages.entries()) {
    const ord = i + 1;
    const old = prev.get(ord);
    // The employer lives in `company`; a title that repeats it ("Ingeniero en Indra") is cleaned.
    const title = scrubCompany(s.title.trim(), s.company) || s.title.trim();
    const same = old?.title === title;
    const current = s.to === null || s.current === true;
    const area = isArea(s.area) ? s.area : same && isArea(old?.area) ? old.area : (s.area ?? null);
    await run(
      db,
      `INSERT INTO pool_stage (person_id, source, ord, title, role_family, area, sector, seniority, company, company_kind, city, from_ym, to_ym, is_current)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      personId,
      row.source,
      ord,
      title,
      same ? (old?.role_family ?? null) : null,
      area,
      s.sector ?? (same ? (old?.sector ?? null) : null),
      asSeniority(s.seniority) ?? (same ? (old?.seniority ?? null) : null),
      s.company || null,
      s.companyKind || null,
      s.city || null,
      toYm(s.from) ?? null,
      current ? null : (toYm(s.to, "end") ?? null),
      current ? 1 : 0,
    );
  }
}

async function writeMembership(db: Db, personId: string, row: ImportRow): Promise<void> {
  const m = row.membership;
  if (!m) return;
  await run(
    db,
    `INSERT INTO pool_membership (person_id, community_id, kind, year) VALUES (?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE year = COALESCE(incoming.year, pool_membership.year)`,
    personId,
    m.community,
    m.kind,
    m.year ?? null,
  );
}

type ProfileRow = {
  help_types: string | null;
  topic: string | null;
  calls_per_month: number | null;
  audience: string | null;
  inbound_per_month: string | null;
  answers_source: string | null;
  confirmed_at: string | null;
};

/**
 * The three answers. A mentor's own confirmed answers are never overwritten by kit or community
 * answers; other sources only fill what is empty; the mentor source overwrites what it provides.
 */
async function writeMentor(db: Db, personId: string, row: ImportRow): Promise<void> {
  const m = row.mentor;
  if (!m) return;
  const prev = await get<ProfileRow>(db, "SELECT * FROM pool_mentor_profile WHERE person_id = ?", personId);
  const fromMentor = row.source === "mentor";
  const given = fromMentor && !!m.confirmed; // confirmed answers are written as given, empty ones included
  const locked = !!prev?.confirmed_at && prev.answers_source === "mentor" && !fromMentor;
  const pick = <T>(old: T | null | undefined, incoming: T | undefined): T | null => {
    if (locked) return old ?? null;
    if (given) return incoming !== undefined ? incoming : (old ?? null);
    if (fromMentor) return !empty(incoming) ? (incoming as T) : (old ?? null);
    return !empty(old) ? (old as T) : (!empty(incoming) ? (incoming as T) : (old ?? null));
  };
  const json = (a: string[] | undefined) => (a && (a.length || given) ? JSON.stringify(a) : undefined);
  const source = fromMentor ? "mentor" : (prev?.answers_source ?? (row.source === "kit" ? "kit" : "community"));
  await run(
    db,
    `INSERT INTO pool_mentor_profile (person_id, help_types, topic, calls_per_month, audience, inbound_per_month, answers_source, confirmed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE help_types = incoming.help_types, topic = incoming.topic, calls_per_month = incoming.calls_per_month, audience = incoming.audience,
       inbound_per_month = incoming.inbound_per_month, answers_source = incoming.answers_source, confirmed_at = incoming.confirmed_at`,
    personId,
    pick(prev?.help_types, json(m.helpTypes)),
    pick(prev?.topic, m.topic?.trim()),
    pick(prev?.calls_per_month, m.callsPerMonth),
    pick(prev?.audience, json(m.audience)),
    prev?.inbound_per_month || m.inboundPerMonth || null,
    source,
    fromMentor && m.confirmed ? now() : (prev?.confirmed_at ?? null),
  );
}
