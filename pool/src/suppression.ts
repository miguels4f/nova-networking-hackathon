import crypto from "node:crypto";
import { all, clock, get, getSecret, logEvent, now, run, tx, type Db } from "./db";
import type { OptOutOrigin } from "./types";

// Opt-out is global: an HMAC of the normalised email, so the list survives deleting the person and
// matches across sources without keeping the address. One secret for everyone who shares the
// database: POOL_SECRET when set, otherwise a random one generated once and kept in pool_meta (getSecret, db.ts).

export const normEmail = (email: string): string => email.trim().toLowerCase();

/** HMAC-SHA256 hex of the normalised email under `secret` (see getSecret). */
export function emailHash(email: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(normEmail(email)).digest("hex");
}

/** A person with no email can still opt out: their id is hashed instead. */
const personHash = (personId: string, secret: string) => emailHash(`person:${personId}`, secret);

async function personEmails(db: Db, personId: string): Promise<string[]> {
  return (await all<{ value: string }>(db, "SELECT value FROM pool_contact WHERE person_id = ? AND kind = 'email'", personId)).map(
    (r) => r.value,
  );
}

export async function isSuppressed(db: Db, email: string): Promise<boolean> {
  return !!(await get(db, "SELECT 1 AS x FROM pool_suppression WHERE email_hash = ?", emailHash(email, await getSecret(db))));
}

export async function personOptedOut(db: Db, personId: string): Promise<boolean> {
  if (await get(db, "SELECT 1 AS x FROM pool_suppression WHERE person_id = ?", personId)) return true;
  for (const e of await personEmails(db, personId)) if (await isSuppressed(db, e)) return true;
  return false;
}

/** A mentor who opts out is not called: their open booked calls (enrichment with a booked time) are abandoned. */
async function cancelBookedCalls(db: Db, personId: string): Promise<void> {
  const open = await all<{ id: number }>(db, "SELECT id FROM pool_enrichment WHERE person_id = ? AND status = 'open' AND scheduled_for IS NOT NULL", personId);
  for (const { id } of open) {
    await run(db, "UPDATE pool_enrichment SET status = 'abandoned', finished_at = ? WHERE id = ?", clock().toISOString(), id);
    await logEvent(db, "call_cancelled", { personId, data: { enrichmentId: id, reason: "opted_out" } });
  }
}

/** Add to the opt-out list. By email, or by person (all their emails). Returns the hashes added. */
export function optOut(db: Db, who: { email?: string; personId?: string }, origin: OptOutOrigin): Promise<number> {
  return tx(db, async (db) => {
    const secret = await getSecret(db);
    let personId = who.personId ?? null;
    let hashes: string[] = [];
    if (who.email) {
      const email = normEmail(who.email);
      hashes.push(emailHash(email, secret));
      personId ??= (await get<{ person_id: string }>(db, "SELECT person_id FROM pool_contact WHERE kind = 'email' AND value = ?", email))?.person_id ?? null;
    }
    if (who.personId) hashes.push(...(await personEmails(db, who.personId)).map((e) => emailHash(e, secret)), personHash(who.personId, secret));
    hashes = [...new Set(hashes)];
    for (const h of hashes) {
      await run(
        db,
        `INSERT INTO pool_suppression (email_hash, person_id, origin, created_at) VALUES (?, ?, ?, ?) AS incoming
         ON DUPLICATE KEY UPDATE person_id = COALESCE(pool_suppression.person_id, incoming.person_id)`,
        h,
        personId,
        origin,
        now(),
      );
    }
    await logEvent(db, "opted_out", { personId, data: { origin } });
    if (personId) await cancelBookedCalls(db, personId);
    return hashes.length;
  });
}
