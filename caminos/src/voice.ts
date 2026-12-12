import fs from "node:fs";
import { voicePrompt } from "./claude";
import { asidesText, type SeekerFile } from "./interview";

// Natural voice conversation via ElevenLabs Agents. ElevenLabs runs listening, turn-taking,
// interruptions and the Spanish voice; the brain is Claude with our interviewer prompt
// (voicePrompt). The browser talks to ElevenLabs directly with a signed URL from our server, so
// the API key never reaches the page. The profile is extracted by our server, apart from the
// conversation (extractProfile in claude.ts).
//
// Keys in .env.local: ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID (written by `npm run voice:setup`),
// optional ELEVENLABS_VOICE_ID (a Spanish voice from the ElevenLabs voice library) and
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
  const tts: Record<string, string> = { model_id: "eleven_flash_v2_5" };
  if (process.env.ELEVENLABS_VOICE_ID) tts.voice_id = process.env.ELEVENLABS_VOICE_ID;
  return {
    name: "Routes: entrevista",
    conversation_config: {
      agent: {
        language: "es",
        first_message: "{{primer_mensaje}}",
        prompt: {
          prompt: voicePrompt(),
          llm: process.env.ELEVENLABS_LLM ?? "claude-opus-5-5",
          reasoning_effort: "low",
        },
        dynamic_variables: {
          dynamic_variable_placeholders: {
            primer_mensaje: FIRST_TIME,
            contexto_previo: "Es su primera conversación.",
          },
        },
      },
      tts,
    },
  };
}

const FIRST_TIME =
  "Hola, soy un agente que te ayuda a encontrar a gente que ya hizo el cambio que buscas. Para empezar, háblame un poco de ti: quién eres, a qué te dedicas y cómo has llegado hasta aquí.";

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
  hoy: p.currentRole, noLeGusta: p.dislikes, leGusta: p.likes, quiereCambiar: p.motivation, leFrena: p.worries,
  destinoEnMente: p.destinationHint, ideas: p.insights,
  motivaciones: (p.workStyle?.drivers ?? []).map((d) => `${d.key} ${d.score > 0 ? "+" : ""}${d.score}`),
  disciplinas: (p.workStyle?.disciplines ?? []).map((d) => `${d.key} ${d.score > 0 ? "+" : ""}${d.score}`),
});

/** Per-conversation values: the opening line and what earlier sessions told us. */
export function dynamicVariables(f: SeekerFile) {
  const past = f.sessions.filter((s) => s.turns.length > 1);
  const asides = asidesText(f, 6);
  const panel = asides ? ` Dudas que te ha preguntado en el panel lateral (también eras tú):\n${asides}` : "";
  if (!past.length) return { primer_mensaje: FIRST_TIME, contexto_previo: `Es su primera conversación.${panel}` };
  const p = f.profile;
  const known = [p.currentRole && `trabaja como ${p.currentRole}`, p.dislikes && `no le gusta ${p.dislikes}`, p.motivation && `quiere ${p.motivation}`]
    .filter(Boolean)
    .join("; ");
  return {
    primer_mensaje: `Hola de nuevo. La última vez me contaste que ${known || "estabas pensando en cambiar"}. ¿Qué ha cambiado o qué has pensado desde entonces?`,
    contexto_previo: `La persona vuelve (sesiones anteriores: ${past.length}, la última el ${past.at(-1)!.startedAt.slice(0, 10)}). Lo que sabemos: ${JSON.stringify(spoken(p))}. No vuelvas a preguntar lo que ya sabes; profundiza o actualiza.${panel}`,
  };
}

export async function signedUrl(): Promise<string> {
  const r = await call(`conversation/get-signed-url?agent_id=${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID ?? "")}`);
  return r.signed_url;
}

/** `npm run voice:setup`: create or update the agent and save its id in .env.local. */
export async function setupCli(envFile: string) {
  if (!process.env.ELEVENLABS_API_KEY) throw new Error("Falta ELEVENLABS_API_KEY en .env.local");
  const had = process.env.ELEVENLABS_AGENT_ID;
  const id = await setupAgent();
  if (!had) fs.appendFileSync(envFile, `\nELEVENLABS_AGENT_ID=${id}\n`);
  console.log(had ? `Agente ${id} actualizado.` : `Agente ${id} creado y guardado en ${envFile}.`);
}
