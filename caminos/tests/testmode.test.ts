// Test mode (src/testmode.ts): the key check, the sample data, and that a test seeker never reaches the pool or an inbox.
// The last two groups start the real server (tsx src/server.ts) on a free port, without a database or a Claude key.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoAccount, readSession } from "../src/auth";
import { kitMentors } from "../src/index";
import { missingFields } from "../src/interview";
import { MIN_KEY_LENGTH, STAGES, checkTestKey, isTestSeeker, newTestSeekerId, reachesPool, sampleMatch, sampleMentor, seedFile, testKey, testMeetings } from "../src/testmode";

const KEY = "test-key-0123456789abcdef";

describe("test key", () => {
  it("is off when TEST_MODE_KEY is missing or too short", () => {
    expect(testKey({})).toBe("");
    expect(testKey({ TEST_MODE_KEY: "x".repeat(MIN_KEY_LENGTH - 1) })).toBe("");
    expect(checkTestKey(KEY, "")).toBe("off");
  });
  it("refuses a wrong, empty or non-text key", () => {
    expect(checkTestKey("nope", KEY)).toBe("bad");
    expect(checkTestKey(KEY + "x", KEY)).toBe("bad");
    expect(checkTestKey("", KEY)).toBe("bad");
    expect(checkTestKey(undefined, KEY)).toBe("bad");
    expect(checkTestKey({ key: KEY }, KEY)).toBe("bad");
  });
  it("accepts the right key", () => {
    expect(testKey({ TEST_MODE_KEY: ` ${KEY} ` })).toBe(KEY);
    expect(checkTestKey(KEY, KEY)).toBe("ok");
  });
});

describe("test seeker and sample data", () => {
  const mentor = sampleMentor(kitMentors());
  it("is a demo account that never reaches the pool", () => {
    const id = newTestSeekerId();
    expect(id).toMatch(/^demo-test-[0-9a-f]{24}$/);
    expect(isTestSeeker(id)).toBe(true);
    expect(reachesPool(id)).toBe(false);
    expect(reachesPool("g-1234567890")).toBe(true);
  });
  it("cannot be claimed through demo sign-in", () => {
    const id = newTestSeekerId();
    expect(demoAccount(id).seekerId).not.toBe(id);
    expect(demoAccount("demo-abcdef123456").seekerId).toBe("demo-abcdef123456");
  });
  it("seeds every stage: empty profile first, then complete, then one demo request", () => {
    const id = newTestSeekerId();
    expect(missingFields(seedFile(id, "fresh", mentor, "Ana").profile).length).toBeGreaterThan(0);
    for (const stage of STAGES.slice(1)) expect(missingFields(seedFile(id, stage, mentor, "Ana").profile)).toEqual([]);
    expect(seedFile(id, "profile", mentor, "Ana").requests).toBeUndefined();
    const status = (s: (typeof STAGES)[number]) => seedFile(id, s, mentor, "Ana").requests![0];
    expect(status("accepted")).toMatchObject({ status: "accepted", poolRequestId: `demo_${mentor.id}` });
    expect(status("accepted").slots).toHaveLength(5);
    expect(status("scheduled")).toMatchObject({ status: "scheduled" });
    expect(status("met").meeting?.analysis).toBeUndefined();
    expect(status("analysis").meeting?.analysis?.targetRole).toBeTruthy();
    expect(seedFile(id, "community", mentor, "Ana").community?.name).toBeTruthy();
  });
  it("lists the calls of a test seeker from the file", () => {
    const links = () => ({ jitsi: "https://meet.jit.si/x", calendar: "https://calendar.google.com/x" });
    const accepted = testMeetings(seedFile(newTestSeekerId(), "accepted", mentor, "Ana"), () => "PM", links);
    expect(accepted).toMatchObject([{ requestId: `demo_${mentor.id}`, mentorName: "Ana", call: null }]);
    expect(accepted[0].slots).toHaveLength(5);
    const booked = testMeetings(seedFile(newTestSeekerId(), "scheduled", mentor, "Ana"), () => "PM", links);
    expect(booked[0].call).toMatchObject({ feedbackOpen: true, feedbackGiven: false });
    expect(testMeetings(seedFile(newTestSeekerId(), "profile", mentor, "Ana"), () => "", links)).toEqual([]);
  });
});

// ---- the real server ----------------------------------------------------------------------------
const here = path.dirname(fileURLToPath(import.meta.url));
const tsx = path.resolve(here, "../node_modules/tsx/dist/cli.mjs");

async function freePort(): Promise<number> {
  return new Promise((ok) => {
    const s = http.createServer().listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => ok(p));
    });
  });
}

/** Starts the server with test-only settings: no database, no Claude, no Google, mail pointed at a local fake relay. */
async function startServer(env: Record<string, string>): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const child: ChildProcess = spawn(process.execPath, [tsx, path.resolve(here, "../src/server.ts")], {
    env: {
      ...process.env,
      PORT: String(port), HOST: "127.0.0.1", INTERVIEW_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "caminos-test-")),
      DATABASE_URL: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", GOOGLE_CLIENT_ID: "", ELEVENLABS_API_KEY: "",
      ZEPTOMAIL_TOKEN: "", ZEPTOMAIL_FROM: "", TEST_MODE_KEY: "",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((ok, fail) => {
    const timer = setTimeout(() => fail(new Error("server did not start")), 60000);
    child.stdout!.on("data", (d) => { if (String(d).includes("caminos on")) { clearTimeout(timer); ok(); } });
    child.on("exit", (code) => fail(new Error(`server exited ${code}`)));
  });
  return { url: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

const post = async (url: string, body: unknown, token?: string) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
};

describe("POST /api/auth/test on the server", () => {
  let on: { url: string; stop: () => void };
  let off: { url: string; stop: () => void };
  beforeAll(async () => {
    [on, off] = await Promise.all([startServer({ TEST_MODE_KEY: KEY }), startServer({})]);
  }, 90000);
  afterAll(() => { on?.stop(); off?.stop(); });

  it("is off (404) when the server has no key", async () => {
    expect((await post(`${off.url}/api/auth/test`, { key: KEY, stage: "profile" })).status).toBe(404);
  });
  it("refuses a wrong key (403)", async () => {
    const r = await post(`${on.url}/api/auth/test`, { key: "wrong-key-0123456789", stage: "profile" });
    expect(r.status).toBe(403);
    expect(r.body.token).toBeUndefined();
  });
  it("gives a normal signed session for a fresh test seeker with the right key", async () => {
    const r = await post(`${on.url}/api/auth/test`, { key: KEY, stage: "profile" });
    expect(r.status).toBe(200);
    expect(r.body.account.seekerId).toMatch(/^demo-test-/);
    // The token is a real session: signed (it works on a protected route) and readable by auth.ts's format.
    const seeker = await post(`${on.url}/api/seeker`, {}, r.body.token);
    expect(seeker.status).toBe(200);
    expect(seeker.body.complete).toBe(true);
    // A tampered token is refused like any other.
    expect((await post(`${on.url}/api/seeker`, {}, r.body.token.slice(0, -2) + "xx")).status).toBe(401);
    expect(readSession("demo-test-abc.9999999999.forged")).toBeNull();
  });
  it("keeps test seekers' posts out of a real seeker's community", async () => {
    const t = await post(`${on.url}/api/auth/test`, { key: KEY, stage: "community" });
    const mine = (await post(`${on.url}/api/community`, {}, t.body.token)).body.feed;
    expect(mine.posts.length).toBeGreaterThan(0); // the test seeker sees its own sample post
    const demo = await post(`${on.url}/api/auth/demo`, {});
    await post(`${on.url}/api/community/join`, { name: mine.name }, demo.body.token);
    const theirs = (await post(`${on.url}/api/community`, {}, demo.body.token)).body.feed;
    expect(theirs.posts).toEqual([]);
    expect(theirs.members).toBe(1);
  });
  it("rejects an unknown stage", async () => {
    expect((await post(`${on.url}/api/auth/test`, { key: KEY, stage: "nope" })).status).toBe(400);
  });
});

describe("a test seeker sends no mail", () => {
  let srv: { url: string; stop: () => void };
  let relay: http.Server;
  let mails = 0;
  beforeAll(async () => {
    // A fake mail relay: every call to it would be an email. Configured as the server's relay with an allowlist.
    relay = http.createServer((req, res) => { mails++; res.end("{}"); });
    const port = await new Promise<number>((ok) => relay.listen(0, "127.0.0.1", () => ok((relay.address() as { port: number }).port)));
    srv = await startServer({ TEST_MODE_KEY: KEY, MAIL_RELAY_URL: `http://127.0.0.1:${port}/`, MAIL_RELAY_SECRET: "s", EMAIL_ALLOWLIST: "mentor@example.com" });
  }, 90000);
  afterAll(() => { srv?.stop(); relay?.close(); });

  it("intro request, booking and after-call feedback all stay local", async () => {
    const { destination } = sampleMatch(kitMentors());
    // 1. The intro request (signed draft -> /api/request).
    const a = await post(`${srv.url}/api/auth/test`, { key: KEY, stage: "profile" });
    const d = await post(`${srv.url}/api/draft`, { destination, mentorId: a.body.mentorId }, a.body.token);
    expect(d.status).toBe(200);
    const { subject, intro, why, ask, seeker, cited, sig } = d.body;
    const req = await post(`${srv.url}/api/request`, { mentorId: a.body.mentorId, subject, intro, why, ask, seeker, cited, sig }, a.body.token);
    expect(req.body.ok).toBe(true);
    // 2. The mentor's yes (simulated) and the booking.
    const b = await post(`${srv.url}/api/auth/test`, { key: KEY, stage: "accepted" });
    const m = await post(`${srv.url}/api/meetings`, {}, b.body.token);
    const offered = m.body.meetings[0];
    const s = await post(`${srv.url}/api/schedule`, { requestId: offered.requestId, when: offered.slots[0] }, b.body.token);
    expect(s.body.ok).toBe(true);
    // 3. The React call screens: brief and feedback after the call.
    const c = await post(`${srv.url}/api/auth/test`, { key: KEY, stage: "scheduled" });
    expect((await post(`${srv.url}/api/meetings/prep`, { requestId: c.body.requestId }, c.body.token)).body.by).toBe("template");
    const fb = { requestId: c.body.requestId, rating: 5, learned: "Mucho", secondTalk: "yes" };
    expect((await post(`${srv.url}/api/meetings/feedback`, fb, c.body.token)).body.ok).toBe(true);
    expect((await post(`${srv.url}/api/meetings/feedback`, fb, c.body.token)).status).toBe(400); // already_given
    expect((await post(`${srv.url}/api/meetings`, {}, c.body.token)).body.meetings[0].call.feedbackGiven).toBe(true);
    expect(mails).toBe(0);
  }, 60000);
});
