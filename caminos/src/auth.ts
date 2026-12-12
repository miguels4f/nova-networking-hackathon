// Sign-in for the entry screen: Google Sign In (Google Identity Services) or demo mode.
// The browser sends Google's ID token; the server checks it with Google's tokeninfo endpoint
// (signature, expiry) and then checks audience, issuer and email itself. The seeker id is
// "g-<sub>" (Google's stable account id) or "demo-<random>" in demo mode. The server then hands
// out its own session token (HMAC-signed seeker id), and the interview routes take the seeker id
// from that token, never from the request body.
import crypto from "node:crypto";
import { validId } from "./interview";

export type Account = { seekerId: string; name: string; email: string; demo: boolean };
export type GoogleClaims = { aud?: string; iss?: string; sub?: string; email?: string; email_verified?: string | boolean; name?: string; given_name?: string; exp?: string | number };

const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const SESSION_DAYS = 7;

/** Checks the claims Google returned for an ID token. Throws with a short reason when one is wrong. */
export function accountFromClaims(c: GoogleClaims, clientId: string, nowSec = Date.now() / 1000): Account {
  if (!clientId) throw new Error("Google sign-in is not configured");
  if (c.aud !== clientId) throw new Error("token is for another app");
  if (!c.iss || !ISSUERS.includes(c.iss)) throw new Error("token is not from Google");
  if (!c.exp || Number(c.exp) < nowSec) throw new Error("token expired");
  if (!c.sub || !/^[0-9]{1,40}$/.test(c.sub)) throw new Error("token has no account id");
  if (c.email_verified !== true && c.email_verified !== "true") throw new Error("email not verified");
  const seekerId = `g-${c.sub}`;
  if (!validId(seekerId)) throw new Error("token has no account id");
  return { seekerId, name: c.name || c.given_name || c.email || "", email: c.email || "", demo: false };
}

/** Asks Google to check an ID token (signature and expiry), then checks the claims. */
export async function verifyGoogleToken(credential: string, clientId: string, fetchFn: typeof fetch = fetch): Promise<Account> {
  if (!clientId) throw new Error("Google sign-in is not configured");
  if (typeof credential !== "string" || credential.length > 4096 || credential.split(".").length !== 3) throw new Error("bad token");
  const r = await fetchFn(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!r.ok) throw new Error("Google rejected the token");
  return accountFromClaims((await r.json()) as GoogleClaims, clientId);
}

/** Demo account: a random id the browser keeps, so a returning demo user finds their sessions. */
export function demoAccount(demoId: unknown): Account {
  const seekerId = typeof demoId === "string" && /^demo-[a-z0-9-]{8,40}$/.test(demoId) ? demoId : `demo-${crypto.randomUUID()}`;
  return { seekerId, name: "Invitado", email: "", demo: true };
}

// Session tokens: "<seekerId>.<expiry>.<hmac>". The secret is SESSION_SECRET or a random one per
// server start (then a restart signs everyone out, which is fine for the demo).
const secret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const mac = (payload: string) => crypto.createHmac("sha256", secret).update(payload).digest("base64url");

export function issueSession(seekerId: string, nowMs = Date.now()): string {
  const payload = `${seekerId}.${Math.floor(nowMs / 1000) + SESSION_DAYS * 86400}`;
  return `${payload}.${mac(payload)}`;
}

/** Returns the seeker id of a valid, unexpired session token, or null. */
export function readSession(token: unknown, nowMs = Date.now()): string | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [seekerId, exp, sig] = parts;
  const want = Buffer.from(mac(`${seekerId}.${exp}`));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  if (Number(exp) < nowMs / 1000 || !validId(seekerId)) return null;
  return seekerId;
}

// Mentor links: the intro email carries a link the mentor opens to answer (no account needed).
// "<seekerId>.<mentorId>.<hmac>"; the "mentor:" prefix keeps it from ever being a session token.
const mentorMac = (seekerId: string, mentorId: string) => mac(`mentor:${seekerId}.${mentorId}`);

export function mentorToken(seekerId: string, mentorId: string): string {
  return `${seekerId}.${mentorId}.${mentorMac(seekerId, mentorId)}`;
}

/** The seeker and mentor a mentor link points to, or null if it was not signed by this server. */
export function readMentorToken(token: unknown): { seekerId: string; mentorId: string } | null {
  if (typeof token !== "string" || token.length > 300) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [seekerId, mentorId, sig] = parts;
  if (!validId(seekerId) || !/^[A-Za-z0-9_-]{1,40}$/.test(mentorId)) return null;
  const want = Buffer.from(mentorMac(seekerId, mentorId));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  return { seekerId, mentorId };
}
