// Web Push to the seeker's phone or desktop, even when the Routes app is closed. This is the one module that talks to the push
// services (through the `web-push` package, VAPID); the events that trigger a push are in pushEvents.ts.
// Rules held here:
//  - push is off without VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or without DATABASE_URL (subscriptions live in MySQL): a
//    "dry run" log line and nothing else; nothing ever breaks because push is off;
//  - demo and test seekers (ids starting demo-) never get a push and never store a subscription;
//  - a 404 or 410 from the push service means the subscription is gone: it is deleted;
//  - logs hold counts and status codes only: never an endpoint, a key, a name or a seeker id;
//  - a notification carries only the seeker's own news (title, one line, the app's path): never a count of requests, never a
//    waiting or declined request, never a mentor's contact.
import * as webpush from "web-push"; // web-push 4 is ESM with named exports only
import { BadRequest, codeOf } from "./errors";
import { claimPush, deletePushSub, listPushSubs, putPushSub, releasePush, type PushSub } from "./store";

export type PushPayload = { title: string; body: string; url: string; tag: string };
export type Vapid = { publicKey: string; privateKey: string; subject: string };
export type PushResult = { sent: number; removed: number; failed: number; skipped?: "off" | "demo" | "none" | "duplicate" };

const DEFAULT_SUBJECT = "https://caminos-production.up.railway.app";
/** The push service keeps an undelivered message this long (seconds), so a phone that is off for a while still gets it. */
const TTL_SECONDS = 12 * 60 * 60;
/** A push service that does not answer in this long counts as a failed send. */
const SEND_TIMEOUT_MS = 10_000;
const MAX_ENDPOINT = 700;
/**
 * The server POSTs to the endpoint a browser gives it, so only the push services of the browsers are accepted (Chrome, Edge,
 * Opera, Brave, Samsung: FCM; Firefox: Mozilla; Safari and iOS home-screen apps: Apple; old Edge: Windows).
 */
const PUSH_HOSTS = ["googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

export const isDemoSeeker = (seekerId: string): boolean => seekerId.startsWith("demo-");

/** The VAPID settings, or null when push is off (no keys, or no database to keep subscriptions in). */
export function vapidConfig(env: Partial<Record<string, string>> = process.env): Vapid | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey || !env.DATABASE_URL) return null;
  return { publicKey, privateKey, subject: env.VAPID_SUBJECT?.trim() || DEFAULT_SUBJECT };
}

/** The public key the page subscribes with, or null (off, or a demo account). */
export function publicKeyFor(seekerId: string, env: Partial<Record<string, string>> = process.env): string | null {
  return isDemoSeeker(seekerId) ? null : (vapidConfig(env)?.publicKey ?? null);
}

const b64urlBytes = (s: unknown, bytes: number): s is string => typeof s === "string" && /^[A-Za-z0-9_-]+$/.test(s) && Buffer.from(s, "base64url").length === bytes;

/** An https endpoint of a known push service: no credentials, no port, no IP address. Throws BadRequest. */
export function checkEndpoint(endpoint: unknown): string {
  if (typeof endpoint !== "string" || !endpoint || endpoint.length > MAX_ENDPOINT) throw new BadRequest("endpoint is required");
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    throw new BadRequest("endpoint must be a URL");
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) throw new BadRequest("endpoint must be an https URL");
  if (!PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) throw new BadRequest("endpoint is not a known push service");
  return endpoint;
}

/** The browser's PushSubscription (as its toJSON gives it): { endpoint, keys: { p256dh, auth } }. Throws BadRequest. */
export function checkSubscription(x: unknown): PushSub {
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s !== "object") throw new BadRequest("subscription is required");
  const endpoint = checkEndpoint(s.endpoint);
  const p256dh = s.keys?.p256dh;
  const auth = s.keys?.auth;
  if (!b64urlBytes(p256dh, 65) || !b64urlBytes(auth, 16)) throw new BadRequest("subscription keys are not valid");
  return { endpoint, p256dh, auth };
}

/** Stores a subscription. Not for demo or test seekers, and not while push is off. */
export async function subscribe(seekerId: string, s: PushSub, deps: Partial<PushDeps> = {}): Promise<{ ok: boolean; reason?: "off" | "demo" }> {
  const d = withDeps(deps);
  if (isDemoSeeker(seekerId)) return { ok: false, reason: "demo" };
  if (!d.config()) return { ok: false, reason: "off" };
  await d.put(seekerId, s);
  return { ok: true };
}

export type PushDeps = {
  config: () => Vapid | null;
  list: (seekerId: string) => Promise<PushSub[]>;
  put: (seekerId: string, s: PushSub) => Promise<void>;
  remove: (endpoint: string, seekerId?: string) => Promise<void>;
  claim: (seekerId: string, id: string) => Promise<boolean>;
  release: (seekerId: string, id: string) => Promise<void>;
  /** web-push's sendNotification: resolves on a 2xx, rejects with a WebPushError (statusCode) otherwise. */
  send: typeof webpush.sendNotification;
  log: (line: string) => void;
};
const real: PushDeps = {
  config: () => vapidConfig(),
  list: listPushSubs,
  put: putPushSub,
  remove: deletePushSub,
  claim: claimPush,
  release: releasePush,
  send: (sub, payload, options) => webpush.sendNotification(sub, payload, options),
  log: console.log,
};
export const withDeps = (d: Partial<PushDeps>): PushDeps => ({ ...real, ...d });

/** A push payload as the service worker reads it: short, and the path always inside the app. */
function wire(p: PushPayload): string {
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
  return JSON.stringify({ title: clip(p.title, 60), body: clip(p.body, 200), url: p.url.startsWith("/comunidad/") ? p.url : "/comunidad/", tag: clip(p.tag, 100) });
}

/** Sends to every device of the seeker. Never throws: a failure is a count and a status code in the log. */
export async function sendPush(seekerId: string, payload: PushPayload, deps: Partial<PushDeps> = {}): Promise<PushResult> {
  const d = withDeps(deps);
  const out: PushResult = { sent: 0, removed: 0, failed: 0 };
  if (isDemoSeeker(seekerId)) return { ...out, skipped: "demo" };
  const vapid = d.config();
  if (!vapid) {
    d.log("[push] off (no VAPID keys or no database): dry run, nothing sent");
    return { ...out, skipped: "off" };
  }
  let subs: PushSub[];
  try {
    subs = await d.list(seekerId);
  } catch (err) {
    d.log(`[push] subscriptions unavailable: ${codeOf(err)}`);
    return { ...out, failed: 1 };
  }
  if (!subs.length) return { ...out, skipped: "none" };
  const body = wire(payload);
  // All devices at once: one slow push service never holds up the others.
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await d.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: TTL_SECONDS, timeout: SEND_TIMEOUT_MS, vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey } });
        out.sent++;
      } catch (err) {
        const status = (err as { statusCode?: unknown }).statusCode;
        if (status === 404 || status === 410) {
          // The subscription is gone (the person turned notifications off or removed the app): forget it.
          try {
            await d.remove(s.endpoint);
          } catch (e) {
            d.log(`[push] could not delete a subscription: ${codeOf(e)}`);
          }
          out.removed++;
        } else {
          out.failed++;
          d.log(`[push] not delivered: ${typeof status === "number" ? status : codeOf(err)}`);
        }
      }
    }),
  );
  d.log(`[push] sent ${out.sent}, removed ${out.removed}, failed ${out.failed}`);
  return out;
}

/**
 * sendPush, but only the first time for this notification id ('<requestId>:<kind>', the in-app notifications' ids). Claimed
 * before the send (two runs never push twice). A seeker with no device is not marked, so a device added later still gets
 * what is still news; a push that reached no device because the service failed is un-marked. Only the timer pass's events
 * ('upcoming', 'joined_question') are derived again on the next pass and so retried; the three callback events ('accepted',
 * 'cancelled', 'confirmed') fire once and are not retried (the app's bell still shows them).
 */
export async function sendPushOnce(seekerId: string, id: string, payload: PushPayload, deps: Partial<PushDeps> = {}): Promise<PushResult> {
  const d = withDeps(deps);
  const out: PushResult = { sent: 0, removed: 0, failed: 0 };
  if (isDemoSeeker(seekerId)) return { ...out, skipped: "demo" };
  if (!d.config()) {
    d.log("[push] off (no VAPID keys or no database): dry run, nothing sent");
    return { ...out, skipped: "off" };
  }
  try {
    if (!(await d.list(seekerId)).length) return { ...out, skipped: "none" };
    if (!(await d.claim(seekerId, id))) return { ...out, skipped: "duplicate" };
  } catch (err) {
    d.log(`[push] notification not recorded: ${codeOf(err)}`);
    return { ...out, failed: 1 };
  }
  const r = await sendPush(seekerId, payload, d);
  if (r.sent === 0 && r.failed > 0) {
    try {
      await d.release(seekerId, id);
    } catch (err) {
      d.log(`[push] could not release a mark: ${codeOf(err)}`);
    }
  }
  return r;
}
