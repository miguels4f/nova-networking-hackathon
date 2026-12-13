// Where seeker files live. With DATABASE_URL (Railway MySQL) they go in one table, because the
// app container loses its files on every deploy; without it, in data/interviews as before.
// The rest of the app only calls getSeeker / putSeeker.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { emptyIntake, loadSeeker, saveSeeker, validId, type SeekerFile } from "./interview";

let pool: mysql.Pool | null = null;
let ready: Promise<void> | null = null;

/** TLS except on Railway's private network (*.railway.internal), whose traffic never leaves it.
 *  Railway's MySQL uses a self-signed certificate, so the public proxy is encrypted, not verified. */
function connect(url: string): mysql.Pool {
  const host = new URL(url).hostname;
  const ssl = host.endsWith(".railway.internal") || process.env.DATABASE_SSL === "off" ? undefined : { rejectUnauthorized: false };
  return mysql.createPool({ uri: url, ssl, connectionLimit: 5 });
}

function db(): mysql.Pool | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!pool) {
    pool = connect(url);
    ready = pool
      .query(`CREATE TABLE IF NOT EXISTS seekers (
        id VARCHAR(64) PRIMARY KEY,
        data JSON NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`)
      .then(() => undefined);
  }
  return pool;
}

export const storeKind = () => (process.env.DATABASE_URL ? "MySQL" : "data/interviews");

export async function getSeeker(id: string): Promise<SeekerFile> {
  const p = db();
  if (!p) return loadSeeker(id);
  if (!validId(id)) throw new Error("invalid seeker id");
  await ready;
  const [rows] = await p.query<mysql.RowDataPacket[]>("SELECT data FROM seekers WHERE id = ?", [id]);
  if (!rows.length) return { id, profile: emptyIntake(), sessions: [] };
  const raw = rows[0].data;
  const f = (typeof raw === "string" ? JSON.parse(raw) : raw) as SeekerFile;
  return { ...f, id, profile: { ...emptyIntake(), ...f.profile } };
}

export async function putSeeker(f: SeekerFile): Promise<void> {
  const p = db();
  if (!p) return saveSeeker(f);
  if (!validId(f.id)) throw new Error("invalid seeker id");
  await ready;
  await p.query("INSERT INTO seekers (id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [f.id, JSON.stringify(f)]);
}

/** Seeker records that joined a community with this name (any case). Used for the community feed. */
export async function communityMembers(name: string): Promise<SeekerFile[]> {
  const key = name.trim().toLowerCase().replace(/\s+/g, " ");
  const p = db();
  if (!p) {
    const dir = process.env.INTERVIEW_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/interviews");
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((x) => x.endsWith(".json"))
      .map((x) => loadSeeker(x.slice(0, -5)))
      .filter((f) => f.community && f.community.name.trim().toLowerCase().replace(/\s+/g, " ") === key);
  }
  await ready;
  const [rows] = await p.query<mysql.RowDataPacket[]>(
    "SELECT id, data FROM seekers WHERE LOWER(JSON_UNQUOTE(JSON_EXTRACT(data, '$.community.name'))) = ? LIMIT 500",
    [key],
  );
  return rows.map((r) => ({ ...(typeof r.data === "string" ? JSON.parse(r.data) : r.data), id: r.id }) as SeekerFile);
}

// Recorded Claude answers for demo accounts (src/replay.ts): one row per exact request, so the demo
// replays them instead of calling the API. In MySQL on Railway (files do not survive a deploy);
// without DATABASE_URL, one file per answer in data/cache/demo-replay.
const replayDir = () => process.env.DEMO_REPLAY_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/cache/demo-replay");
let replayReady: Promise<unknown> | null = null;
function replayDb(): mysql.Pool | null {
  const p = db();
  if (p && !replayReady) {
    replayReady = p.query(`CREATE TABLE IF NOT EXISTS demo_replay (
      k CHAR(64) PRIMARY KEY,
      content_type VARCHAR(100) NOT NULL,
      body MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).catch((err) => { replayReady = null; throw err; }); // a failed CREATE is tried again on the next call
  }
  return p;
}

export async function getReplay(key: string): Promise<{ contentType: string; body: string } | null> {
  const p = replayDb();
  if (!p) {
    try { return JSON.parse(fs.readFileSync(path.join(replayDir(), `${key}.json`), "utf8")); } catch { return null; }
  }
  await replayReady;
  const [rows] = await p.query<mysql.RowDataPacket[]>("SELECT content_type, body FROM demo_replay WHERE k = ?", [key]);
  return rows.length ? { contentType: rows[0].content_type, body: rows[0].body } : null;
}

export async function putReplay(key: string, contentType: string, body: string): Promise<void> {
  const p = replayDb();
  if (!p) {
    fs.mkdirSync(replayDir(), { recursive: true });
    fs.writeFileSync(path.join(replayDir(), `${key}.json`), JSON.stringify({ contentType, body }));
    return;
  }
  await replayReady;
  await p.query("INSERT INTO demo_replay (k, content_type, body) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE content_type = VALUES(content_type), body = VALUES(body)", [key, contentType, body]);
}

export async function countReplays(): Promise<number> {
  const p = replayDb();
  if (!p) { try { return fs.readdirSync(replayDir()).length; } catch { return 0; } }
  await replayReady;
  const [rows] = await p.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM demo_replay");
  return Number(rows[0].n);
}

// Web Push (src/push.ts): one row per browser or phone that agreed to notifications, and one row per notification already
// pushed (so each event is pushed once). MySQL only: without DATABASE_URL push is off, there is no file fallback. Created on first use.
let pushReady: Promise<unknown> | null = null;
function pushDb(): mysql.Pool | null {
  const p = db();
  if (p && !pushReady) {
    pushReady = Promise.all([
      p.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
        seeker_id VARCHAR(64) NOT NULL,
        endpoint VARCHAR(700) NOT NULL,
        p256dh VARCHAR(128) NOT NULL,
        auth VARCHAR(64) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY push_endpoint (endpoint),
        KEY push_seeker (seeker_id)
      )`),
      p.query(`CREATE TABLE IF NOT EXISTS push_sent (
        seeker_id VARCHAR(64) NOT NULL,
        notif_id VARCHAR(250) NOT NULL,
        pushed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (seeker_id, notif_id)
      )`),
    ]).catch((err) => { pushReady = null; throw err; }); // a failed CREATE is tried again on the next call
  }
  return p;
}

export type PushSub = { endpoint: string; p256dh: string; auth: string };
/** Each seeker keeps at most this many devices; a sixth replaces the oldest. */
export const MAX_PUSH_DEVICES = 5;

/** Stores a subscription for the seeker. An endpoint belongs to one browser: when somebody else signs in there it moves to them. */
export async function putPushSub(seekerId: string, s: PushSub): Promise<void> {
  const p = pushDb();
  if (!p) throw new Error("push needs DATABASE_URL");
  await pushReady;
  const [rows] = await p.query<mysql.RowDataPacket[]>("SELECT endpoint FROM push_subscriptions WHERE seeker_id = ? AND endpoint <> ? ORDER BY created_at, endpoint", [seekerId, s.endpoint]);
  for (const old of rows.slice(0, Math.max(0, rows.length - (MAX_PUSH_DEVICES - 1)))) await p.query("DELETE FROM push_subscriptions WHERE endpoint = ?", [old.endpoint]);
  await p.query(
    "INSERT INTO push_subscriptions (seeker_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE seeker_id = VALUES(seeker_id), p256dh = VALUES(p256dh), auth = VALUES(auth)",
    [seekerId, s.endpoint, s.p256dh, s.auth],
  );
}

export async function listPushSubs(seekerId: string): Promise<PushSub[]> {
  const p = pushDb();
  if (!p) return [];
  await pushReady;
  const [rows] = await p.query<mysql.RowDataPacket[]>("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE seeker_id = ?", [seekerId]);
  return rows.map((r) => ({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }));
}

/** Deletes one subscription. With a seeker id only that seeker's own (the unsubscribe route); without, whoever has it (a 404 or 410 from the push service). */
export async function deletePushSub(endpoint: string, seekerId?: string): Promise<void> {
  const p = pushDb();
  if (!p) return;
  await pushReady;
  await p.query(`DELETE FROM push_subscriptions WHERE endpoint = ?${seekerId ? " AND seeker_id = ?" : ""}`, seekerId ? [endpoint, seekerId] : [endpoint]);
}

/** How far back and ahead of now the timer pass looks at calls: "Did <Name> join?" up to a day after the slot, "Coming up" a day ahead. */
const PUSH_WINDOW_BEFORE_MS = 25 * 60 * 60_000;
const PUSH_WINDOW_AFTER_MS = 24 * 60 * 60_000;
/** The pool's scheduled_for is Madrid local time with its offset (+01:00 or +02:00, or Z): its first 19 characters compared
 *  as text with UTC bounds widened by this much on the late side select every call in the window (the pass checks exactly). */
const MADRID_MAX_OFFSET_MS = 2 * 60 * 60_000;

/**
 * Seekers the timer-driven pushes must look at: at least one subscription AND a call in the pool (pool/src/schema.sql
 * pool_request: status 'accepted', scheduled_for set, not cancelled) that starts between 25 hours ago and 24 hours ahead.
 * At most `limit` (far more than the calls of a day); when there are more, a count line is logged (no ids) and the seekers
 * beyond it are left out of this pass.
 */
export async function pushSeekers(limit = 2000, at: Date = new Date()): Promise<string[]> {
  const p = pushDb();
  if (!p) return [];
  await pushReady;
  const text = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  const now = at.getTime();
  const [rows] = await p.query<mysql.RowDataPacket[]>(
    `SELECT DISTINCT s.seeker_id FROM push_subscriptions s
      JOIN pool_request r ON r.seeker_id = s.seeker_id
      WHERE r.status = 'accepted' AND r.scheduled_for IS NOT NULL AND r.cancelled_at IS NULL
        AND LEFT(r.scheduled_for, 19) >= ? AND LEFT(r.scheduled_for, 19) <= ?
      ORDER BY s.seeker_id LIMIT ?`,
    [text(now - PUSH_WINDOW_BEFORE_MS), text(now + PUSH_WINDOW_AFTER_MS + MADRID_MAX_OFFSET_MS), limit + 1],
  );
  if (rows.length > limit) console.log(`[push] pass capped at ${limit} seekers with a call in the window: the others are left out of this pass`);
  return rows.slice(0, limit).map((r) => r.seeker_id);
}

/** Marks a notification as pushed. True only for the caller that inserted it: two runs never push the same event twice. */
export async function claimPush(seekerId: string, notifId: string): Promise<boolean> {
  const p = pushDb();
  if (!p) return false;
  await pushReady;
  const [res] = await p.query<mysql.ResultSetHeader>("INSERT IGNORE INTO push_sent (seeker_id, notif_id) VALUES (?, ?)", [seekerId, notifId]);
  return res.affectedRows === 1;
}

/** Takes the mark back (nothing reached any device, so the next pass may try again). */
export async function releasePush(seekerId: string, notifId: string): Promise<void> {
  const p = pushDb();
  if (!p) return;
  await pushReady;
  await p.query("DELETE FROM push_sent WHERE seeker_id = ? AND notif_id = ?", [seekerId, notifId]);
}
