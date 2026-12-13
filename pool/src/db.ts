import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

// The pool store: tables prefixed pool_ in the team's MySQL database (DATABASE_URL, mysql2). Nothing
// the app needs at runtime lives in files: the container loses its files on every deploy. Real people
// data stays in that database and under data/ (git-ignored), never in the repo.

const here = path.dirname(fileURLToPath(import.meta.url));
export const POOL_DIR = path.resolve(here, "..");
export const REPO_ROOT = path.resolve(POOL_DIR, "..");
// POOL_DATA_DIR points the Nova reader at another data folder (a git worktree has none of its own).
export const DATA_DIR = process.env.POOL_DATA_DIR ? path.resolve(process.env.POOL_DATA_DIR) : path.join(REPO_ROOT, "data");

export type Param = string | number | boolean | null;
export type RunResult = { insertId: number; affectedRows: number };

/**
 * The store: async helpers over a mysql2 pool. Inside `tx` the callback gets a Db bound to ONE
 * connection (a transaction cannot span the pool): use that one, not the outer one.
 */
export type Db = {
  all<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T | undefined>;
  run(sql: string, ...params: Param[]): Promise<RunResult>;
  /** Run fn in one transaction; inside an open transaction it just runs (the outer one decides). */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  /** Memo shared by every view of this store (the opt-out secret). */
  readonly memo: Map<string, string>;
  close(): Promise<void>;
};

type Queryable = Pick<mysql.Pool, "query">;

function makeDb(q: Queryable, pool: mysql.Pool, memo: Map<string, string>, inTx: boolean): Db {
  const db: Db = {
    async all<T>(sql: string, ...params: Param[]) {
      const [rows] = await q.query(sql, params);
      return rows as T[];
    },
    async get<T>(sql: string, ...params: Param[]) {
      const [rows] = await q.query(sql, params);
      return (rows as T[])[0];
    },
    async run(sql: string, ...params: Param[]) {
      const [res] = await q.query(sql, params);
      const r = res as mysql.ResultSetHeader;
      return { insertId: Number(r.insertId), affectedRows: r.affectedRows };
    },
    async tx<T>(fn: (db: Db) => Promise<T>) {
      if (inTx) return fn(db);
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const out = await fn(makeDb(conn, pool, memo, true));
        await conn.commit();
        return out;
      } catch (err) {
        await conn.rollback().catch(() => undefined);
        throw err;
      } finally {
        conn.release();
      }
    },
    memo,
    close: () => pool.end(),
  };
  return db;
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
// Railway's private network. The MySQL image serves an auto-generated self-signed certificate there, so a
// default of "verify" could never connect.
const isRailwayPrivate = (host: string) => host.toLowerCase().endsWith(".railway.internal");

/** POOL_DB_CA: the CA certificate as PEM text (a literal "\n" counts as a newline, as Railway variables keep it) or the path of a PEM file. */
function readCa(value: string): string {
  if (value.includes("BEGIN CERTIFICATE")) return value.replace(/\\n/g, "\n");
  try {
    return fs.readFileSync(value.trim(), "utf8");
  } catch {
    throw new Error("POOL_DB_CA must be the CA certificate (PEM text) or the path of a PEM file");
  }
}

/**
 * TLS: on for non-local hosts, off for local ones. POOL_DB_SSL=off|on|insecure overrides (insecure = no
 * certificate check). Without a mode, a remote host is verified against the system CAs, or against POOL_DB_CA
 * when set (the server's own CA: the certificate of the MySQL image names no host, so only the chain is
 * checked); Railway's private network (*.railway.internal) is encrypted but not verified.
 */
export function sslFor(host: string, mode: string | undefined = process.env.POOL_DB_SSL, ca: string | undefined = process.env.POOL_DB_CA): mysql.PoolOptions["ssl"] | undefined {
  const m = (mode ?? "").trim().toLowerCase();
  if (m && !["off", "on", "insecure"].includes(m)) throw new Error("POOL_DB_SSL must be off, on or insecure");
  const on = m ? m !== "off" : !LOCAL_HOSTS.has(host.toLowerCase());
  if (!on) return undefined;
  if (m === "insecure") return { rejectUnauthorized: false };
  if (ca?.trim()) return { rejectUnauthorized: true, ca: readCa(ca), checkServerIdentity: () => undefined } as mysql.SslOptions; // mysql2 hands the object to tls.connect, which knows checkServerIdentity
  return { rejectUnauthorized: m === "on" || !isRailwayPrivate(host) };
}

/** Pool options from a mysql://user:pass@host:port/db URL. Never printed: it holds the password. */
export function poolOptions(url: string): mysql.PoolOptions {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("DATABASE_URL must look like mysql://user:pass@host:port/db");
  }
  if (u.protocol !== "mysql:") throw new Error("DATABASE_URL must start with mysql://");
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!database) throw new Error("DATABASE_URL has no database name (mysql://user:pass@host:port/db)");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ssl = sslFor(host);
  return {
    host,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
    charset: "utf8mb4",
    connectionLimit: 5,
    // An unreachable database must fail fast: the app falls back to the kit instead of hanging on every request.
    connectTimeout: 5000,
    // Without TLS (a local MySQL, or POOL_DB_SSL=off on a private network) mysql2 needs this to log in to a
    // caching_sha2_password account; with TLS the key travels inside the encrypted channel.
    ...(ssl ? { ssl } : { allowPublicKeyRetrieval: true }),
  };
}

/** Open the store (DATABASE_URL by default) and create or migrate its tables. Call `db.close()` when done. */
export async function openDb(url: string | undefined = process.env.DATABASE_URL): Promise<Db> {
  if (!url) throw new Error("DATABASE_URL is not set (mysql://user:pass@host:port/db). For a local MySQL: npm run db:local");
  const pool = mysql.createPool(poolOptions(url));
  const db = makeDb(pool, pool, new Map(), false);
  try {
    await createSchema(db);
    await migrate(db);
    await getSecret(db);
  } catch (err) {
    await pool.end().catch(() => undefined);
    throw err;
  }
  return db;
}

/** schema.sql, one statement at a time (comments stripped first). */
async function createSchema(db: Db): Promise<void> {
  const sql = fs.readFileSync(path.join(here, "schema.sql"), "utf8").replace(/--.*$/gm, "");
  for (const statement of sql.split(";").map((s) => s.trim()).filter(Boolean)) await db.run(statement);
}

// Two processes can open a database that lacks a column or index at the same moment (the app and a laptop's
// ingest): the check below is not atomic, so the loser gets a duplicate error, which means the work is done.
async function ignoreDuplicate(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (err) {
    if (!["ER_DUP_FIELDNAME", "ER_DUP_KEYNAME"].includes((err as { code?: string }).code ?? "")) throw err;
  }
}

/** Add a column to a table that already exists in an older store (CREATE TABLE IF NOT EXISTS skips it). */
async function addColumn(db: Db, table: string, column: string, type: string): Promise<void> {
  const has = await db.get(
    "SELECT 1 AS x FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    table,
    column,
  );
  if (!has) await ignoreDuplicate(db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`));
}

async function addIndex(db: Db, table: string, name: string, columns: string): Promise<void> {
  const has = await db.get(
    "SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?",
    table,
    name,
  );
  if (!has) await ignoreDuplicate(db.run(`CREATE INDEX ${name} ON ${table} (${columns})`));
}

/** Columns and indexes added after a table was first created. Reads information_schema, only adds, never drops. */
export async function migrate(db: Db): Promise<void> {
  await addColumn(db, "pool_stage", "seniority", "VARCHAR(191)");
  await addColumn(db, "pool_enrichment", "scheduled_for", "VARCHAR(191)");
  await addColumn(db, "pool_enrichment", "booked_at", "VARCHAR(191)");
  await addColumn(db, "pool_request", "slots", "TEXT");
  await addColumn(db, "pool_request", "scheduled_for", "VARCHAR(191)");
  await addColumn(db, "pool_request", "scheduled_at", "VARCHAR(191)");
  for (const c of ["intro_reminded_at", "meeting_reminded_at", "cancelled_at", "cancelled_by", "mentor_confirmed_at", "seeker_confirmed_at", "no_show_by", "no_show_at"]) await addColumn(db, "pool_request", c, "VARCHAR(191)");
  for (const c of ["refreshed_at", "refresh_asked_at"]) await addColumn(db, "pool_mentor_profile", c, "VARCHAR(191)");
  await addIndex(db, "pool_stage", "stage_seniority", "seniority");
  await addIndex(db, "pool_enrichment", "enrichment_due", "status, scheduled_for");
  await addIndex(db, "pool_request", "request_seeker", "seeker_id, created_at");
}

/** POOL_SECRET, or the secret stored in pool_meta (created on first use; two laptops starting at once end up with the same one). openDb reads it once, outside any transaction, so a rolled-back import cannot leave a secret that was never stored.. */
export async function getSecret(db: Db): Promise<string> {
  if (process.env.POOL_SECRET) return process.env.POOL_SECRET;
  const memo = db.memo.get("secret");
  if (memo) return memo;
  const read = () => get<{ meta_value: string }>(db, "SELECT meta_value FROM pool_meta WHERE meta_key = 'secret'");
  let row = await read();
  if (!row) {
    await run(db, "INSERT INTO pool_meta (meta_key, meta_value) VALUES ('secret', ?) ON DUPLICATE KEY UPDATE meta_key = meta_key", crypto.randomBytes(32).toString("hex"));
    row = await read();
  }
  db.memo.set("secret", row!.meta_value);
  return row!.meta_value;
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

/** Run fn in one transaction. Use the Db the callback receives, not the outer one; inside an open transaction it just runs. */
export const tx = <T>(db: Db, fn: (db: Db) => Promise<T>): Promise<T> => db.tx(fn);

export const all = <T = Record<string, unknown>>(db: Db, sql: string, ...params: Param[]): Promise<T[]> => db.all<T>(sql, ...params);

export const get = <T = Record<string, unknown>>(db: Db, sql: string, ...params: Param[]): Promise<T | undefined> => db.get<T>(sql, ...params);

export const run = (db: Db, sql: string, ...params: Param[]): Promise<RunResult> => db.run(sql, ...params);

/** Append to the event log. `data` never holds names or contacts. */
export async function logEvent(
  db: Db,
  type: string,
  e: { personId?: string | null; communityId?: string | null; data?: unknown } = {},
): Promise<void> {
  await run(
    db,
    "INSERT INTO pool_event (type, person_id, community_id, data, at) VALUES (?, ?, ?, ?, ?)",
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
