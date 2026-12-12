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
export function linkToPerson(db: Db, personId: string): ImportRow["linkTo"] {
  const r = get<{ source: string; source_key: string }>(db, "SELECT source, source_key FROM source_record WHERE person_id = ? LIMIT 1", personId);
  if (!r) throw new Error(`Person ${personId} has no source record`);
  return { source: r.source, sourceKey: r.source_key };
}

export function importRows(db: Db, rows: ImportRow[], communities: CommunityDef[] = []): ImportCounts {
  const counts: ImportCounts = { imported: 0, merged: 0, skippedOptedOut: 0, conflicts: 0, pendingLink: 0 };
  tx(db, () => {
    for (const c of communities) upsertCommunity(db, c);
    for (const row of rows) importOne(db, row, counts);
  });
  return counts;
}

function upsertCommunity(db: Db, c: CommunityDef): void {
  run(
    db,
    `INSERT INTO community (id, kind, name, provides) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, name = excluded.name, provides = excluded.provides`,
    c.id,
    c.kind,
    c.name,
    c.provides,
  );
}

const sourceOwner = (db: Db, source: string, key: string) =>
  get<{ person_id: string }>(db, "SELECT person_id FROM source_record WHERE source = ? AND source_key = ?", source, key)?.person_id;

const contactOwner = (db: Db, kind: string, value: string) =>
  get<{ person_id: string }>(db, "SELECT person_id FROM contact WHERE kind = ? AND value = ?", kind, value)?.person_id;

/** People this row points at through hard keys, in resolution order, without repeats. */
function candidates(db: Db, row: ImportRow, emails: string[], phones: string[]): string[] {
  const ids: string[] = [];
  const add = (id: string | undefined) => id && !ids.includes(id) && ids.push(id);
  add(sourceOwner(db, row.source, row.sourceKey));
  if (row.linkTo) add(sourceOwner(db, row.linkTo.source, row.linkTo.sourceKey));
  for (const e of emails) add(contactOwner(db, "email", e));
  for (const p of phones) add(contactOwner(db, "phone", p));
  return ids;
}

function importOne(db: Db, row: ImportRow, counts: ImportCounts): void {
  const emails = uniq((row.emails ?? []).map(normEmail).filter(isEmail));
  const phones = uniq((row.phones ?? []).map((p) => normPhone(p)).filter((p): p is string => !!p));
  const found = candidates(db, row, emails, phones);

  // A row linked to someone who is not in the store yet (the kit is imported later) waits for the
  // next ingest; importing it now would create a second person when that someone arrives.
  if (row.linkTo && !found.length) {
    counts.pendingLink++;
    return;
  }

  if (emails.some((e) => isSuppressed(db, e)) || found.some((id) => personOptedOut(db, id))) {
    counts.skippedOptedOut++;
    logEvent(db, "skipped_opted_out", { communityId: row.membership?.community, data: { source: row.source } });
    return;
  }

  let personId = found[0];
  if (found.length > 1) {
    counts.conflicts++;
    logEvent(db, "conflict", { personId, data: { kept: personId, other: found.slice(1) } });
  }
  const created = !personId;
  if (!personId) personId = newPersonId(row.source, row.sourceKey);
  counts[created ? "imported" : "merged"]++;

  if (row.membership) ensureCommunity(db, row.membership.community);
  writePerson(db, personId, row, created);
  writeSourceRecord(db, personId, row);
  writeContacts(db, personId, row.source, emails, phones);
  writeEducation(db, personId, row);
  writeStages(db, personId, row);
  writeMembership(db, personId, row);
  writeMentor(db, personId, row);
  logEvent(db, "imported", { personId, communityId: row.membership?.community, data: { source: row.source, created } });
}

function ensureCommunity(db: Db, id: string): void {
  run(db, "INSERT OR IGNORE INTO community (id, kind, name, provides) VALUES (?, 'other', ?, 'mentors')", id, id);
}

function rowRoles(db: Db, row: ImportRow): string[] {
  const roles = new Set<string>();
  const provides = row.membership
    ? get<{ provides: string }>(db, "SELECT provides FROM community WHERE id = ?", row.membership.community)?.provides
    : undefined;
  if (provides === "seekers") roles.add("seeker");
  else if (provides === "both") roles.add("mentor").add("seeker");
  else roles.add("mentor");
  if (row.source === "mentor") roles.add("mentor");
  return [...roles];
}

type PersonRow = { name: string | null; city: string | null; country: string | null; languages: string | null; roles: string };

function writePerson(db: Db, id: string, row: ImportRow, created: boolean): void {
  const roles = rowRoles(db, row);
  const languages = row.languages?.length ? JSON.stringify(row.languages) : null;
  if (created) {
    run(
      db,
      `INSERT INTO person (id, name, city, country, languages, roles, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
  const prev = get<PersonRow>(db, "SELECT name, city, country, languages, roles FROM person WHERE id = ?", id)!;
  // Fill empty fields, never blank one. A mentor's own answer may correct the city.
  const city = row.source === "mentor" && row.city ? row.city : prev.city || row.city || null;
  run(
    db,
    "UPDATE person SET name = ?, city = ?, country = ?, languages = ?, roles = ?, updated_at = ? WHERE id = ?",
    prev.name || row.name || null,
    city,
    prev.country || row.country || null,
    prev.languages || languages,
    JSON.stringify(uniq([...parseJsonArray(prev.roles), ...roles])),
    now(),
    id,
  );
}

function writeSourceRecord(db: Db, personId: string, row: ImportRow): void {
  const { raw, ...rest } = row;
  run(
    db,
    `INSERT INTO source_record (source, source_key, person_id, legal_basis, raw, imported_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(source, source_key) DO UPDATE SET legal_basis = excluded.legal_basis, raw = excluded.raw, imported_at = excluded.imported_at`,
    row.source,
    row.sourceKey,
    personId,
    row.legalBasis,
    JSON.stringify(raw ?? rest),
    now(),
  );
}

function writeContacts(db: Db, personId: string, source: string, emails: string[], phones: string[]): void {
  for (const e of emails) run(db, "INSERT OR IGNORE INTO contact (person_id, kind, value, source) VALUES (?, 'email', ?, ?)", personId, e, source);
  for (const p of phones) run(db, "INSERT OR IGNORE INTO contact (person_id, kind, value, source) VALUES (?, 'phone', ?, ?)", personId, p, source);
}

type EduRow = { degree_raw: string; degree: string | null; field: string | null; university: string | null };

/** Replace this source's education rows; normalised values survive when the raw text is unchanged. */
function writeEducation(db: Db, personId: string, row: ImportRow): void {
  const edu = (row.education ?? []).filter((e) => e.degree?.trim());
  if (!edu.length) return;
  const prev = new Map(
    all<EduRow>(db, "SELECT degree_raw, degree, field, university FROM education WHERE person_id = ? AND source = ?", personId, row.source).map((r) => [r.degree_raw, r]),
  );
  run(db, "DELETE FROM education WHERE person_id = ? AND source = ?", personId, row.source);
  for (const e of edu) {
    const raw = e.degree.trim();
    const old = prev.get(raw);
    run(
      db,
      "INSERT OR REPLACE INTO education (person_id, source, degree_raw, degree, field, university, end_year) VALUES (?, ?, ?, ?, ?, ?, ?)",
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
function writeStages(db: Db, personId: string, row: ImportRow): void {
  const stages = rowStages(row).filter((s) => s.title?.trim());
  if (!stages.length) return;
  const prev = new Map(
    all<StagePrev>(db, "SELECT ord, title, area, sector, seniority, role_family FROM stage WHERE person_id = ? AND source = ?", personId, row.source).map((r) => [r.ord, r]),
  );
  run(db, "DELETE FROM stage WHERE person_id = ? AND source = ?", personId, row.source);
  stages.forEach((s, i) => {
    const ord = i + 1;
    const old = prev.get(ord);
    // The employer lives in `company`; a title that repeats it ("Ingeniero en Indra") is cleaned.
    const title = scrubCompany(s.title.trim(), s.company) || s.title.trim();
    const same = old?.title === title;
    const current = s.to === null || s.current === true;
    const area = isArea(s.area) ? s.area : same && isArea(old?.area) ? old.area : (s.area ?? null);
    run(
      db,
      `INSERT INTO stage (person_id, source, ord, title, role_family, area, sector, seniority, company, company_kind, city, from_ym, to_ym, is_current)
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
  });
}

function writeMembership(db: Db, personId: string, row: ImportRow): void {
  const m = row.membership;
  if (!m) return;
  run(
    db,
    `INSERT INTO membership (person_id, community_id, kind, year) VALUES (?, ?, ?, ?)
     ON CONFLICT(person_id, community_id) DO UPDATE SET year = COALESCE(excluded.year, year)`,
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
function writeMentor(db: Db, personId: string, row: ImportRow): void {
  const m = row.mentor;
  if (!m) return;
  const prev = get<ProfileRow>(db, "SELECT * FROM mentor_profile WHERE person_id = ?", personId);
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
  run(
    db,
    `INSERT OR REPLACE INTO mentor_profile (person_id, help_types, topic, calls_per_month, audience, inbound_per_month, answers_source, confirmed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
