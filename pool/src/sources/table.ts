import fs from "node:fs";
import path from "node:path";
import { POOL_DIR } from "../db";
import { toYm } from "./dates";
import { asSeniority, type ImportRow, type ImportStage, type Mapping } from "../types";

// Community exports: any CSV or JSON array, described by a mapping file in pool/mappings/. Excel:
// save as CSV first.

export const MAPPINGS_DIR = path.join(POOL_DIR, "mappings");

/** RFC 4180: BOM, CRLF or LF, quoted fields with delimiters, newlines and doubled quotes. */
export function parseCsv(text: string, delimiter = ","): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== "") rows.push(row); // blank lines are not records
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') (field += '"'), i++;
      else quoted = false;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) endField();
    else if (c === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else if (c === "\n") endRow();
    else field += c;
  }
  if (field !== "" || row.length) endRow();
  return rows;
}

/** Spanish Excel writes ';' between columns: pick the delimiter that the header line uses most. */
function detectDelimiter(text: string): string {
  const head = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  return head.split(";").length > head.split(",").length ? ";" : ",";
}

export type Record_ = Record<string, unknown>;

/** CSV text as records keyed by the header row. */
export function csvRecords(text: string): Record_[] {
  const [header, ...rows] = parseCsv(text, detectDelimiter(text));
  if (!header) return [];
  const names = header.map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i] ?? ""])));
}

/** A JSON array of objects as records. */
export function jsonRecords(text: string, file = "export"): Record_[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error(`Export ${file} is not valid JSON`); // never the parser's message: it quotes the input
  }
  if (!Array.isArray(v)) throw new Error("A JSON export must be an array of objects");
  return v.filter((x): x is Record_ => !!x && typeof x === "object");
}

export function loadMapping(file: string): Mapping {
  const m = JSON.parse(fs.readFileSync(file, "utf8")) as Mapping;
  const where = path.basename(file);
  if (!m.community?.id || !m.community.kind || !m.community.provides) throw new Error(`Mapping ${where}: community needs id, kind, provides`);
  if (!m.file || !m.legalBasis || !m.membershipKind) throw new Error(`Mapping ${where}: file, legalBasis and membershipKind are required`);
  if (!m.columns?.key) throw new Error(`Mapping ${where}: columns.key is required`);
  return m;
}

export function allMappings(dir: string = MAPPINGS_DIR): Mapping[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => loadMapping(path.join(dir, f)));
}

/** Mappings whose data file exists; the others are reported as missing, which is not an error. */
export function availableMappings(repoRoot: string, dir?: string): { available: Mapping[]; missing: Mapping[] } {
  const available: Mapping[] = [];
  const missing: Mapping[] = [];
  for (const m of allMappings(dir)) (fs.existsSync(path.resolve(repoRoot, m.file)) ? available : missing).push(m);
  return { available, missing };
}

const text = (v: unknown): string => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v).trim());
const split = (v: string) => v.split(";").map((x) => x.trim()).filter(Boolean);

function readRecords(mapping: Mapping, repoRoot: string): Record_[] {
  const file = path.resolve(repoRoot, mapping.file);
  const format = mapping.format ?? (file.toLowerCase().endsWith(".json") ? "json" : "csv");
  const content = fs.readFileSync(file, "utf8");
  return format === "json" ? jsonRecords(content, path.basename(file)) : csvRecords(content);
}

function parseStages(raw: unknown): ImportStage[] | undefined {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? (v as ImportStage[]) : undefined;
  } catch {
    return undefined;
  }
}

function recordToRow(mapping: Mapping, rec: Record_, cell: (col: keyof Mapping["columns"]) => string): ImportRow | null {
  const key = cell("key");
  if (!key) return null;
  const c = mapping.constants ?? {};
  const year = Number(cell("year")) || undefined;
  const degree = cell("degree");
  const title = cell("currentTitle");
  const stages = cell("stagesJson") ? parseStages(rec[mapping.columns.stagesJson!] ?? cell("stagesJson")) : undefined;
  const link = cell("linkKit");
  return {
    source: `community:${mapping.community.id}`,
    sourceKey: key,
    legalBasis: mapping.legalBasis,
    linkTo: link ? { source: "kit", sourceKey: link } : undefined,
    name: cell("name") || undefined,
    emails: split(cell("email")),
    // No phones from lists (DECISIONS.md): the only phone is the one a mentor gives when booking.
    city: cell("city") || c.city || undefined,
    languages: c.languages,
    education: degree
      ? [{ degree, university: cell("university") || c.university, endYear: mapping.membershipKind === "alumnus" ? year : undefined }]
      : undefined,
    stages,
    current: title
      ? {
          title,
          company: cell("currentCompany") || undefined,
          companyKind: cell("currentCompanyKind") || undefined,
          area: cell("currentArea") || undefined,
          from: toYm(cell("currentFrom")),
          seniority: asSeniority(cell("currentSeniority")),
          current: true,
          to: null,
        }
      : undefined,
    membership: { community: mapping.community.id, kind: mapping.membershipKind, year },
    mentor: cell("topic") ? { topic: cell("topic") } : undefined,
    raw: rec,
  };
}

/** The rows of one export, and how many were skipped for having no key. */
export function readMapping(mapping: Mapping, repoRoot: string): { rows: ImportRow[]; skipped: number } {
  const columns = mapping.columns;
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const rec of readRecords(mapping, repoRoot)) {
    const cell = (col: keyof Mapping["columns"]) => (columns[col] ? text(rec[columns[col]!]) : "");
    const row = recordToRow(mapping, rec, cell);
    if (row) rows.push(row);
    else skipped++;
  }
  return { rows, skipped };
}

export const mappingRows = (mapping: Mapping, repoRoot: string): ImportRow[] => readMapping(mapping, repoRoot).rows;
