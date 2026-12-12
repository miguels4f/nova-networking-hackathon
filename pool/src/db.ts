import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

// The pool store: one SQLite file (node:sqlite), real people data stays under data/ (git-ignored).

const here = path.dirname(fileURLToPath(import.meta.url));
export const POOL_DIR = path.resolve(here, "..");
export const REPO_ROOT = path.resolve(POOL_DIR, "..");
export const DATA_DIR = path.join(REPO_ROOT, "data");

export type Db = DatabaseSync;
export type Param = SQLInputValue;

/** Open (and create) the store. `:memory:` is supported for tests. */
export function openDb(file: string = process.env.POOL_DB ?? path.join(DATA_DIR, "pool", "pool.sqlite")): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(fs.readFileSync(path.join(here, "schema.sql"), "utf8"));
  migrate(db);
  return db;
}

/** Add a column to a table that already exists in an older store (CREATE TABLE IF NOT EXISTS skips it). */
function addColumn(db: Db, table: string, column: string, type: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

/** Columns and indexes added after the first release. Never drops anything. Indexes live here, not in schema.sql, because an old store has no column yet when schema.sql runs. */
function migrate(db: Db): void {
  addColumn(db, "stage", "seniority", "TEXT");
  addColumn(db, "enrichment", "scheduled_for", "TEXT");
  addColumn(db, "enrichment", "booked_at", "TEXT");
  db.exec("CREATE INDEX IF NOT EXISTS stage_seniority ON stage(seniority)");
  db.exec("CREATE INDEX IF NOT EXISTS enrichment_due ON enrichment(status, scheduled_for)");
}

/** Today as YYYY-MM-DD. POOL_NOW pins it (tests, demos). */
export function now(): string {
  const pinned = process.env.POOL_NOW;
  if (pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return pinned;
  return clock().toISOString().slice(0, 10);
}

/**
 * The current instant. POOL_NOW pins it: a full ISO time with offset ("2026-12-14T08:55:00+01:00") or
 * a date (midnight UTC of that day). Used for booked calls, which need the time of day.
 */
export function clock(): Date {
  const pinned = process.env.POOL_NOW;
  if (pinned) {
    const t = /^\d{4}-\d{2}-\d{2}$/.test(pinned) ? Date.parse(`${pinned}T00:00:00Z`) : Date.parse(pinned);
    if (!Number.isNaN(t)) return new Date(t);
  }
  return new Date();
}

/** The date n days before today, YYYY-MM-DD. */
export function daysAgo(n: number): string {
  const d = new Date(`${now()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Run fn in one transaction; inside an open transaction it just runs (the outer one decides). */
export function tx<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function all<T>(db: Db, sql: string, ...params: Param[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function get<T>(db: Db, sql: string, ...params: Param[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

export function run(db: Db, sql: string, ...params: Param[]): void {
  db.prepare(sql).run(...params);
}

/** Append to the event log. `data` never holds names or contacts. */
export function logEvent(
  db: Db,
  type: string,
  e: { personId?: string | null; communityId?: string | null; data?: unknown } = {},
): void {
  run(
    db,
    "INSERT INTO event (type, person_id, community_id, data, at) VALUES (?, ?, ?, ?, ?)",
    type,
    e.personId ?? null,
    e.communityId ?? null,
    e.data === undefined ? null : JSON.stringify(e.data),
    now(),
  );
}

export const parseJsonArray = (s: string | null | undefined): string[] => {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
