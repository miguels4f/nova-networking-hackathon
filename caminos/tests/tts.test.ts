import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MAX_TEXT, resetTts, speak, TtsLimit, ttsReady } from "../src/tts";

const KEY = "xi-test-secret-key";
let real: ReturnType<typeof vi.fn>;
const mp3 = () => new Response(new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });

beforeEach(() => {
  resetTts();
  process.env.ELEVENLABS_API_KEY = KEY;
  delete process.env.ELEVENLABS_VOICE_ID;
  delete process.env.ELEVENLABS_TTS;
  delete process.env.TTS_MAX_CHARS;
  real = vi.fn(async () => mp3());
  vi.stubGlobal("fetch", real);
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID", "ELEVENLABS_TTS", "TTS_MAX_CHARS"]) delete process.env[k];
});

test("asks ElevenLabs for the agent's voice and model, with the key in the header", async () => {
  const audio = await speak("  Hello   there.\n");
  expect(audio.length).toBe(6);
  const [url, init] = real.mock.calls[0] as [string, RequestInit];
  expect(url).toContain("/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL/stream"); // "Sarah"
  expect((init.headers as Record<string, string>)["xi-api-key"]).toBe(KEY);
  expect(JSON.parse(init.body as string)).toMatchObject({ text: "Hello there.", model_id: "eleven_flash_v2" });
});

test("ELEVENLABS_VOICE_ID overrides the default voice", async () => {
  process.env.ELEVENLABS_VOICE_ID = "custom123";
  await speak("Hi");
  expect(real.mock.calls[0][0]).toContain("/text-to-speech/custom123/stream");
});

test("the same sentence is served from the cache: one ElevenLabs call", async () => {
  const a = await speak("Same words.");
  const b = await speak("Same  words.");
  expect(b).toEqual(a);
  expect(real).toHaveBeenCalledTimes(1);
});

test("past TTS_MAX_CHARS it rejects without calling ElevenLabs; cached sentences stay free", async () => {
  process.env.TTS_MAX_CHARS = "10";
  await speak("12345678");
  await expect(speak("another one")).rejects.toBeInstanceOf(TtsLimit);
  expect(real).toHaveBeenCalledTimes(1);
  await speak("12345678");
  expect(real).toHaveBeenCalledTimes(1);
});

test("at most 4 requests at once", async () => {
  real.mockImplementation(() => new Promise(() => {}));
  for (let i = 0; i < 4; i++) void speak("text " + i).catch(() => {});
  await expect(speak("one more")).rejects.toBeInstanceOf(TtsLimit);
  expect(real).toHaveBeenCalledTimes(4);
});

test("empty text and text over the limit are rejected without calling ElevenLabs", async () => {
  await expect(speak("   ")).rejects.toThrow(/empty/);
  await expect(speak("a".repeat(MAX_TEXT + 1))).rejects.toThrow(/longer/);
  expect(real).not.toHaveBeenCalled();
});

test("an ElevenLabs error carries its status and never the key", async () => {
  real.mockResolvedValue(new Response(JSON.stringify({ detail: { status: "missing_permissions" } }), { status: 401 }));
  const err = (await speak("Hello").catch((e) => e)) as Error;
  expect(err).toBeInstanceOf(Error);
  expect(err.message).toMatch(/^ElevenLabs 401: /);
  expect(err.message).not.toContain(KEY);
  // A failure is not cached: the next call asks again.
  real.mockResolvedValue(mp3());
  await speak("Hello");
  expect(real).toHaveBeenCalledTimes(2);
});

test("ttsReady needs the key and respects the ELEVENLABS_TTS=off kill switch", () => {
  expect(ttsReady()).toBe(true);
  process.env.ELEVENLABS_TTS = "off";
  expect(ttsReady()).toBe(false);
  delete process.env.ELEVENLABS_TTS;
  delete process.env.ELEVENLABS_API_KEY;
  expect(ttsReady()).toBe(false);
});
