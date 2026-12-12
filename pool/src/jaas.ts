import crypto from "node:crypto";
import { clock, type Db } from "./db";
import { getMeeting } from "./meetings";

// The video call on JaaS (8x8), decision 683: both sides of a booked call join the same room inside Routes with no
// Jitsi account and no "waiting for a moderator". The server signs a short RS256 token (JWT) per person and call;
// the page passes it to the 8x8 IFrame API. Without the three JAAS_* variables the call stays on meet.jit.si.
// Who may get a token is checked by the caller: the seeker's session (caminos /api/meetings/call) or the mentor's
// signed link (web.ts). Docs: https://developer.8x8.com/jaas/docs/api-keys-jwt

/** What a call page needs to open the call. `jwt` is null on meet.jit.si. */
export type CallJoin = { domain: string; script: string; roomName: string; jwt: string | null };

type JaasKeys = { appId: string; kid: string; key: crypto.KeyObject };

/** The token lives this long; a call is 30 minutes, the rest covers joining late or again. */
export const JAAS_TOKEN_MIN = 180;

let cached: { src: string; keys: JaasKeys | null } | null = null;

/** The JaaS keys from JAAS_APP_ID, JAAS_KEY_ID and JAAS_PRIVATE_KEY (PEM; "\n" written as two characters works too). Null when one is missing or the key does not load. */
export function jaasKeys(env: NodeJS.ProcessEnv = process.env): JaasKeys | null {
  const appId = env.JAAS_APP_ID?.trim() ?? "";
  const keyId = env.JAAS_KEY_ID?.trim() ?? "";
  const pem = (env.JAAS_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  const src = `${appId}\u0000${keyId}\u0000${pem}`;
  if (cached?.src === src) return cached.keys;
  let keys: JaasKeys | null = null;
  if (appId && keyId && pem && /^[\w-]+$/.test(appId) && /^[\w/-]+$/.test(keyId)) {
    try {
      // The console shows the key id as "<appId>/<id>"; accept the short id too.
      keys = { appId, kid: keyId.includes("/") ? keyId : `${appId}/${keyId}`, key: crypto.createPrivateKey(pem) };
    } catch {
      console.warn("[pool] JAAS_PRIVATE_KEY does not load: the call stays on meet.jit.si");
    }
  }
  cached = { src, keys };
  return keys;
}

const b64url = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** Signs the token for one person in one room. Both sides are moderators: a 1:1 call, nobody waits for the other. */
export function jaasToken(keys: JaasKeys, room: string, user: { id: string; name: string }, at: Date = clock()): string {
  const now = Math.floor(at.getTime() / 1000);
  const header = { alg: "RS256", kid: keys.kid, typ: "JWT" };
  const payload = {
    aud: "jitsi",
    iss: "chat",
    sub: keys.appId,
    room, // the room name without the "<appId>/" prefix: this token opens only this call
    iat: now,
    nbf: now - 10,
    exp: now + JAAS_TOKEN_MIN * 60,
    context: {
      user: { id: user.id, name: user.name, avatar: "", email: "", moderator: "true", "hidden-from-recorder": false },
      features: { livestreaming: false, "outbound-call": false, "sip-outbound-call": false, transcription: false, recording: false },
      room: { regex: false },
    },
  };
  const body = `${b64url(header)}.${b64url(payload)}`;
  return `${body}.${crypto.sign("sha256", Buffer.from(body), keys.key).toString("base64url")}`;
}

/** How to open the call of `room` for one person: JaaS with a token when the keys are set, else meet.jit.si. */
export function callJoin(room: string, user: { id: string; name: string }, at: Date = clock(), env: NodeJS.ProcessEnv = process.env): CallJoin {
  if (!/^[\w-]+$/.test(room)) throw new Error("bad room");
  const keys = jaasKeys(env);
  if (!keys) return { domain: "meet.jit.si", script: "https://meet.jit.si/external_api.js", roomName: room, jwt: null };
  return { domain: "8x8.vc", script: `https://8x8.vc/${keys.appId}/external_api.js`, roomName: `${keys.appId}/${room}`, jwt: jaasToken(keys, room, user, at) };
}

/**
 * The seeker side: how this seeker opens the call of `requestId`, or null when it is not their booked call (someone
 * else's request, not accepted, no approved time, cancelled). `name` is the first name shown in the call.
 */
export async function seekerCallJoin(db: Db, requestId: string, seekerId: string, name: string, at: Date = clock()): Promise<CallJoin | null> {
  const m = await getMeeting(db, requestId, at);
  if (!m || m.seekerId !== seekerId) return null;
  const shown = name.replace(/[\u0000-\u001f<>]/g, "").trim().split(/\s+/)[0].slice(0, 40);
  return callJoin(m.room, { id: callUserId(seekerId), name: shown || "Invitado" }, at);
}

/** The user id in the token: a hash, so no pool or Google id goes to 8x8. */
export const callUserId = (personId: string): string => crypto.createHash("sha256").update(`routes-call:${personId}`).digest("hex").slice(0, 24);

/** The link to open the call outside Routes (the "open in a new tab" fallback); the token goes in ?jwt= on JaaS. */
export const callLink = (j: CallJoin): string =>
  `https://${j.domain}/${j.roomName}${j.jwt ? `?jwt=${encodeURIComponent(j.jwt)}` : ""}`;
