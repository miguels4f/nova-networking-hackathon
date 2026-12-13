import fs from "node:fs";
import { voicePrompt } from "./claude";
import { asidesText, missingFields, type SeekerFile } from "./interview";
import { DEFAULT_VOICE, TTS_MODEL } from "./tts";

// Natural voice conversation via ElevenLabs Agents. ElevenLabs runs listening, turn-taking,
// interruptions and the voice; the brain is Claude with our interviewer prompt
// (voicePrompt). The browser talks to ElevenLabs directly with a signed URL from our server, so
// the API key never reaches the page. The profile is extracted by our server, apart from the
// conversation (extractProfile in claude.ts).
//
// Keys in .env.local: ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID (written by `npm run voice:setup`),
// optional ELEVENLABS_VOICE_ID (another English voice from the ElevenLabs voice library; the default is "Laura") and
// ELEVENLABS_LLM (defaults to claude-sonnet-5-5 without reasoning: see "How fast the agent answers" below).
//
// Live words: the call only returns a line once the person has finished it, so the page also streams the
// call's microphone audio to ElevenLabs' realtime transcription and shows the words while they talk
// (liveToken below; display only, what the agent hears and what we save still come from the call).
// ELEVENLABS_LIVE_TEXT=off turns it off (kill switch: the call works the same, without the live words).
// People stumble when they talk, so the words are cleaned as they show (LIVE_EDIT below); ELEVENLABS_LIVE_EDIT=off
// keeps the live words and drops that cleaning.

const API = "https://api.elevenlabs.io/v1/convai";

export const voiceReady = () => !!(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_AGENT_ID);

async function call(pathAndQuery: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}/${pathAndQuery}`, {
    ...init,
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "", "content-type": "application/json", ...init.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

// How fast the agent answers. A pause of three or four seconds after every sentence is what makes a voice agent
// feel like a form. Measured on 13 Dec 2026 with a 15 s recording of hesitant speech (real calls, time from the
// person's last word to the first sound of the answer): claude-opus-5-5 at its lowest effort ("low") with the
// platform's default turn taking, 3.8 s; eager turn taking and a speculative answer (the model starts during the
// silence, before the turn is certain), about 2.8 s; the same with claude-sonnet-5-5 and no reasoning, 1.5 to
// 2.0 s. In fourteen eager calls with that recording the agent never cut in while the person hesitated. If it
// starts cutting real people off, turn_eagerness "normal" costs about 0.4 s.
const LLM = "claude-sonnet-5-5";
/** No reasoning before speaking where the model allows it (ElevenLabs refuses "none" for Opus). */
const reasoning = (llm: string) => (/sonnet|haiku/.test(llm) ? "none" : "low");

export function agentConfig() {
  const llm = process.env.ELEVENLABS_LLM ?? LLM;
  // The same voice as the lines read aloud outside the call (tts.ts), whatever the platform's default is.
  const tts = { model_id: TTS_MODEL /* English agents must use turbo or flash v2 */, voice_id: process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE };
  return {
    name: "Routes: interview",
    conversation_config: {
      agent: {
        language: "en",
        first_message: "{{primer_mensaje}}",
        prompt: {
          prompt: voicePrompt(),
          llm,
          reasoning_effort: reasoning(llm),
        },
        dynamic_variables: {
          dynamic_variable_placeholders: {
            primer_mensaje: FIRST_TIME,
            contexto_previo: "This is their first conversation.",
          },
        },
      },
      turn: { turn_eagerness: "eager", speculative_turn: true },
      tts,
    },
  };
}

const FIRST_TIME =
  "Hi, I'm Routes. I'm here to listen and help you think through what comes next. To start, tell me a bit about yourself: who you are, what you do and how you got here.";

/** Creates the agent, or updates it when ELEVENLABS_AGENT_ID is set. Returns its id. */
export async function setupAgent(): Promise<string> {
  const id = process.env.ELEVENLABS_AGENT_ID;
  if (id) {
    await call(`agents/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(agentConfig()) });
    return id;
  }
  const r = await call("agents/create", { method: "POST", body: JSON.stringify(agentConfig()) });
  return r.agent_id;
}

// Only what the agent needs to pick up the thread (sent to ElevenLabs as part of the prompt).
const spoken = (p: SeekerFile["profile"]) => ({
  today: p.currentRole, dislikes: p.dislikes, likes: p.likes, wantsToChange: p.motivation, holdsThemBack: p.worries,
  destinationInMind: p.destinationHint, ideas: p.insights,
  motivations: (p.workStyle?.drivers ?? []).map((d) => `${d.key} ${d.score > 0 ? "+" : ""}${d.score}`),
  disciplines: (p.workStyle?.disciplines ?? []).map((d) => `${d.key} ${d.score > 0 ? "+" : ""}${d.score}`),
});

/** Per-conversation values: the opening line and what earlier sessions told us. */
export function dynamicVariables(f: SeekerFile) {
  const past = f.sessions.filter((s) => s.turns.length > 1);
  const asides = asidesText(f, 6);
  const missing = missingFields(f.profile);
  // The app opens nothing else until these are known (REQUIRED in interview.ts): the spoken agent asks for them too.
  const panel = (asides ? ` Questions they asked you in the chat:\n${asides}` : "") + (missing.length ? ` Still to find out before you say goodbye: ${missing.join(", ")}.` : "");
  if (!past.length) return { primer_mensaje: FIRST_TIME, contexto_previo: `This is their first conversation.${panel}` };
  const p = f.profile;
  const known = [p.currentRole && `you work as ${p.currentRole}`, p.dislikes && `you do not like ${p.dislikes}`, p.motivation && `you want ${p.motivation}`]
    .filter(Boolean)
    .join("; ");
  return {
    primer_mensaje: `Hi again. Last time you told me that ${known || "you were thinking about changing"}. What has changed, or what have you been thinking, since then?`,
    contexto_previo: `The person is coming back (earlier sessions: ${past.length}, the last one on ${past.at(-1)!.startedAt.slice(0, 10)}). What we know: ${JSON.stringify(spoken(p))}. Do not ask again what you already know; go deeper or update.${panel}`,
  };
}

/**
 * The realtime transcription model the page opens. On the same recording (13 Dec 2026, English and Spanish)
 * scribe_v3_live sent the words every 0.2 to 0.4 s; scribe_v2_realtime about one update a second.
 */
export const LIVE_MODEL = "scribe_v3_live";

/**
 * The instruction ElevenLabs applies to each finished piece of the live words (its "transcript editing":
 * experimental, 30% on top of the transcription price and billed for at least 10 s of audio per piece). The stumbles
 * go, the person's words stay. With it the page also asks for a non-verbatim transcription, which drops repeated
 * words while they talk.
 */
export const LIVE_EDIT =
  "Remove only filler sounds and filler words (um, uh, er, eh, mmm, you know, I mean, like or so used as filler, and their equivalents in the speaker's language), stutters, cut-off words, false starts and immediately repeated words. Change nothing else: keep every other word exactly as spoken, in the same language.";

/** The instruction to send, "" with ELEVENLABS_LIVE_EDIT=off. */
export const liveEdit = () => (process.env.ELEVENLABS_LIVE_EDIT === "off" ? "" : LIVE_EDIT);

/** A realtime transcription session opened with a token ends after this long; the page then goes on without live words. */
export const LIVE_MAX_SECONDS = 30 * 60;

export const liveTextReady = () => !!process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_LIVE_TEXT !== "off";

/**
 * One-use token for the page to open ElevenLabs' realtime transcription (the API key stays here; the token
 * expires in 15 minutes). null when it is off or ElevenLabs fails: the voice call must start anyway.
 */
export async function liveToken(): Promise<string | null> {
  if (!liveTextReady()) return null;
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/single-use-token/realtime_scribe?max_session_duration_seconds=${LIVE_MAX_SECONDS}`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "" },
      signal: AbortSignal.timeout(2000), // never hold the start of the call for this
    });
    if (!res.ok) throw new Error(`ElevenLabs ${res.status}`);
    const token = (await res.json())?.token;
    return typeof token === "string" && token ? token : null;
  } catch (e) {
    console.error("live text token:", e instanceof Error ? e.message : "error");
    return null;
  }
}

export async function signedUrl(): Promise<string> {
  const r = await call(`conversation/get-signed-url?agent_id=${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID ?? "")}`);
  return r.signed_url;
}

/** `npm run voice:setup`: create or update the agent and save its id in .env.local. */
export async function setupCli(envFile: string) {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY is missing in .env.local");
  const had = process.env.ELEVENLABS_AGENT_ID;
  const id = await setupAgent();
  if (!had) fs.appendFileSync(envFile, `\nELEVENLABS_AGENT_ID=${id}\n`);
  console.log(had ? `Agent ${id} updated.` : `Agent ${id} created and saved in ${envFile}.`);
}
