import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { inDemo, replayFetch } from "../src/replay";

const url = "https://api.anthropic.com/v1/messages";
const init = (text: string) => ({ method: "POST", body: JSON.stringify({ model: "m", messages: [{ role: "user", content: text }] }) });
let real: ReturnType<typeof vi.fn>;

beforeEach(() => {
  delete process.env.DATABASE_URL;
  process.env.DEMO_REPLAY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "replay-"));
  real = vi.fn(async () => new Response('{"answer":1}', { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", real);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.DEMO_REPLAY;
  delete process.env.DEMO_REPLAY_MAX;
});

test("a real account calls the API as usual", async () => {
  const res = await inDemo(false, () => replayFetch(url, init("hi")));
  expect(await res.json()).toEqual({ answer: 1 });
  expect(real).toHaveBeenCalledTimes(1);
});

test("with DEMO_REPLAY=only a demo account without a recorded answer never calls the API and gets a non-retried error", async () => {
  process.env.DEMO_REPLAY = "only";
  const res = await inDemo(true, () => replayFetch(url, init("hi")));
  expect(res.status).toBe(400);
  expect(real).not.toHaveBeenCalled();
});

test("by default the answer is recorded the first time, then replayed without the API", async () => {
  expect(await (await inDemo(true, () => replayFetch(url, init("hi")))).json()).toEqual({ answer: 1 });
  const again = await inDemo(true, () => replayFetch(url, init("hi")));
  expect(await again.json()).toEqual({ answer: 1 });
  expect(real).toHaveBeenCalledTimes(1);
  // With DEMO_REPLAY=only a different request is a miss and costs nothing.
  process.env.DEMO_REPLAY = "only";
  expect((await inDemo(true, () => replayFetch(url, init("other")))).status).toBe(400);
  expect(real).toHaveBeenCalledTimes(1);
});

test("recording stops at DEMO_REPLAY_MAX: past it a demo miss costs nothing", async () => {
  process.env.DEMO_REPLAY_MAX = "1";
  await inDemo(true, () => replayFetch(url, init("first")));
  expect((await inDemo(true, () => replayFetch(url, init("second")))).status).toBe(400);
  expect(real).toHaveBeenCalledTimes(1);
});
