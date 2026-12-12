import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, all, clock, get, logEvent, now, run, tx, type Db } from "./db";
import type { OptOutOrigin } from "./types";

// Opt-out is global: an HMAC of the normalised email, so the list survives deleting the person and
// matches across sources without keeping the address. One secret: POOL_SECRET, or a random one
// created once in data/pool/secret.

export const normEmail = (email: string): string => email.trim().toLowerCase();

function poolSecret(): string {
  if (process.env.POOL_SECRET) return process.env.POOL_SECRET;
  const file = path.join(DATA_DIR, "pool", "secret");
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const secret = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

/** HMAC-SHA256 hex of the normalised email. `secret` is for tests. */
export function emailHash(email: string, secret: string = poolSecret()): string {
  return crypto.createHmac("sha256", secret).update(normEmail(email)).digest("hex");
}

/** A person with no email can still opt out: their id is hashed instead. */
const personHash = (personId: string) => emailHash(`person:${personId}`);

function personEmails(db: Db, personId: string): string[] {
  return all<{ value: string }>(db, "SELECT value FROM contact WHERE person_id = ? AND kind = 'email'", personId).map(
    (r) => r.value,
  );
}

export function isSuppressed(db: Db, email: string): boolean {
  return !!get(db, "SELECT 1 AS x FROM suppression WHERE email_hash = ?", emailHash(email));
}

export function personOptedOut(db: Db, personId: string): boolean {
  if (get(db, "SELECT 1 AS x FROM suppression WHERE person_id = ?", personId)) return true;
  return personEmails(db, personId).some((e) => isSuppressed(db, e));
}

/** A mentor who opts out is not called: their open booked calls (enrichment with a booked time) are abandoned. */
function cancelBookedCalls(db: Db, personId: string): void {
  const open = all<{ id: number }>(db, "SELECT id FROM enrichment WHERE person_id = ? AND status = 'open' AND scheduled_for IS NOT NULL", personId);
  for (const { id } of open) {
    run(db, "UPDATE enrichment SET status = 'abandoned', finished_at = ? WHERE id = ?", clock().toISOString(), id);
    logEvent(db, "call_cancelled", { personId, data: { enrichmentId: id, reason: "opted_out" } });
  }
}

/** Add to the opt-out list. By email, or by person (all their emails). Returns the hashes added. */
export function optOut(db: Db, who: { email?: string; personId?: string }, origin: OptOutOrigin): number {
  return tx(db, () => {
    let personId = who.personId ?? null;
    let hashes: string[] = [];
    if (who.email) {
      const email = normEmail(who.email);
      hashes.push(emailHash(email));
      personId ??= get<{ person_id: string }>(db, "SELECT person_id FROM contact WHERE kind = 'email' AND value = ?", email)?.person_id ?? null;
    }
    if (who.personId) hashes.push(...personEmails(db, who.personId).map((e) => emailHash(e)), personHash(who.personId));
    hashes = [...new Set(hashes)];
    for (const h of hashes) {
      run(
        db,
        `INSERT INTO suppression (email_hash, person_id, origin, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(email_hash) DO UPDATE SET person_id = COALESCE(person_id, excluded.person_id)`,
        h,
        personId,
        origin,
        now(),
      );
    }
    logEvent(db, "opted_out", { personId, data: { origin } });
    if (personId) cancelBookedCalls(db, personId);
    return hashes.length;
  });
}
