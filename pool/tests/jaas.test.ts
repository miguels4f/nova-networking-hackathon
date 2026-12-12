// The call on JaaS (8x8), decision 683: the server-signed token (claims, expiry, room), the fallback to meet.jit.si
// without the keys, and who may get a token (the seeker of the booked call; the mentor through the signed link).
import crypto from "node:crypto";
import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, type Db } from "../src/db";
import { importRows } from "../src/import";
import { meetingLink, requestLink } from "../src/links";
import { JAAS_TOKEN_MIN, callJoin, callLink, callUserId, jaasKeys, jaasToken, seekerCallJoin } from "../src/jaas";
import { cancelMeeting } from "../src/reminders";
import { acceptRequest, recordRequest, scheduleRequest } from "../src/requests";
import { handleMeeting, handleMentor } from "../src/web";
import { dbDescribe, memdb, mentorRow } from "./helpers";

const APP = "vpaas-magic-cookie-0123456789abcdef0123456789abcdef";
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const AT = new Date("2026-12-12T10:00:00Z");
const ROOM = "Routes-0123456789abcdef";

function setKeys(pem = PEM) {
  vi.stubEnv("JAAS_APP_ID", APP);
  vi.stubEnv("JAAS_KEY_ID", "k1");
  vi.stubEnv("JAAS_PRIVATE_KEY", pem);
}
function clearKeys() {
  for (const k of ["JAAS_APP_ID", "JAAS_KEY_ID", "JAAS_PRIVATE_KEY"]) vi.stubEnv(k, "");
}

/** The header and payload of a token, after checking its RS256 signature with the public key. */
function decode(jwt: string): { header: any; payload: any } {
  const [h, p, s] = jwt.split(".");
  expect(crypto.verify("sha256", Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, "base64url"))).toBe(true);
  return { header: JSON.parse(Buffer.from(h, "base64url").toString()), payload: JSON.parse(Buffer.from(p, "base64url").toString()) };
}

beforeEach(() => { clearKeys(); vi.stubEnv("PUBLIC_URL", "http://example.test"); });
afterEach(() => vi.unstubAllEnvs());

describe("JaaS token (no database)", () => {
  it("signs RS256 with the kid, the app as sub, this room only, both sides moderators, 3 hours", () => {
    setKeys();
    const keys = jaasKeys()!;
    const { header, payload } = decode(jaasToken(keys, ROOM, { id: "u1", name: "Ana" }, AT));
    expect(header).toEqual({ alg: "RS256", kid: `${APP}/k1`, typ: "JWT" });
    const now = AT.getTime() / 1000;
    expect(payload).toMatchObject({ aud: "jitsi", iss: "chat", sub: APP, room: ROOM, iat: now, nbf: now - 10, exp: now + JAAS_TOKEN_MIN * 60 });
    expect(JAAS_TOKEN_MIN).toBe(180);
    expect(payload.context.user).toMatchObject({ id: "u1", name: "Ana", moderator: "true" });
    expect(payload.context.features).toMatchObject({ recording: false, livestreaming: false, transcription: false, "outbound-call": false });
    expect(payload.context.room).toEqual({ regex: false });
  });

  it("accepts the key id with the app prefix and a PEM with \\n written as text", () => {
    vi.stubEnv("JAAS_APP_ID", APP);
    vi.stubEnv("JAAS_KEY_ID", `${APP}/k2`);
    vi.stubEnv("JAAS_PRIVATE_KEY", PEM.replace(/\n/g, "\\n"));
    expect(decode(jaasToken(jaasKeys()!, ROOM, { id: "u", name: "A" }, AT)).header.kid).toBe(`${APP}/k2`);
  });

  it("callJoin: 8x8.vc with <appId>/<room> and a token with the keys; meet.jit.si without them or with a bad key", () => {
    setKeys();
    const j = callJoin(ROOM, { id: "u", name: "Ana" }, AT);
    expect(j).toMatchObject({ domain: "8x8.vc", script: `https://8x8.vc/${APP}/external_api.js`, roomName: `${APP}/${ROOM}` });
    expect(decode(j.jwt!).payload.room).toBe(ROOM);
    expect(callLink(j)).toBe(`https://8x8.vc/${APP}/${ROOM}?jwt=${j.jwt}`);
    clearKeys();
    const plain = callJoin(ROOM, { id: "u", name: "Ana" }, AT);
    expect(plain).toEqual({ domain: "meet.jit.si", script: "https://meet.jit.si/external_api.js", roomName: ROOM, jwt: null });
    expect(callLink(plain)).toBe(`https://meet.jit.si/${ROOM}`);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setKeys("not a key");
    expect(callJoin(ROOM, { id: "u", name: "Ana" }, AT).domain).toBe("meet.jit.si");
    expect(() => callJoin("a/b", { id: "u", name: "A" }, AT)).toThrow("bad room");
  });

  it("the user id is a hash, never the pool or Google id", () => {
    expect(callUserId("g-123")).toMatch(/^[0-9a-f]{24}$/);
    expect(callUserId("g-123")).not.toContain("123");
    expect(callUserId("g-123")).not.toBe(callUserId("g-124"));
  });
});

// --- with a database -------------------------------------------------------------------------------

const MON_9 = "2026-12-14T09:00:00+01:00";

async function booked(db: Db): Promise<{ requestId: string; mentorId: string }> {
  await importRows(db, [mentorRow("Ana", { name: "Ana Perez" })]);
  const mentorId = (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = 'Ana Perez'"))!.id;
  const requestId = await recordRequest(db, { seekerId: "g-1", mentorId });
  await acceptRequest(db, requestId, [MON_9]);
  await scheduleRequest(db, { requestId, seekerId: "g-1", when: MON_9 });
  return { requestId, mentorId };
}

function fakeReq(method: string, url: string): http.IncomingMessage {
  const r = Readable.from([]) as unknown as http.IncomingMessage;
  Object.assign(r, { method, url, headers: {} });
  return r;
}
async function hit(db: Db, url: string, handler: typeof handleMentor): Promise<{ status: number; body: string; headers: Record<string, string> }> {
  let status = 0, body = "", headers: Record<string, string> = {};
  const res = {
    writeHead(s: number, h: Record<string, string>) { status = s; headers = h ?? {}; return res; },
    end(b?: string) { body = b ?? ""; },
  } as unknown as http.ServerResponse;
  await handler(fakeReq("GET", url), res, db);
  return { status, body, headers };
}
const tokenIn = (body: string): string | null => body.match(/"jwt":"([\w.-]+)"/)?.[1] ?? null;

dbDescribe("who gets a JaaS token", () => {
  it("the seeker of the booked call only: not another seeker, not before a time, not after a cancel", async () => {
    setKeys();
    const db = await memdb();
    await importRows(db, [mentorRow("Ana", { name: "Ana Perez" })]);
    const mentorId = (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = 'Ana Perez'"))!.id;
    const requestId = await recordRequest(db, { seekerId: "g-1", mentorId });
    await acceptRequest(db, requestId, [MON_9]);
    expect(await seekerCallJoin(db, requestId, "g-1", "Lucía", AT)).toBeNull(); // no time approved yet
    await scheduleRequest(db, { requestId, seekerId: "g-1", when: MON_9 });
    const j = await seekerCallJoin(db, requestId, "g-1", "Lucía García\n<b>", AT);
    expect(j?.domain).toBe("8x8.vc");
    const { payload } = decode(j!.jwt!);
    expect(payload.context.user).toMatchObject({ name: "Lucía", id: callUserId("g-1") });
    expect(j!.roomName).toBe(`${APP}/${payload.room}`);
    expect(await seekerCallJoin(db, requestId, "g-2", "Eva", AT)).toBeNull(); // someone else's call
    expect(await seekerCallJoin(db, "r_missing", "g-1", "Lucía", AT)).toBeNull();
    await cancelMeeting(db, requestId, "seeker");
    expect(await seekerCallJoin(db, requestId, "g-1", "Lucía", AT)).toBeNull();
  });

  it("the mentor's signed link and the meeting link put a token for the same room in the call page; a bad link gets none", async () => {
    setKeys();
    const db = await memdb();
    const { requestId } = await booked(db);
    const link = new URL(await requestLink(db, requestId, "accept"));
    const base = link.pathname;
    const live = await hit(db, `${base}/llamada`, handleMentor);
    expect(live.status).toBe(200);
    expect(live.body).toContain(`"script":"https://8x8.vc/${APP}/external_api.js"`);
    expect(live.body).toContain(`"domain":"8x8.vc"`);
    expect(live.body).toContain("prejoinConfig:{enabled:false}");
    expect(live.headers["content-security-policy"]).toContain("frame-src https://8x8.vc");
    expect(live.headers["content-security-policy"]).toContain("script-src 'nonce-");
    const mentorTok = decode(tokenIn(live.body)!).payload;
    expect(mentorTok.context.user.name).toBe("Ana");

    const meet = new URL(await meetingLink(db, requestId)).pathname;
    const shared = await hit(db, `${meet}/llamada`, handleMeeting);
    expect(shared.status).toBe(200);
    expect(decode(tokenIn(shared.body)!).payload.room).toBe(mentorTok.room); // same room for both sides
    const seeker = await seekerCallJoin(db, requestId, "g-1", "Lucía", AT);
    expect(decode(seeker!.jwt!).payload.room).toBe(mentorTok.room);

    const bad = await hit(db, `${base.slice(0, -3)}xyz/llamada`, handleMentor);
    expect(tokenIn(bad.body)).toBeNull();
    const badMeet = await hit(db, `${meet.slice(0, -3)}xyz/llamada`, handleMeeting);
    expect(badMeet.status).toBe(404);
    expect(tokenIn(badMeet.body)).toBeNull();
  });

  it("without the keys the pages stay on meet.jit.si with no token", async () => {
    const db = await memdb();
    const { requestId } = await booked(db);
    const live = await hit(db, `${new URL(await requestLink(db, requestId, "accept")).pathname}/llamada`, handleMentor);
    expect(live.body).toContain(`"script":"https://meet.jit.si/external_api.js"`);
    expect(live.body).toContain(`"jwt":null`);
    expect(live.headers["content-security-policy"]).toContain("frame-src https://meet.jit.si");
  });
});
