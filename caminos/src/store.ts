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
