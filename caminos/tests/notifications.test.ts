// The in-app notifications and the no-show answer on the real server (tsx src/server.ts on a free port, no database, no Claude
// key): what the 15 s poll (POST /api/seeker) carries, the read marks, and POST /api/no-show. Test-mode seekers (their file only,
// never the pool) stand in for the seeker; the pool's own side of no-show is tested in pool/tests/reminders.test.ts.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { kitMentors } from "../src/index";
import { sampleMatch } from "../src/testmode";

const KEY = "test-key-0123456789abcdef";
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

describe("notifications and no-show on the server", () => {
  let srv: { url: string; stop: () => void };
  beforeAll(async () => {
    srv = await startServer({ TEST_MODE_KEY: KEY });
  }, 90000);
  afterAll(() => srv?.stop());

  const seeker = async (stage: string) => {
    const t = await post(`${srv.url}/api/auth/test`, { key: KEY, stage });
    expect(t.status).toBe(200);
    return t.body as { token: string; requestId: string; mentorId: string };
  };
  const poll = async (token: string) => (await post(`${srv.url}/api/seeker`, {}, token)).body;

  it("a waiting request is never a notification, and neither is a count: the poll and the request answer carry an empty list", async () => {
    const a = await seeker("profile");
    const { destination } = sampleMatch(kitMentors());
    const d = await post(`${srv.url}/api/draft`, { destination, mentorId: a.mentorId }, a.token);
    const { subject, intro, why, ask, seeker: card, cited, sig } = d.body;
    const sent = await post(`${srv.url}/api/request`, { mentorId: a.mentorId, subject, intro, why, ask, seeker: card, cited, sig }, a.token);
    expect(sent.body.ok).toBe(true);
    expect(sent.body.notifications).toEqual([]);
    expect(sent.body.requests).toEqual([]); // the waiting request itself is not listed either
    const v = await poll(a.token);
    expect(v.notifications).toEqual([]);
    expect(JSON.stringify(v.notifications)).not.toMatch(/waiting|declin|expired/i);
  }, 60000);

  it("an accepted request comes in the poll, unread, with the mentor's first name; reading it persists in the seeker's file", async () => {
    const a = await seeker("accepted");
    const v = await poll(a.token);
    expect(v.notifications).toHaveLength(1);
    const [n] = v.notifications;
    expect(n).toMatchObject({ id: `${a.requestId}:accepted`, kind: "accepted", read: false, requestId: a.requestId });
    expect(n.text).toBe(`${n.mentorFirstName} accepted to talk with you. Pick a time.`);
    expect(typeof n.at).toBe("string");
    // marks as read with ids; an id that is not a notification is ignored; the next poll says read
    const r = await post(`${srv.url}/api/notifications/read`, { ids: [n.id, "r_other:accepted"] }, a.token);
    expect(r.body).toMatchObject({ ok: true });
    expect(r.body.notifications).toEqual([{ ...n, read: true }]);
    expect((await poll(a.token)).notifications).toEqual([{ ...n, read: true }]);
  }, 60000);

  it("{ all: true } marks everything, and a bad body is a 400", async () => {
    const a = await seeker("accepted");
    expect((await post(`${srv.url}/api/notifications/read`, { all: true }, a.token)).body.notifications.every((n: any) => n.read)).toBe(true);
    expect((await poll(a.token)).notifications.every((n: any) => n.read)).toBe(true);
    // nothing left to add: the answer is still the stored list (a fresh read), all read
    const again = await post(`${srv.url}/api/notifications/read`, { all: true }, a.token);
    expect(again.body.notifications).toHaveLength(1);
    expect(again.body.notifications.every((n: any) => n.read)).toBe(true);
    for (const bad of [{}, { ids: "x" }, { ids: [1] }, { ids: Array(101).fill("a") }, { all: "yes" }]) {
      expect((await post(`${srv.url}/api/notifications/read`, bad, a.token)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await post(`${srv.url}/api/notifications/read`, { all: true })).status).toBe(401); // needs a session
  }, 60000);

  it("a demo call (test seekers use demo_ ids) never gets the question, but the answer endpoint still works on their file; a second answer changes nothing", async () => {
    const a = await seeker("met"); // booked two hours ago
    expect(a.requestId.startsWith("demo_")).toBe(true);
    const v = await poll(a.token);
    expect(v.notifications.some((n: any) => n.kind === "joined_question")).toBe(false); // the question itself is covered in journey.test.ts
    const no = await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token);
    expect(no.body).toMatchObject({ ok: true, recorded: true }); // the answer says what happened
    expect(no.body.withdrawn).toBeUndefined();
    expect(no.body.notifications.some((n: any) => n.kind === "joined_question")).toBe(false); // the answer comes back with the new journey
    expect((await poll(a.token)).notifications.some((n: any) => n.kind === "joined_question")).toBe(false);
    expect((await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: true }, a.token)).body.ok).toBe(true); // the first answer stands
  }, 60000);

  it("a 'no' keeps its value on the file (the journey says joinAnswer 'no', and offers 'Actually, they joined' for a day); a yes then takes it back", async () => {
    const a = await seeker("met");
    const mentorOf = (v: any) => v.requests.find((r: any) => r.requestId === a.requestId);
    expect(mentorOf(await poll(a.token)).joinAnswer).toBeNull();
    const no = await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token);
    expect(no.body.ok).toBe(true);
    expect(mentorOf(no.body).joinAnswer).toBe("no");
    const noted = no.body.notifications.find((n: any) => n.kind === "no_show_noted");
    expect(noted).toMatchObject({ id: `${a.requestId}:no_show_noted`, read: true, requestId: a.requestId });
    expect(no.body.notifications.some((n: any) => n.kind === "joined_question")).toBe(false);
    expect((await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token)).body).toMatchObject({ ok: true, recorded: false }); // a second no changes nothing
    const yes = await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: true }, a.token);
    expect(yes.body).toMatchObject({ ok: true, recorded: false, withdrawn: true }); // only now is it "taken back"
    expect(yes.body.ok).toBe(true);
    expect(mentorOf(yes.body).joinAnswer).toBe("yes");
    expect(yes.body.notifications).toEqual([]); // the question is gone and so is the 'Actually, they joined' action
    expect((await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token)).body.ok).toBe(true); // a yes cannot become a no
    expect(mentorOf(await poll(a.token)).joinAnswer).toBe("yes");
  }, 60000);

  it("a plain yes is not 'withdrawn'; a no for a call the seeker gave feedback on is not recorded (reason 'call_happened')", async () => {
    const y = await seeker("met");
    const yes = await post(`${srv.url}/api/no-show`, { requestId: y.requestId, joined: true }, y.token);
    expect(yes.body).toMatchObject({ ok: true, recorded: false });
    expect(yes.body.withdrawn).toBeUndefined();
    const a = await seeker("met");
    await post(`${srv.url}/api/meeting/met`, { mentorId: a.mentorId }, a.token);
    const fb = await post(`${srv.url}/api/meeting/feedback`, { mentorId: a.mentorId, history: [{ role: "agent", text: "How did it go?" }, { role: "seeker", text: "It was great." }] }, a.token);
    expect(fb.status).toBe(200);
    const no = await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token);
    expect(no.body).toMatchObject({ ok: true, recorded: false, reason: "call_happened" });
    expect(no.body.requests.find((r: any) => r.requestId === a.requestId).joinAnswer).toBeNull(); // nothing said "no" about it
  }, 60000);

  it("reading notifications twice leaves the same answer (the second read changes nothing)", async () => {
    const a = await seeker("accepted");
    const first = await post(`${srv.url}/api/notifications/read`, { all: true }, a.token);
    const second = await post(`${srv.url}/api/notifications/read`, { all: true }, a.token);
    expect(second.body).toEqual(first.body);
    expect(first.body.notifications.every((n: any) => n.read)).toBe(true);
  }, 60000);

  it("refuses an answer before the call time, for a request that is not the seeker's, and a bad body", async () => {
    const a = await seeker("scheduled"); // booked for tomorrow
    expect((await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, a.token)).body).toEqual({ ok: false, reason: "too_early" });
    // (test seekers all get the same sample mentor, so the request id is the same: a seeker without that request cannot answer for it)
    const none = await seeker("profile");
    expect((await post(`${srv.url}/api/no-show`, { requestId: a.requestId, joined: false }, none.token)).body).toEqual({ ok: false, reason: "not_found" }); // not their request
    const b = await seeker("met");
    expect((await post(`${srv.url}/api/no-show`, { requestId: "r_nope", joined: false }, b.token)).body).toEqual({ ok: false, reason: "not_found" });
    expect((await post(`${srv.url}/api/no-show`, { requestId: b.requestId }, b.token)).status).toBe(400);
    expect((await post(`${srv.url}/api/no-show`, { requestId: b.requestId, joined: "no" }, b.token)).status).toBe(400);
    expect((await post(`${srv.url}/api/no-show`, { joined: false }, b.token)).status).toBe(400);
    expect((await post(`${srv.url}/api/no-show`, { requestId: b.requestId, joined: false })).status).toBe(401);
    expect((await poll(b.token)).requests.find((r: any) => r.requestId === b.requestId).joinAnswer).toBeNull(); // none of the refused answers was recorded
  }, 60000);

  it("a booked call that is still ahead shows 'booked' (and 'coming up' within a day), with the Madrid time", async () => {
    const a = await seeker("scheduled");
    const kinds = (await poll(a.token)).notifications.map((n: any) => n.kind);
    expect(kinds).toContain("scheduled");
    expect(kinds).not.toContain("joined_question");
    const n = (await poll(a.token)).notifications.find((x: any) => x.kind === "scheduled");
    expect(n.text).toMatch(/^Your chat with .+ is booked for [A-Z][a-z]+ \d{1,2} [A-Z][a-z]+, \d{2}:\d{2} \(Madrid time\)\.$/);
  }, 60000);
});
