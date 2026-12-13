import crypto from "node:crypto";

// Spoken replies after the interview: the Routes chat reads the agent's answers with the same ElevenLabs voice the
// interview agent uses, so the voice does not flip to the browser's robotic one mid-conversation. The page asks
// POST /api/tts { text } and plays the mp3 it gets back; if anything here fails it falls back to the browser voice.
// This is the one home of the TTS settings. Demo sign-in is public, so every call is capped: a character budget per
// process, a small cache (same sentence = free), and at most 4 requests in flight.
//
// Env: ELEVENLABS_API_KEY (the interview voice uses it too), ELEVENLABS_VOICE_ID (optional), ELEVENLABS_TTS=off (kill
// switch: spoken replies fall back to the browser voice), TTS_MAX_CHARS (characters sent to ElevenLabs per process, default 50000).

/**
 * Routes' voice when ELEVENLABS_VOICE_ID is unset: "Sarah", one of ElevenLabs' premade voices (a young woman, native
 * American English, calm and reassuring; Javier picked her over "Laura" and "Jessica" by ear), so every account has it. The call and the lines read aloud use the same one (voice.ts agentConfig).
 * Until 13 Dec 2026 it was the platform's default for a new agent, a man's voice ("Eric", cjVigY5qzO86Huf0OWal).
 */
export const DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL";
/** Same model as the interview agent (English agents must use turbo or flash v2). voice.ts agentConfig uses it too. */
export const TTS_MODEL = "eleven_flash_v2";
const VOICE_SETTINGS = { stability: 0.5, similarity_boost: 0.8, speed: 1 }; // the agent's own settings
export const MAX_TEXT = 800;
const MAX_IN_FLIGHT = 4;
const CACHE_MAX = 200;

export const ttsReady = () => !!process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_TTS !== "off";

/** A cap was hit (character budget or too many requests at once): server.ts answers it with a 429. */
export class TtsLimit extends Error {}

const cache = new Map<string, Buffer>(); // insertion order = least recently used first
let spent = 0;
let inFlight = 0;

/** For tests: forget the cache and the counters. */
export function resetTts() {
  cache.clear();
  spent = 0;
  inFlight = 0;
}

/** The text as it will be spoken: whitespace collapsed. Empty or longer than MAX_TEXT is rejected by speak(). */
export const cleanText = (text: string) => text.replace(/\s+/g, " ").trim();

export async function speak(text: string): Promise<Buffer> {
  const t = cleanText(text);
  if (!t) throw new Error("text is empty");
  if (t.length > MAX_TEXT) throw new Error(`text is longer than ${MAX_TEXT} characters`);
  const voice = process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE;
  const key = crypto.createHash("sha256").update(`${voice}\n${TTS_MODEL}\n${t}`).digest("hex");
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const max = Number(process.env.TTS_MAX_CHARS) || 50000;
  if (spent + t.length > max) throw new TtsLimit("character budget used up");
  // Reserve the slot and the characters before any await (one server process on Railway).
  if (inFlight >= MAX_IN_FLIGHT) throw new TtsLimit("too many requests at once");
  inFlight++;
  spent += t.length;
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "", "content-type": "application/json" },
      body: JSON.stringify({ text: t, model_id: TTS_MODEL, voice_settings: VOICE_SETTINGS }),
      signal: AbortSignal.timeout(15000), // a stalled call must not hold one of the 4 slots for minutes
    });
    if (!res.ok) {
      // Only the status and ElevenLabs' error code: a 422 body can echo the text, which must not reach the logs.
      let code = "";
      try {
        const s = JSON.parse(await res.text())?.detail?.status;
        if (typeof s === "string") code = s.slice(0, 60);
      } catch {}
      throw new Error(`ElevenLabs ${res.status}: ${code || "error"}`);
    }
    const audio = Buffer.from(await res.arrayBuffer());
    if (!audio.length) throw new Error("ElevenLabs sent no audio");
    cache.set(key, audio);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    return audio;
  } finally {
    inFlight--;
  }
}
