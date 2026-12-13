// The push routes and the installable app's files on the real server (tsx src/server.ts on a free port, no database, no Claude
// key): who may ask for the key and subscribe, what is refused, and that the manifest and the service worker are served with the
// right types. The sending itself is tested with web-push mocked (push.test.ts, pushEvents.test.ts).
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const KEY = "test-key-0123456789abcdef";
const SECRET = "push-server-test-secret-0123456789";
process.env.SESSION_SECRET = SECRET; // auth.ts reads it when it is first imported, below
const here = path.dirname(fileURLToPath(import.meta.url));
const tsx = path.resolve(here, "../node_modules/tsx/dist/cli.mjs");
const community = path.resolve(here, "../../community");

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
      DATABASE_URL: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", GOOGLE_CLIENT_ID: "", ELEVENLABS_API_KEY: "", ZEPTOMAIL_TOKEN: "", ZEPTOMAIL_FROM: "",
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
const call = async (url: string, method: "GET" | "POST", token?: string, body?: unknown) => {
  const r = await fetch(url, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, headers: r.headers, text: await r.text() };
};
const json = (r: { text: string }) => JSON.parse(r.text);
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: Buffer.alloc(65, 3).toString("base64url"), auth: Buffer.alloc(16, 4).toString("base64url") } };

describe("push routes and the installable app, on the server", () => {
  let srv: { url: string; stop: () => void };
  let real: string;
  let demo: string;
  beforeAll(async () => {
    const { issueSession } = await import("../src/auth");
    real = issueSession("g-123456789");
    demo = issueSession("demo-abcdef");
    // keys are set, but without DATABASE_URL push is off all the same
    srv = await startServer({ TEST_MODE_KEY: KEY, SESSION_SECRET: SECRET, VAPID_PUBLIC_KEY: "PUB", VAPID_PRIVATE_KEY: "PRIV" });
  }, 90000);
  afterAll(() => srv?.stop());

  it("GET /api/push/key needs a session; without a database, or for a demo account, the key is null", async () => {
    expect((await call(`${srv.url}/api/push/key`, "GET")).status).toBe(401);
    expect((await call(`${srv.url}/api/push/key`, "GET", "bad.token.here")).status).toBe(401);
    expect(json(await call(`${srv.url}/api/push/key`, "GET", real))).toEqual({ key: null });
    expect(json(await call(`${srv.url}/api/push/key`, "GET", demo))).toEqual({ key: null });
  });

  it("POST /api/push/subscribe: needs a session, refuses a bad shape (400), and says why when it stores nothing", async () => {
    expect((await call(`${srv.url}/api/push/subscribe`, "POST", undefined, { subscription: SUB })).status).toBe(401);
    for (const bad of [{}, { subscription: null }, { subscription: { endpoint: "http://fcm.googleapis.com/x", keys: SUB.keys } }, { subscription: { endpoint: "https://evil.example.com/x", keys: SUB.keys } }, { subscription: { endpoint: SUB.endpoint, keys: { p256dh: "x", auth: "y" } } }]) {
      expect((await call(`${srv.url}/api/push/subscribe`, "POST", real, bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    expect(json(await call(`${srv.url}/api/push/subscribe`, "POST", demo, { subscription: SUB }))).toEqual({ ok: false, reason: "demo" });
    expect(json(await call(`${srv.url}/api/push/subscribe`, "POST", real, { subscription: SUB }))).toEqual({ ok: false, reason: "off" });
  });

  it("POST /api/push/unsubscribe: needs a session and an endpoint, and is harmless without a database", async () => {
    expect((await call(`${srv.url}/api/push/unsubscribe`, "POST", undefined, { endpoint: SUB.endpoint })).status).toBe(401);
    expect((await call(`${srv.url}/api/push/unsubscribe`, "POST", real, {})).status).toBe(400);
    expect((await call(`${srv.url}/api/push/unsubscribe`, "POST", real, { endpoint: "http://x" })).status).toBe(400);
    expect(json(await call(`${srv.url}/api/push/unsubscribe`, "POST", real, { endpoint: SUB.endpoint }))).toEqual({ ok: true });
  });

  it("serves the manifest as application/manifest+json with the app's start url, scope and two real PNG icons", async () => {
    const r = await call(`${srv.url}/comunidad/manifest.webmanifest`, "GET");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/manifest+json; charset=utf-8");
    const m = json(r);
    expect(m).toMatchObject({ name: "Routes", start_url: "/comunidad/", scope: "/comunidad/", display: "standalone" });
    expect(m.icons.map((i: { sizes: string }) => i.sizes).sort()).toEqual(["192x192", "512x512"]);
    for (const i of m.icons) {
      const png = await fetch(new URL(i.src, `${srv.url}/comunidad/`));
      expect(png.status).toBe(200);
      expect(png.headers.get("content-type")).toBe("image/png");
      const bytes = Buffer.from(await png.arrayBuffer());
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
      expect(bytes.readUInt32BE(16)).toBe(Number(i.sizes.split("x")[0])); // the width in the PNG header
    }
  });

  it("serves the service worker fresh, as JavaScript, allowed for the app's scope; push.js too", async () => {
    const sw = await call(`${srv.url}/comunidad/sw.js`, "GET");
    expect(sw.status).toBe(200);
    expect(sw.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(sw.headers.get("service-worker-allowed")).toBe("/comunidad/");
    expect(sw.headers.get("cache-control")).toBe("no-cache");
    expect(sw.text).toContain("showNotification");
    const js = await call(`${srv.url}/comunidad/push.js`, "GET");
    expect(js.status).toBe(200);
    expect(js.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  });

  it("the app page links the manifest and loads push.js, once each", () => {
    const html = fs.readFileSync(path.join(community, "index.html"), "utf8");
    expect(html.match(/<link rel="manifest" href="manifest.webmanifest">/g)).toHaveLength(1);
    expect(html.match(/<script src="push.js"><\/script>/g)).toHaveLength(1);
  });
});
