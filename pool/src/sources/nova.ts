import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../db";
import { toYm } from "./dates";
import { asSeniority, type CommunityDef, type ImportEducation, type ImportRow, type ImportStage } from "../types";

// Nova Recruiter's MCP needs OAuth, so the app does not call it live: fetchers save one "nova-bundle-1"
// file per profile (data/nova/search-<searchId>/<profileId>.json, field names exactly the MCP's; see
// bundleRow). The older tolerant reader stays for hand-saved results: it accepts an array,
// {profiles|results|candidates|items: [...]}, or an MCP tool result {content: [{type: "text",
// text: "<json>"}]}, and several spellings per field.

export const NOVA_DIR = path.join(DATA_DIR, "nova");
export const NOVA_COMMUNITY: CommunityDef = { id: "nova", kind: "nova", name: "Nova Recruiter", provides: "mentors" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** First present key, as a trimmed string ("" when none). */
function pick(o: Obj, keys: string[]): string {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return "";
}

const firstValue = (o: Obj, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v != null && v !== "");

export const BUNDLE_FORMAT = "nova-bundle-1";
const isBundle = (o: Obj): boolean => o.format === BUNDLE_FORMAT;

/** The list of profiles inside whatever wrapper the saved file has. */
export function extractItems(json: unknown): Obj[] {
  if (Array.isArray(json)) return json.filter(isObj);
  if (!isObj(json)) return [];
  if (isBundle(json)) return [json];
  if (Array.isArray(json.content)) {
    return json.content.flatMap((c) => {
      if (!isObj(c) || c.type !== "text" || typeof c.text !== "string") return [];
      try {
        return extractItems(JSON.parse(c.text));
      } catch {
        return [];
      }
    });
  }
  for (const k of ["profiles", "results", "candidates", "items"]) {
    if (Array.isArray(json[k])) return (json[k] as unknown[]).filter(isObj);
  }
  return [];
}

const ID_KEYS = ["id", "profile_id", "profileId", "uuid", "urn"];

function toArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v == null ? [] : [v];
}

function novaStage(e: Obj): ImportStage | null {
  const title = pick(e, ["title", "position", "role"]);
  if (!title) return null;
  const from = toYm(firstValue(e, ["start", "start_date", "startDate", "from"]));
  const endRaw = firstValue(e, ["end", "end_date", "endDate", "to"]);
  // Current only when the profile says so. A missing end is not enough: the real shape may name the
  // end differently, and every past job would read as "still there". See markLatestCurrent.
  const current = e.is_current === true || e.isCurrent === true;
  return {
    title,
    company: pick(e, ["company", "company_name", "companyName"]) || undefined,
    companyKind: pick(e, ["industry", "company_industry", "company_description"]) || undefined,
    from,
    seniority: asSeniority(pick(e, ["seniority", "level"])),
    to: current ? null : (toYm(endRaw, "end") ?? undefined),
    current,
  };
}

/** With no explicit current job, the latest-starting stage that has no end is the current one. */
function markLatestCurrent(stages: ImportStage[]): ImportStage[] {
  const last = stages[stages.length - 1];
  if (last && stages.every((s) => s.from) && !stages.some((s) => s.current) && last.to === undefined) Object.assign(last, { current: true, to: null });
  return stages;
}

/** Oldest first. Sources list newest first (LinkedIn); when every stage has a start, sort by it. */
function orderStages(stages: ImportStage[]): ImportStage[] {
  if (stages.every((s) => s.from)) return [...stages].sort((a, b) => a.from!.localeCompare(b.from!));
  return [...stages].reverse();
}

function novaEducation(e: Obj): ImportEducation | null {
  const school = pick(e, ["school", "institution", "university"]);
  const degree = pick(e, ["degree", "degree_name"]);
  const field = pick(e, ["field", "field_of_study"]);
  const text = [degree, field].filter(Boolean).join(", ");
  if (!text) return null;
  const end = toYm(firstValue(e, ["end", "end_year", "endYear", "end_date", "endDate", "graduation_year"]), "end");
  return { degree: text, university: school || undefined, endYear: end ? Number(end.slice(0, 4)) : undefined };
}

function novaCity(o: Obj): string | undefined {
  const v = firstValue(o, ["location", "city"]);
  if (typeof v === "string") return v.trim() || undefined;
  if (isObj(v)) return pick(v, ["city", "name", "text", "location"]) || undefined;
  return undefined;
}

/** Emails only when present (a revealed contact). Phones are never imported from lists (DECISIONS.md). */
function contacts(o: Obj, single: string[], many: string[], inner: string): string[] {
  const out: string[] = [];
  for (const k of [...single, ...many]) {
    for (const v of toArray(o[k])) {
      if (typeof v === "string") out.push(v);
      else if (isObj(v) && typeof v[inner] === "string") out.push(v[inner] as string);
    }
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

function legacyRow(o: Obj): ImportRow | null {
  const id = pick(o, ID_KEYS);
  if (!id) return null;
  const name = pick(o, ["name", "full_name", "fullName"]) || [pick(o, ["first_name", "firstName"]), pick(o, ["last_name", "lastName"])].filter(Boolean).join(" ");
  const stages = markLatestCurrent(
    orderStages(
      toArray(firstValue(o, ["experiences", "experience", "positions", "work_history", "workHistory"]))
        .filter(isObj)
        .map(novaStage)
        .filter((s): s is ImportStage => !!s),
    ),
  );
  // A profile-level seniority describes the current job.
  const profileLevel = asSeniority(pick(o, ["seniority", "level"]));
  const currentStage = stages.filter((s) => s.current).pop();
  if (profileLevel && currentStage && !currentStage.seniority) currentStage.seniority = profileLevel;
  const education = toArray(firstValue(o, ["education", "educations"]))
    .filter(isObj)
    .map(novaEducation)
    .filter((e): e is ImportEducation => !!e);
  return {
    source: "nova",
    sourceKey: id,
    legalBasis: "legitimate_interest",
    name: name || undefined,
    emails: contacts(o, ["email"], ["emails"], "email"),
    city: novaCity(o),
    education: education.length ? education : undefined,
    stages: stages.length ? stages : undefined,
    membership: { community: NOVA_COMMUNITY.id, kind: "participant" },
    raw: o,
  };
}

// ---------------------------------------------------------------------------------------------
// The real shape: one "nova-bundle-1" file per profile.

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** The part before the first comma ("Madrid, España" -> "Madrid"). */
export const cityOf = (v: unknown): string | undefined => str(v).split(",")[0].trim() || undefined;
export const plain = (v: string): string =>
  v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function bundleStage(e: Obj, profileCity: string | undefined): ImportStage | null {
  const title = str(e.title);
  if (!title) return null;
  const to = toYm(e.endDate, "end");
  const current = !str(e.endDate); // an absent endDate means current; parallel jobs may overlap
  return {
    title,
    company: str(e.company) || undefined,
    companyKind: "",
    city: cityOf(e.location) ?? profileCity,
    from: toYm(e.startDate),
    to: current ? null : (to ?? undefined),
    current,
  };
}

export const SECONDARY = /baccalaureate|bachillerato|high school|secundaria|school and high school/i;

/** Secondary school entries are not a degree: dropped. Both degree and field empty = nothing to keep. */
const isSecondary = (degreeName: string, fieldOfStudy: string): boolean =>
  (!degreeName && !fieldOfStudy) || SECONDARY.test(degreeName) || SECONDARY.test(fieldOfStudy);

type Edu = { education: ImportEducation; key: string };

function bundleEducations(list: unknown): ImportEducation[] {
  const kept = new Map<string, Edu>();
  for (const e of toArray(list).filter(isObj)) {
    const degreeName = str(e.degreeName);
    const field = str(e.fieldOfStudy);
    if (isSecondary(degreeName, field)) continue;
    // The field is added only when it says something the degree name does not.
    const degree = !degreeName ? field : field && !plain(degreeName).includes(plain(field)) ? `${degreeName} (${field})` : degreeName;
    const school = str(e.school);
    const end = toYm(e.endDate, "end");
    const endYear = end ? Number(end.slice(0, 4)) : undefined;
    const startYear = toYm(e.startDate)?.slice(0, 4) ?? "";
    // The same degree twice with two spellings of the school: keep the longer school name.
    const key = [plain(degree), startYear, endYear ?? ""].join("|");
    const prev = kept.get(key);
    if (prev && (prev.education.university ?? "").length >= school.length) continue;
    kept.set(key, { key, education: { degree, university: school || undefined, endYear } });
  }
  return [...kept.values()].map((k) => k.education);
}

/** The bundle without anything the format does not list (descriptions, logos, urls, role...). */
function bundleRaw(o: Obj): Obj {
  const only = (e: Obj, keys: string[]): Obj => Object.fromEntries(keys.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
  return {
    ...only(o, ["format", "searchId", "profileId", "fullName", "location"]),
    experiences: toArray(o.experiences).filter(isObj).map((e) => only(e, ["title", "company", "location", "startDate", "endDate", "employmentType"])),
    educations: toArray(o.educations).filter(isObj).map((e) => only(e, ["school", "degreeName", "fieldOfStudy", "startDate", "endDate"])),
  };
}

function bundleRow(o: Obj): ImportRow | null {
  const id = pick(o, ["profileId"]);
  if (!id) return null;
  const city = cityOf(o.location);
  const stages = toArray(o.experiences)
    .filter(isObj)
    .map((e) => bundleStage(e, city))
    .filter((s): s is ImportStage => !!s)
    .sort((a, b) => (a.from ?? "").localeCompare(b.from ?? "")); // oldest first; stable for equal starts
  const education = bundleEducations(o.educations);
  return {
    source: "nova",
    sourceKey: id,
    legalBasis: "legitimate_interest",
    name: str(o.fullName) || undefined,
    emails: [], // none without a paid reveal; lists never bring phones
    city,
    education: education.length ? education : undefined,
    stages: stages.length ? stages : undefined,
    membership: { community: NOVA_COMMUNITY.id, kind: "participant" },
    raw: bundleRaw(o),
  };
}

export function novaRow(o: Obj): ImportRow | null {
  if (isBundle(o)) return bundleRow(o);
  return legacyRow(o);
}

/** Every *.json under dir, recursively, in path order. A missing folder gives no rows. */
function jsonFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((d) => (d.isDirectory() ? jsonFiles(path.join(dir, d.name)) : d.name.endsWith(".json") ? [path.join(dir, d.name)] : []));
}

export function novaRows(dir: string = NOVA_DIR): ImportRow[] {
  if (!fs.existsSync(dir)) return [];
  const rows: ImportRow[] = [];
  for (const file of jsonFiles(dir)) {
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      throw new Error(`Nova file ${path.relative(dir, file)} is not valid JSON`);
    }
    for (const item of extractItems(json)) {
      const row = novaRow(item);
      if (row) rows.push(row);
    }
  }
  return rows;
}
