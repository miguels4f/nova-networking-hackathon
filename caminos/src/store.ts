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

/** Per mentor, across all seekers: requests still waiting for an answer, and whether the mentor asked
 *  for no more requests ("Don't send me more requests" on the mentor page). Demo accounts (`demo-` ids)
 *  do not count: their mentor answers are played by the presenter, so rehearsals never use up a mentor. */
export async function mentorLoad(): Promise<Map<string, { open: number; optedOut: boolean }>> {
  const load = new Map<string, { open: number; optedOut: boolean }>();
  const add = (requests: unknown) => {
    if (!Array.isArray(requests)) return;
    for (const r of requests) {
      if (typeof r?.mentorId !== "string") continue;
      const l = load.get(r.mentorId) ?? { open: 0, optedOut: false };
      const status = r.status ?? "sent";
      const fresh = Date.now() - Date.parse(r.at ?? "") < 14 * 86_400_000; // unanswered for 2 weeks: no longer holds a place
      if (status === "sent" && fresh) l.open++;
      if (status === "optout") l.optedOut = true;
      load.set(r.mentorId, l);
    }
  };
  const p = db();
  if (!p) {
    const dir = process.env.INTERVIEW_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/interviews");
    if (fs.existsSync(dir)) for (const x of fs.readdirSync(dir).filter((x) => x.endsWith(".json") && !x.startsWith("demo-"))) add(loadSeeker(x.slice(0, -5)).requests);
    return load;
  }
  await ready;
  const [rows] = await p.query<mysql.RowDataPacket[]>(
    "SELECT JSON_EXTRACT(data, '$.requests') AS requests FROM seekers WHERE id NOT LIKE 'demo-%' AND JSON_EXTRACT(data, '$.requests') IS NOT NULL LIMIT 5000",
  );
  for (const r of rows) add(typeof r.requests === "string" ? JSON.parse(r.requests) : r.requests);
  return load;
}
