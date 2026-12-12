import { get, openDb, type Db } from "./db";
import { poolMentors } from "./mentors";
import { personOptedOut } from "./suppression";
import type { Mentor } from "./contract";

// What the app (caminos) needs from the pool: one shared connection, the mentor list (cached for a minute)
// and the name a seeker may see for a mentor. Both need DATABASE_URL.

let shared: Promise<Db> | undefined;

/** One connection pool for the whole process, opened on first use. */
export function sharedDb(): Promise<Db> {
  shared ??= openDb().catch((err) => {
    shared = undefined;
    throw err;
  });
  return shared;
}

/** Use this store instead of opening DATABASE_URL (tests). */
export function setSharedDb(db: Db | undefined): void {
  shared = db && Promise.resolve(db);
  forgetMentors();
  downUntil = 0;
  warned = false;
}

const TTL_MS = 60_000;
const DOWN_MS = 30_000; // after a failed read the app uses its fallback for this long without asking the database again
/** Fewer complete mentors than this: the pool is not filled yet, the kit serves the demo (POOL_MIN_MENTORS, default 20). */
const minPool = () => Number(process.env.POOL_MIN_MENTORS ?? 20);
const READ_TIMEOUT_MS = 3_000; // a database that accepts the connection and then hangs must not hang the seeker
const NAME_TIMEOUT_MS = 2_000;

/** Rejects after `ms`, so a hanging database turns into the fallback instead of a hanging request. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("pool read timed out"), { code: "POOL_TIMEOUT" })), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

type Entry = { at: number; mentors: Mentor[] };
let cache: Entry | undefined;
let refreshing: Promise<Entry> | undefined;
let generation = 0; // bumped when the cache is dropped, so a read that started before it cannot put an old list back
let downUntil = 0;
let warned = false;

/** One warning per outage, never with the error text (a failure message can hold a host name). */
function warnOnce(text: string): void {
  if (warned) return;
  warned = true;
  console.warn(text);
}

/** Rebuild the list from the database. One rebuild at a time: callers that arrive meanwhile share it. A failed read is not cached. */
function refresh(): Promise<Entry> {
  if (refreshing) return refreshing;
  const started = generation;
  const p: Promise<Entry> = sharedDb()
    .then((db) => poolMentors(db) as Promise<Mentor[]>)
    .then((mentors) => {
      const entry = { at: Date.now(), mentors };
      if (started === generation) cache = entry;
      return entry;
    });
  refreshing = p;
  const done = () => {
    if (refreshing === p) refreshing = undefined;
  };
  p.then(done, done);
  return p;
}

/**
 * poolMentors over the shared connection, cached. After a minute the old list is still served while a new one
 * is built in the background (a rebuild is a few queries, but over the network it can take a second: a seeker
 * never waits for it). Only the first read waits. If a rebuild fails, the old list stays.
 */
export async function mentorsForApp(): Promise<Mentor[]> {
  if (!cache) return (await refresh()).mentors;
  if (Date.now() - cache.at >= TTL_MS && !refreshing) {
    const stale = cache;
    refresh().catch((err) => {
      stale.at = Date.now(); // try again after the next minute
      console.warn(`[pool] refreshing the mentor list failed (${(err as { code?: string }).code ?? "error"}): still serving the previous list`);
    });
  }
  return cache.mentors;
}

/** Drop the cached list: the mentor pages call it after anything that changes who can be matched. The next read rebuilds it. */
export function forgetMentors(): void {
  cache = undefined;
  refreshing = undefined;
  generation++;
}

/** Fill the cache at start, so the first seeker does not wait. Never throws. */
export async function warmMentors(): Promise<void> {
  if (process.env.POOL_DISABLED === "1") return;
  try {
    await mentorsForApp();
  } catch (err) {
    console.warn(`[pool] could not read the pool at start (${(err as { code?: string }).code ?? "error"}): the first requests will retry`);
  }
}

/**
 * The mentors the app matches against: the pool's, without people who opted out (their path is not shown
 * as a story either), or `fallback` (the kit) when the pool cannot serve: POOL_DISABLED=1, the database
 * is unreachable, or no mentor is complete yet. The seeker flow never depends on the database being up or filled.
 */
export async function appMentors(fallback: Mentor[]): Promise<Mentor[]> {
  if (process.env.POOL_DISABLED === "1" || Date.now() < downUntil) return fallback;
  try {
    const mentors = (await withTimeout(mentorsForApp(), READ_TIMEOUT_MS)).filter((m) => !m.optedOut);
    if (mentors.length < minPool()) {
      warnOnce("[pool] the pool has no mentors yet: using the kit as the fallback");
      return fallback;
    }
    warned = false;
    return mentors;
  } catch (err) {
    downUntil = Date.now() + DOWN_MS;
    warnOnce(`[pool] the database is not available (${(err as { code?: string }).code ?? "error"}): using the kit as the fallback`);
    return fallback;
  }
}

/**
 * The first name a seeker may see for a pool mentor. A kit person: the kit's fictitious first name. A mentor
 * who confirmed their own profile (a 'mentor' source): their first name. Anyone else: null, because people
 * who did not sign up appear only as counts. Opted-out people: null.
 */
export async function displayName(id: string): Promise<string | null> {
  if (Date.now() < downUntil) throw Object.assign(new Error("pool is down"), { code: "POOL_DOWN" }); // caminos shows the neutral label
  return withTimeout(readDisplayName(id), NAME_TIMEOUT_MS);
}

async function readDisplayName(id: string): Promise<string | null> {
  const db = await sharedDb();
  if (await personOptedOut(db, id)) return null;
  let name: unknown = null;
  const kit = await get<{ raw: string | null }>(db, "SELECT raw FROM pool_source_record WHERE person_id = ? AND source = 'kit' LIMIT 1", id);
  if (kit) {
    try {
      name = JSON.parse(kit.raw ?? "null")?.nombre_ficticio; // the fictitious name, never a name another source may have put on the person
    } catch {
      name = null;
    }
  } else if (await get(db, "SELECT 1 AS x FROM pool_source_record WHERE person_id = ? AND source = 'mentor' LIMIT 1", id)) {
    name = (await get<{ name: string | null }>(db, "SELECT name FROM pool_person WHERE id = ?", id))?.name;
  }
  return typeof name === "string" ? name.trim().split(/\s+/)[0] || null : null;
}
