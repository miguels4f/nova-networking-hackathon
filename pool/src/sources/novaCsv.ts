import fs from "node:fs";
import path from "node:path";
import { toYm } from "./dates";
import { cityOf, NOVA_COMMUNITY, NOVA_DIR, plain, SECONDARY } from "./nova";
import { csvRecords } from "./table";
import type { ImportEducation, ImportRow, ImportStage } from "../types";

// Nova Recruiter profiles exported to one CSV (data/nova/nova_profiles.csv, git-ignored). Same
// internal shape and legal basis as the saved JSON results (nova.ts); the source key is the
// profile_id, so a profile that is already loaded from the JSON search merges instead of duplicating.
//
// Only what matching needs, and what the JSON reader keeps, is read: profile_id, full_name,
// location, experiences, educations. Every other column (links, salary, open-to flags, notes,
// blacklist, percentages, skills, languages, descriptions, headline...) is never looked at.
//
// The two text columns, as found in the export:
//   experiences: "<title> @ <company> (YYYY-MM-YYYY-MM|YYYY-MM-present) <location> :: <description>"
//     entries are joined by "; ". The location and the " :: description" are optional. The
//     description is free text (it may hold ";" and "@") and is dropped. The next entry is found by its
//     header "<title> @ <company> (<dates>)", not by splitting on ";".
//   educations: "<degree> @ <school> (YYYY-MM-YYYY-MM)" joined by "; ". The dates are optional and
//     either side may be empty: "(YYYY-MM-)" is open-ended, "(-YYYY-MM)" has no start.

export const NOVA_CSV_FILE = "nova_profiles.csv";

const EXPERIENCE_HEADER = /(?:^|; )([^;]+?) @ ([^;]+?) \((\d{4}-\d{2})-(\d{4}-\d{2}|present)\)/g;
const EDUCATION_DATES = /\s*\((\d{4}-\d{2})?-(\d{4}-\d{2})?\)$/;

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export type CsvExperience = { title: string; company: string; location: string; start: string; end: string };
export type CsvEducation = { degree: string; school: string; start: string; end: string };

/** The entries of an experiences cell, in the order of the cell (newest first on LinkedIn). */
export function parseExperiences(cell: string): CsvExperience[] {
  const heads = [...cell.matchAll(EXPERIENCE_HEADER)];
  return heads.map((m, i) => {
    const body = cell.slice(m.index + m[0].length, heads[i + 1]?.index ?? cell.length);
    const location = (body.includes(" ::") ? body.slice(0, body.indexOf(" ::")) : body).trim();
    return { title: m[1].trim(), company: m[2].trim(), location, start: m[3], end: m[4] === "present" ? "" : m[4] };
  });
}

/** The entries of an educations cell. A fragment without " @ " belongs to the entry after it. */
export function parseEducations(cell: string): CsvEducation[] {
  const out: CsvEducation[] = [];
  let pending = "";
  for (const part of cell.split("; ")) {
    const entry = pending ? `${pending}; ${part}` : part;
    if (!entry.includes(" @ ") && !entry.startsWith("@ ")) {
      pending = entry;
      continue;
    }
    pending = "";
    const at = entry.indexOf(" @ ") >= 0 ? entry.indexOf(" @ ") : 0;
    const degree = entry.slice(0, at).replace(/^[\s;?]+|[\s;?]+$/g, "");
    let rest = entry.slice(at).replace(/^\s*@\s*/, "");
    const dates = EDUCATION_DATES.exec(rest);
    if (dates) rest = rest.slice(0, dates.index);
    out.push({ degree, school: rest.trim(), start: dates?.[1] ?? "", end: dates?.[2] ?? "" });
  }
  return out;
}

function stage(e: CsvExperience, profileCity: string | undefined): ImportStage {
  const current = !e.end; // "present": an open-ended job; parallel jobs may overlap
  return {
    title: e.title,
    company: e.company || undefined,
    companyKind: "",
    city: cityOf(e.location) ?? profileCity,
    from: toYm(e.start),
    to: current ? null : toYm(e.end, "end"),
    current,
  };
}

/** Secondary school entries and entries with no degree are not kept; the same degree twice is kept once. */
function educations(list: CsvEducation[]): ImportEducation[] {
  const kept = new Map<string, ImportEducation>();
  for (const e of list) {
    if (!e.degree || SECONDARY.test(e.degree)) continue;
    const end = toYm(e.end, "end");
    const endYear = end ? Number(end.slice(0, 4)) : undefined;
    const key = [plain(e.degree), toYm(e.start)?.slice(0, 4) ?? "", endYear ?? ""].join("|");
    const prev = kept.get(key);
    if (prev && (prev.university ?? "").length >= e.school.length) continue;
    kept.set(key, { degree: e.degree, university: e.school || undefined, endYear });
  }
  return [...kept.values()];
}

export type CsvSkips = { noId: number; duplicateId: number };
export type CsvResult = { rows: ImportRow[]; read: number; skipped: CsvSkips; noStages: number; noEducation: number };

/** Records (header-keyed) to rows. Only the five listed columns are read. */
export function novaCsvRecords(records: Record<string, unknown>[]): CsvResult {
  const skipped: CsvSkips = { noId: 0, duplicateId: 0 };
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let noStages = 0;
  let noEducation = 0;
  for (const rec of records) {
    const id = clean(rec.profile_id);
    if (!id) {
      skipped.noId++;
      continue;
    }
    if (seen.has(id)) {
      skipped.duplicateId++;
      continue;
    }
    seen.add(id);
    const city = cityOf(rec.location);
    const experiences = parseExperiences(clean(rec.experiences));
    const stages = experiences
      .map((e) => stage(e, city))
      .sort((a, b) => (a.from ?? "").localeCompare(b.from ?? "")); // oldest first; stable for equal starts
    const entries = parseEducations(clean(rec.educations));
    const edu = educations(entries);
    if (!stages.length) noStages++;
    if (!edu.length) noEducation++;
    rows.push({
      source: "nova",
      sourceKey: id,
      legalBasis: "legitimate_interest",
      name: clean(rec.full_name) || undefined,
      emails: [], // none without a paid reveal; lists never bring phones
      city,
      education: edu.length ? edu : undefined,
      stages: stages.length ? stages : undefined,
      membership: { community: NOVA_COMMUNITY.id, kind: "participant" },
      raw: {
        format: "nova-csv-1",
        profileId: id,
        fullName: clean(rec.full_name),
        location: clean(rec.location),
        experiences: experiences.map((e) => ({ title: e.title, company: e.company, location: e.location, startDate: e.start, endDate: e.end })),
        educations: entries.map((e) => ({ degree: e.degree, school: e.school, startDate: e.start, endDate: e.end })),
      },
    });
  }
  return { rows, read: records.length, skipped, noStages, noEducation };
}

export const novaCsvExists = (dir: string = NOVA_DIR): boolean => fs.existsSync(path.join(dir, NOVA_CSV_FILE));

/** data/nova/nova_profiles.csv as rows; no file gives no rows. */
export function novaCsvRows(dir: string = NOVA_DIR): CsvResult {
  const file = path.join(dir, NOVA_CSV_FILE);
  if (!fs.existsSync(file)) return { rows: [], read: 0, skipped: { noId: 0, duplicateId: 0 }, noStages: 0, noEducation: 0 };
  return novaCsvRecords(csvRecords(fs.readFileSync(file, "utf8")));
}
