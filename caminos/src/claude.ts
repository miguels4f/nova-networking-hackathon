import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Match, Mentor, Reason, Seeker } from "./types";
import { reasonIsGrounded } from "./match";
import type { Intake, Turn } from "./interview";

// The only module that calls Claude. Model ids live here (AGENTS.md: one Claude module).
// Job: reorder the rules' top 10 for one seeker and write reasons. Every reason must cite a
// profile field and quote its value; the code drops reasons that don't (docs/IDEA.md).

export const MODEL = "claude-opus-5-5";
const EFFORT = "medium" as const;

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = process.env.CAMINOS_CACHE ?? path.resolve(here, "../../data/cache/caminos");

/** Only the fields the ranking needs, addressed the way reasons must cite them. No names. */
function profileForModel(m: Mentor) {
  return {
    id: m.id,
    education: m.education,
    city: m.city,
    canHelpWith: m.canHelpWith ?? "",
    stages: m.stages.map((st, i) => ({
      i,
      title: st.title,
      area: st.area,
      companyKind: st.companyKind,
      from: st.from,
      to: st.to ?? "hoy",
    })),
  };
}

const SCHEMA = {
  type: "object",
  properties: {
    ranking: {
      type: "array",
      items: {
        type: "object",
        properties: {
          mentorId: { type: "string" },
          reasons: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                field: { type: "string" },
                value: { type: "string" },
              },
              required: ["text", "field", "value"],
              additionalProperties: false,
            },
          },
        },
        required: ["mentorId", "reasons"],
        additionalProperties: false,
      },
    },
  },
  required: ["ranking"],
  additionalProperties: false,
} as const;

type Ranking = { ranking: { mentorId: string; reasons: Reason[] }[] };

const SYSTEM = `Ordenas mentores para una persona que quiere cambiar de trabajo. Cada mentor empezó donde está ella y hoy trabaja en el destino que ha elegido.

Ordénalos de mejor a peor para una primera charla. Pesa sobre todo: que empezara en el mismo puesto que ella, que haya pasado por el puesto puente que eligió, que pueda responder a su pregunta concreta (lee sus puestos y en qué dice que puede ayudar) y que el salto sea reciente (1 a 3 años).

Para cada mentor, da de 1 a 3 motivos en español, cortos, dirigidos a ella («Empezó como tú en...»). Cada motivo cita un único campo del perfil:
- field: "education", "city", "canHelpWith" o "stages[i].title|area|companyKind|from|to", con el índice i del perfil;
- value: el texto exacto de ese campo, o un trozo literal de él.
No escribas motivos que no salgan de un campo: se borran. No inventes nada. Incluye a todos los mentores, cada uno una vez.`;

function cacheKey(payload: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify({ MODEL, EFFORT, SYSTEM, payload })).digest("hex").slice(0, 16);
}

async function askClaude(payload: unknown): Promise<Ranking> {
  const file = path.join(CACHE_DIR, `${cacheKey(payload)}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));

  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: EFFORT, format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload) }],
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = JSON.parse(text) as Ranking;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(parsed, null, 2));
  return parsed;
}

/**
 * Reorder the rules' matches with Claude. Reasons that don't cite a real field are dropped; a
 * mentor left with no reason keeps the rules' reasons. Mentors Claude skipped keep their rules order
 * after the ones it ranked. On any API error, the rules' order is returned unchanged.
 */
export async function rerank(
  seeker: Seeker,
  matches: Match[],
  pool: Mentor[],
  opts: { destination: string; bridge?: string },
): Promise<Match[]> {
  const top = matches.slice(0, 10);
  if (top.length < 2) return matches;
  const byId = new Map(pool.map((m) => [m.id, m]));
  const payload = {
    seeker: {
      origin: seeker.origin,
      destination: opts.destination,
      bridge: opts.bridge ?? null,
      question: seeker.question ?? null,
    },
    mentors: top.map((mt) => profileForModel(byId.get(mt.mentorId)!)),
  };

  let ranking: Ranking;
  try {
    ranking = await askClaude(payload);
  } catch (err) {
    console.warn(`[caminos] Claude rerank failed, keeping the rules order: ${(err as Error).message}`);
    return matches;
  }

  const seen = new Set<string>();
  const out: Match[] = [];
  for (const r of ranking.ranking) {
    const mt = top.find((x) => x.mentorId === r.mentorId);
    if (!mt || seen.has(r.mentorId)) continue;
    seen.add(r.mentorId);
    const mentor = byId.get(r.mentorId)!;
    const grounded = (r.reasons ?? []).filter((x) => reasonIsGrounded(mentor, x));
    out.push({ ...mt, reasons: grounded.length ? grounded : mt.reasons, rankedBy: "claude" });
  }
  for (const mt of matches) if (!seen.has(mt.mentorId)) out.push(mt);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Intake interview (part 1 of docs/IDEA.md). One call per turn: Claude writes the next spoken line
// and the profile so far. Short replies: they are read aloud.


const INTERVIEW_EFFORT = "low" as const;

const interviewSystem = (sectors: string[]) => `Eres un agente que entrevista por voz a una persona que no está contenta con su trabajo y busca un cambio. Te presentas como agente. Tu objetivo es, en pocas preguntas, saber:
- a qué se dedica hoy (currentRole) y en qué sector (sector);
- qué estudió (education) y en qué ciudad vive (city);
- qué le gusta o quiere hacer más (likes) y qué sectores no quiere (avoidSectors);
- sus limitaciones: tiempo, sueldo, mudarse (constraints);
- si ya tiene un destino en mente (destinationHint);
- la pregunta que le haría a alguien que ya hizo su cambio, con sus palabras (question).

Reglas:
- Una sola pregunta por turno, de una o dos frases, en español hablado y cercano. Se va a leer en voz alta: nada de listas ni emojis.
- No preguntes lo que ya te ha dicho. Si una respuesta cubre varios campos, rellénalos todos.
- Como mucho 7 preguntas. Cuando tengas origen, algo sobre gustos o destino y su pregunta, termina: done = true y despídete diciendo que le vas a enseñar caminos de gente que salió de donde está.
- sector y avoidSectors solo pueden usar estos valores: ${sectors.join(" | ")}. Si no encaja ninguno, sector = "".
- Deja "" en los campos que no sepas. No inventes nada.
- question: copia su pregunta tal cual la dijo.`;

const intakeSchema = (sectors: string[]) => ({
  type: "object",
  properties: {
    reply: { type: "string" },
    done: { type: "boolean" },
    intake: {
      type: "object",
      properties: {
        currentRole: { type: "string" },
        sector: { type: "string", enum: [...sectors, ""] },
        education: { type: "string" },
        city: { type: "string" },
        likes: { type: "string" },
        avoidSectors: { type: "array", items: { type: "string", enum: sectors } },
        constraints: { type: "string" },
        destinationHint: { type: "string" },
        question: { type: "string" },
      },
      required: ["currentRole", "sector", "education", "city", "likes", "avoidSectors", "constraints", "destinationHint", "question"],
      additionalProperties: false,
    },
  },
  required: ["reply", "done", "intake"],
  additionalProperties: false,
});

/** Next interview turn from Claude. Throws on any API problem; the caller falls back to the script. */
export async function interviewTurn(
  history: Turn[],
  sectors: string[],
): Promise<{ reply: string; done: boolean; intake: Intake }> {
  const system = interviewSystem(sectors);
  // The API needs the first message from the user: open with a fixed cue.
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: "(La persona ha pulsado «Empezar».)" }];
  for (const t of history) {
    if (t.role === "agent") messages.push({ role: "assistant", content: t.text });
    else messages.push({ role: "user", content: t.text });
  }
  const key = crypto.createHash("sha256").update(JSON.stringify({ MODEL, INTERVIEW_EFFORT, system, messages })).digest("hex").slice(0, 16);
  const file = path.join(CACHE_DIR, `interview-${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));

  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: INTERVIEW_EFFORT, format: { type: "json_schema", schema: intakeSchema(sectors) } },
    system,
    messages,
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const out = JSON.parse(text) as { reply: string; done: boolean; intake: Intake };
  out.intake.avoidSectors = (out.intake.avoidSectors ?? []).filter((s) => sectors.includes(s));
  if (!sectors.includes(out.intake.sector)) out.intake.sector = "";
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  return out;
}
