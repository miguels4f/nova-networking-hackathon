import crypto from "node:crypto";
import { getSecret, type Db } from "./db";

// Signed links for the mentor pages. A token is base64url("<kind>:<id>") + "." + base64url(HMAC-SHA256),
// signed with a key derived from the pool secret (POOL_SECRET, or the one in pool_meta), so nobody can
// build a link for another person or request. The id is readable inside the token (it is not a secret);
// the signature is what makes the link unguessable. Links do not expire: the mentor opens them from an email.

export type TokenKind = "m" | "r" | "v" | "x" | "y"; // m = a mentor's own page, r = answer to one request, v = the meeting of one request (/reunion/), x = cancel one request's call (/mentor/x/, either side), y = confirm attendance at one request's call (/mentor/y/, either side)

const b64 = (x: string | Buffer): string => Buffer.from(x).toString("base64url");

const signature = (secret: string, payload: string): Buffer =>
  crypto.createHmac("sha256", crypto.createHmac("sha256", secret).update("mentor-links-v1").digest()).update(payload).digest();

export function makeToken(secret: string, kind: TokenKind, id: string): string {
  const payload = b64(`${kind}:${id}`);
  return `${payload}.${b64(signature(secret, payload))}`;
}

/** The kind and id inside a token, or null when it is malformed or its signature is wrong. */
export function readToken(secret: string, token: string): { kind: TokenKind; id: string } | null {
  if (typeof token !== "string" || token.length > 400 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [payload, sig] = token.split(".");
  const given = Buffer.from(sig, "base64url");
  const want = signature(secret, payload);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
  const m = /^([mrvxy]):(.{1,191})$/s.exec(Buffer.from(payload, "base64url").toString("utf8"));
  return m ? { kind: m[1] as TokenKind, id: m[2] } : null;
}

/** The public address of the app (PUBLIC_URL, default http://localhost:5173), without a trailing slash. */
export const publicUrl = (): string => (process.env.PUBLIC_URL?.trim() || "http://localhost:5173").replace(/\/+$/, "");

/** The link to a mentor's own page: <PUBLIC_URL>/mentor/<token>. For the emails. */
export async function mentorLink(db: Db, personId: string): Promise<string> {
  return `${publicUrl()}/mentor/${makeToken(await getSecret(db), "m", personId)}`;
}

/** The link a request mail carries: <PUBLIC_URL>/mentor/r/<token>?a=accept|decline opens a page that asks (the answer is a POST there). For the emails. */
export async function requestLink(db: Db, requestId: string, action: "accept" | "decline"): Promise<string> {
  return `${publicUrl()}/mentor/r/${makeToken(await getSecret(db), "r", requestId)}?a=${action}`;
}

/** The link both people get for an accepted, scheduled request: <PUBLIC_URL>/reunion/<token>. A v token opens nothing under /mentor/. For the emails. */
export async function meetingLink(db: Db, requestId: string): Promise<string> {
  return `${publicUrl()}/reunion/${makeToken(await getSecret(db), "v", requestId)}`;
}

/** The request id inside a meeting token, or null when it is malformed, wrongly signed or another kind of token. */
export async function readMeetingToken(db: Db, token: string): Promise<string | null> {
  const t = readToken(await getSecret(db), token);
  return t?.kind === "v" ? t.id : null;
}

/** The "stop" link for a request email: <PUBLIC_URL>/mentor/r/<token>/optout. A GET shows a confirmation page, only the POST opts out. For the emails. */
export async function stopLink(db: Db, requestId: string): Promise<string> {
  return `${publicUrl()}/mentor/r/${makeToken(await getSecret(db), "r", requestId)}/optout`;
}

/** The link that cancels a booked call: <PUBLIC_URL>/mentor/x/<x token>. A GET shows a confirm page, only the POST cancels. The token holds the request id and which side holds the link, and opens nothing else. Safe for a mail the seeker reads (it is neither an m nor an r token). */
export async function cancelLink(db: Db, requestId: string, side: "mentor" | "seeker"): Promise<string> {
  return `${publicUrl()}/mentor/x/${makeToken(await getSecret(db), "x", `${side}:${requestId}`)}`;
}

/** The request and the side inside a cancel token, or null when it is malformed, wrongly signed or another kind of token. */
export async function readCancelToken(db: Db, token: string): Promise<{ requestId: string; side: "mentor" | "seeker" } | null> {
  const t = readToken(await getSecret(db), token);
  const m = t?.kind === "x" ? /^(mentor|seeker):(.+)$/s.exec(t.id) : null;
  return m ? { side: m[1] as "mentor" | "seeker", requestId: m[2] } : null;
}

/** The link that confirms attendance the day before: <PUBLIC_URL>/mentor/y/<y token>. A GET shows one button ("I'll be there"), only the POST confirms. The token holds the request id and which side holds the link (it confirms only that side), and opens nothing else. Safe for a mail the seeker reads. */
export async function attendLink(db: Db, requestId: string, side: "mentor" | "seeker"): Promise<string> {
  return `${publicUrl()}/mentor/y/${makeToken(await getSecret(db), "y", `${side}:${requestId}`)}`;
}

/** The request and the side inside an attendance token, or null when it is malformed, wrongly signed or another kind of token. */
export async function readAttendToken(db: Db, token: string): Promise<{ requestId: string; side: "mentor" | "seeker" } | null> {
  const t = readToken(await getSecret(db), token);
  const m = t?.kind === "y" ? /^(mentor|seeker):(.+)$/s.exec(t.id) : null;
  return m ? { side: m[1] as "mentor" | "seeker", requestId: m[2] } : null;
}

/** <PUBLIC_URL>/mentor/<m token>/profile: the profile form for review, any level but C. For the refresh mail. */
export async function profileLink(db: Db, personId: string): Promise<string> {
  return `${await mentorLink(db, personId)}/profile`;
}

/** <PUBLIC_URL>/mentor/<m token>/fresh: "is your path still current?", one button. For the refresh mail. */
export async function freshLink(db: Db, personId: string): Promise<string> {
  return `${await mentorLink(db, personId)}/fresh`;
}
