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
  delete process.env.DEMO_RECORD;
});

test("a real account calls the API as usual", async () => {
  const res = await inDemo(false, () => replayFetch(url, init("hi")));
  expect(await res.json()).toEqual({ answer: 1 });
  expect(real).toHaveBeenCalledTimes(1);
});

test("a demo account without a recorded answer never calls the API and gets a non-retried error", async () => {
  const res = await inDemo(true, () => replayFetch(url, init("hi")));
  expect(res.status).toBe(400);
  expect(real).not.toHaveBeenCalled();
});

test("with DEMO_RECORD=1 the answer is recorded once, then replayed without the API", async () => {
  process.env.DEMO_RECORD = "1";
  expect(await (await inDemo(true, () => replayFetch(url, init("hi")))).json()).toEqual({ answer: 1 });
  delete process.env.DEMO_RECORD;
  const again = await inDemo(true, () => replayFetch(url, init("hi")));
  expect(await again.json()).toEqual({ answer: 1 });
  expect(real).toHaveBeenCalledTimes(1);
  // A different request is a miss.
  expect((await inDemo(true, () => replayFetch(url, init("other")))).status).toBe(400);
  expect(real).toHaveBeenCalledTimes(1);
});
