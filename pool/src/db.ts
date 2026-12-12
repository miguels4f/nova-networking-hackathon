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
  return db;
}

/** Today as YYYY-MM-DD. POOL_NOW pins it (tests, demos). */
export function now(): string {
  const pinned = process.env.POOL_NOW;
  if (pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return pinned;
  return new Date().toISOString().slice(0, 10);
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
