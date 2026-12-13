import fs from "node:fs";
import { voicePrompt } from "./claude";
import { asidesText, missingFields, type SeekerFile } from "./interview";
import { TTS_MODEL } from "./tts";

// Natural voice conversation via ElevenLabs Agents. ElevenLabs runs listening, turn-taking,
// interruptions and the voice; the brain is Claude with our interviewer prompt
// (voicePrompt). The browser talks to ElevenLabs directly with a signed URL from our server, so
// the API key never reaches the page. The profile is extracted by our server, apart from the
// conversation (extractProfile in claude.ts).
//
// Keys in .env.local: ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID (written by `npm run voice:setup`),
// optional ELEVENLABS_VOICE_ID (an English voice from the ElevenLabs voice library) and
// ELEVENLABS_LLM (defaults to claude-opus-5-5; claude-sonnet-5-5 answers faster).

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

export function agentConfig() {
  const tts: Record<string, string> = { model_id: TTS_MODEL /* English agents must use turbo or flash v2 */ };
  if (process.env.ELEVENLABS_VOICE_ID) tts.voice_id = process.env.ELEVENLABS_VOICE_ID;
  return {
    name: "Routes: interview",
    conversation_config: {
      agent: {
        language: "en",
        first_message: "{{primer_mensaje}}",
        prompt: {
          prompt: voicePrompt(),
          llm: process.env.ELEVENLABS_LLM ?? "claude-opus-5-5",
          reasoning_effort: "low",
        },
        dynamic_variables: {
          dynamic_variable_placeholders: {
            primer_mensaje: FIRST_TIME,
            contexto_previo: "This is their first conversation.",
          },
        },
      },
      tts,
    },
  };
}

const FIRST_TIME =
  "Hi, I'm an agent that helps you find people who already made the change you are looking for. To start, tell me a bit about yourself: who you are, what you do and how you got here.";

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
