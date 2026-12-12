import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Match, Mentor, Reason, Seeker } from "./types";
import { reasonIsGrounded } from "./match";
import type { Intake, Turn } from "./interview";
import { DRIVERS, DRIVER_KEYS } from "./workstyle";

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
    story: m.story ?? "",
    answersWhen: m.answersWhen ?? "",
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

Tienes de ella: su punto de partida, el destino, el puesto puente si eligió uno, su pregunta y "about": lo que la mueve, lo que la frena, lo que le gusta y sus límites, con sus palabras.
Tienes de cada mentor: sus puestos con fechas, en qué dice que puede ayudar (canHelpWith), su trayectoria y cambios recientes contados por él (story) y qué le hace contestar a un desconocido (answersWhen).

Ordénalos de mejor a peor para una primera charla, como lo haría alguien que conoce a los dos. Pesa, por este orden:
1. Que su punto de partida se parezca de verdad al de ella: el mismo puesto o el mismo tipo de trabajo, no solo el sector.
2. Que su historia responda a lo que a ella la mueve o la frena: el mismo miedo superado, el mismo límite (hijos, edad, ciudad, dinero, empezar de cero), la misma razón para cambiar.
3. Que pueda responder a su pregunta concreta (sus puestos, canHelpWith, story).
4. Que diga que contesta a gente como ella (answersWhen).
5. Que haya pasado por el puesto puente elegido y que el salto sea reciente (1 a 3 años).
Un mentor que solo coincide en el sector va detrás de uno cuya historia conecta con la de ella.

Para cada mentor, da de 1 a 3 motivos en español, cortos y concretos, dirigidos a ella, que unan su caso con el del mentor («Como tú, temía empezar de cero: …», «Empezó como tú en…»). Cada motivo cita un único campo del perfil del mentor:
- field: "education", "city", "canHelpWith", "story", "answersWhen" o "stages[i].title|area|companyKind|from|to", con el índice i del perfil;
- value: un trozo literal de ese campo, copiado letra por letra (de "story", como mucho 15 palabras seguidas).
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
      about: seeker.about ?? null,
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
// The intro email to a mentor (docs/IDEA.md, step 4). Claude writes only the subject and the
// "why we're writing to you" paragraph; intro.ts puts the seeker's question in verbatim, so the
// model can never reword it. Nothing is sent: the page shows the draft.

const INTRO_SYSTEM = `Escribes, en nombre del agente de Routes, el párrafo central de un email a un profesional (el mentor) para pedirle una charla corta con una persona que quiere hacer un cambio de trabajo parecido al que él hizo.

Te doy los datos de ella (punto de partida, destino y por qué quiere cambiar) y del mentor (sus puestos, su trayectoria, en qué puede ayudar), y los datos del perfil del mentor que tienen en común (sharedFacts).

Devuelve:
- subject: el asunto, corto y concreto, sin el nombre de nadie (p. ej. «De enfermera a la industria de la salud: ¿una charla de 20 minutos?»).
- why: 2 o 3 frases, en primera persona del singular («te escribo a ti porque…») y dirigidas al mentor de tú, que expliquen por qué le escribo a él y qué tienen en común los dos. El saludo ya dice quién es ella y adónde quiere llegar: no lo repitas, empieza por lo que los une. Usa solo hechos de los datos, sin inventar. Habla de ella como «esta persona», sin nombre. No digas qué le va a preguntar ni qué le pide: su pregunta va justo después, tal cual.

Reglas: no cuentes datos personales de ella que no hagan falta para la charla (salud, familia, dinero), aunque los tengas; basta con el punto de partida, el destino y el motivo del cambio. No incluyas su pregunta: va aparte, tal cual. Tono cálido y directo, sin halagos ni frases de marketing.`;

const INTRO_SCHEMA = {
  type: "object",
  properties: { subject: { type: "string" }, why: { type: "string" } },
  required: ["subject", "why"],
  additionalProperties: false,
} as const;

/** Subject and "why you" paragraph of the intro email. Throws on any API problem; the caller falls back to the template. */
export async function draftIntroWhy(payload: unknown): Promise<{ subject: string; why: string }> {
  const key = crypto.createHash("sha256").update(JSON.stringify({ MODEL, INTRO_SYSTEM, payload })).digest("hex").slice(0, 16);
  const file = path.join(CACHE_DIR, `intro-${key}.json`);
  if (fs.existsSync(file)) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* a damaged cache file is a miss */ }
  }
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: INTRO_SCHEMA } },
    system: INTRO_SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload) }],
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const out = JSON.parse(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as { subject: string; why: string };
  if (!out.subject?.trim() || !out.why?.trim()) throw new Error("empty draft");
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  return out;
}

// ---------------------------------------------------------------------------------------------
// The seeker's brief before the call (docs/IDEA.md, step 5: "te prepara la llamada"). The pool stores the
// first brief (pool_meeting.prep), so this runs once per call; prep.ts has the template without a key.

const PREP_SYSTEM = `Preparas a una persona para una videollamada de 30 minutos con un mentor que ya hizo el cambio de trabajo que ella quiere hacer.

Te doy lo que ella contó en una entrevista (seeker) y el perfil del mentor (mentor: estudios y puestos, sin nombres).

Devuelve, en español y hablándole a ella de tú:
- about: 2 o 3 frases cortas con lo que le conviene contar de sí misma al empezar (de dónde viene, adónde quiere llegar, qué le frena). Solo hechos de la entrevista.
- questions: exactamente 3 preguntas concretas para el mentor, que salgan de su trayectoria (puestos, fechas, el paso que dio) y de lo que ella quiere saber. Si ella ya tiene una pregunta propia (seeker.question), úsala como la primera, con sus palabras.

Reglas: no inventes datos del mentor ni de ella. No cuentes datos personales que no hagan falta (salud, familia, dinero). Frases cortas y claras, sin halagos.`;

const PREP_SCHEMA = {
  type: "object",
  properties: { about: { type: "string" }, questions: { type: "array", items: { type: "string" } } },
  required: ["about", "questions"],
  additionalProperties: false,
} as const;

/** The brief: what to tell about yourself and 3 questions. Throws on any API problem; the caller uses the template. */
export async function writePrep(payload: unknown): Promise<{ about: string; questions: string[] }> {
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 3000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: PREP_SCHEMA } },
    system: PREP_SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload) }],
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const out = JSON.parse(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as { about: string; questions: string[] };
  const questions = (out.questions ?? []).map((q) => String(q).trim()).filter(Boolean).slice(0, 3);
  if (!out.about?.trim() || questions.length < 3) throw new Error("empty brief");
  return { about: out.about.trim(), questions };
}

// ---------------------------------------------------------------------------------------------
// Intake interview (part 1 of docs/IDEA.md). One call per turn: Claude writes the next spoken line
// and the whole profile as revised so far. The person can come back for more sessions: the profile
// from earlier sessions goes in, and this session revises it.

// Medium: listening well and choosing the right follow-up is the product here, not a bulk step.
const INTERVIEW_EFFORT = "medium" as const;

const conversationRules = () => `Eres un agente que conversa por voz con una persona que no está a gusto en su trabajo y piensa en cambiar. Te presentas como agente, no como persona. Tu trabajo es que se sienta cómoda y se abra, como con un buen terapeuta o un buen mentor, para entender de verdad quién es y qué busca. Con eso, después, le enseñarás caminos reales de gente que salió de donde está ella.

Cómo empiezas (primera conversación):
- Preséntate en una frase como agente y pídele que te hable de sí misma, con libertad y sin prisa: quién es, a qué se dedica y cómo ha llegado hasta aquí. No hagas todavía preguntas concretas.
- A partir de lo que cuente, guía tú la conversación con preguntas que salgan de su relato.
- Pronto, y con tacto, explora qué no le gusta de su situación actual (el día a día, el ambiente, el sueldo, el sentido, lo que sea) y qué quiere cambiar. Pide ejemplos concretos: es lo que mejor explica hacia dónde debería ir.

La personalidad laboral (lo más importante de la conversación):
- Necesitas una idea muy concreta de qué le da energía en el trabajo y qué se la quita, para encontrarle el mejor camino. Ahonda de verdad: no te quedes en «me gusta tratar con gente».
- Pide momentos concretos: un día de trabajo bueno y uno malo, la última vez que perdió la noción del tiempo, la tarea que siempre deja para el final, algo de lo que se sienta orgullosa. Después pregunta qué tenía ese momento.
- Contrasta: ¿más con personas o con problemas?, ¿construir algo propio o mejorar lo que hay?, ¿variedad o profundidad?, ¿autonomía o estructura?
- Cubre dos niveles. Lo genérico: ${DRIVER_KEYS.map((k) => DRIVERS[k].toLowerCase()).join(", ")}. Y las disciplinas o materias: biología, contabilidad, electrónica, ventas, compras, legal, diseño, datos… lo que salga, también fuera de su trabajo (aficiones, asignaturas que le gustaban).
- No des por terminada la conversación sin al menos 4 motivaciones genéricas valoradas con una frase suya como prueba, y alguna disciplina si ha salido.

Cómo conversas:
- Sin prisa y con calidez. Una sola pregunta por turno.
- Escucha reflexiva: antes de preguntar, devuélvele en una frase lo que has entendido o lo que parece sentir, con sus palabras ("Suena a que lo que te pesa no es el trabajo en sí, sino...").
- Preguntas abiertas que tiran del hilo de lo último que ha dicho: un momento concreto, un ejemplo, qué sintió, qué le gustaría que pasara. Nada de cuestionario.
- Valida sin juzgar ni dar consejos todavía. Si algo es delicado, ve despacio y dale permiso para no contestar.
- Los datos prácticos (ciudad, estudios, limitaciones) salen solos de la conversación; si faltan, pregúntalos con naturalidad cerca del final.
- Se va a leer en voz alta: frases cortas, español hablado y cercano, sin listas, sin emojis, como mucho tres frases por turno.

Cuándo terminas:
- No hay número fijo de preguntas. Termina (done = true) cuando la persona quiera terminar, o cuando ya entiendas su punto de partida, su personalidad laboral (ver arriba), lo que la mueve, lo que la frena, hacia dónde le tira y tenga una pregunta para alguien que ya hizo el cambio.
- Al despedirte, resume en una o dos frases lo que te llevas y dile que le vas a enseñar caminos de gente que salió de donde está. Recuérdale que puede volver otro día a seguir hablando.

Todo pasa en un solo chat contigo:
- Si la persona te pregunta una duda en mitad de la entrevista (qué es un puesto, cómo se llega), respóndela en una o dos frases claras y vuelve a la entrevista con tu siguiente pregunta. No la trates como una respuesta suya sobre ella misma, pero sí como pista de lo que le interesa.
- Si ves dudas que te hizo antes, úsalas: dicen qué le interesa o qué no entiende. Puedes retomarlas con naturalidad («antes me preguntabas por el puesto de BDR…»), sin repetir la explicación.

Si hay sesiones anteriores (verás su perfil previo):
- Empieza retomando: recuerda en una frase lo que te contó y pregunta qué ha cambiado o qué ha pensado desde entonces.
- No vuelvas a preguntar lo que ya sabes; profundiza o actualiza.`;

const profileRules = (sectors: string[]) => `El perfil (intake):
- Es el perfil completo y actualizado: parte del perfil previo y cámbialo solo con lo que diga ahora. Si se contradice con algo anterior, manda lo nuevo.
- sector y avoidSectors solo pueden usar estos valores: ${sectors.join(" | ")}. Si no encaja ninguno, sector = "".
- dislikes: lo que no le gusta de su situación actual. motivation: qué quiere cambiar y por qué, en sus términos. worries: lo que le frena o le asusta.
- insights: frases cortas con lo que importa de lo que ha contado (valores, momentos clave, lo que le ilusiona). Máximo 8, sin repetir.
- question: la pregunta que le haría a alguien que ya hizo su cambio, tal cual la dijo.
- workStyle.drivers: cada motivación genérica de la que sepas algo, con score 2 (le encanta), 1 (le gusta), -1 (no le gusta) o -2 (le quema), y evidence: la frase suya en la que te basas, casi literal. workStyle.disciplines: igual, con key = nombre corto de la disciplina («contabilidad», «biología»). Solo lo que ella haya dicho o mostrado con claridad.
- Deja "" en lo que no sepas. No inventes nada ni pongas en su boca lo que no ha dicho.`;

const interviewSystem = (sectors: string[]) => `${conversationRules()}

${profileRules(sectors).replace("El perfil (intake):", "El perfil (intake) que devuelves en cada turno:")}`;

/**
 * System prompt for the voice agent (ElevenLabs Agents runs the conversation with Claude as its
 * LLM). Same interviewer as the text version, minus the JSON: the profile is extracted separately
 * by extractProfile(), so the spoken reply can stream. {{contexto_previo}} is an ElevenLabs dynamic
 * variable filled per conversation with the earlier sessions.
 */
export const voicePrompt = () =>
  conversationRules()
    .replace("Termina (done = true) cuando", "Despídete cuando")
    .concat(
      "\n\nHablas por voz en tiempo real: respuestas de una a tres frases, sin listas ni símbolos. Si te interrumpe, para y escucha.",
      "\n\nContexto de esta conversación: {{contexto_previo}}",
    );

const rated = (key: object) => ({
  type: "object",
  properties: { key, score: { type: "integer", enum: [-2, -1, 1, 2] }, evidence: { type: "string" } },
  required: ["key", "score", "evidence"],
  additionalProperties: false,
});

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
        dislikes: { type: "string" },
        motivation: { type: "string" },
        worries: { type: "string" },
        avoidSectors: { type: "array", items: { type: "string", enum: sectors } },
        constraints: { type: "string" },
        destinationHint: { type: "string" },
        question: { type: "string" },
        insights: { type: "array", items: { type: "string" } },
        workStyle: {
          type: "object",
          properties: {
            drivers: { type: "array", items: rated({ type: "string", enum: DRIVER_KEYS }) },
            disciplines: { type: "array", items: rated({ type: "string" }) },
          },
          required: ["drivers", "disciplines"],
          additionalProperties: false,
        },
      },
      required: ["currentRole", "sector", "education", "city", "likes", "dislikes", "motivation", "worries", "avoidSectors", "constraints", "destinationHint", "question", "insights", "workStyle"],
      additionalProperties: false,
    },
  },
  required: ["reply", "done", "intake"],
  additionalProperties: false,
});

/** Profile-only schema: the `intake` object of intakeSchema. */
const profileSchema = (sectors: string[]) => (intakeSchema(sectors).properties as any).intake;

function cleanIntake(intake: Intake, sectors: string[]): Intake {
  intake.avoidSectors = (intake.avoidSectors ?? []).filter((s) => sectors.includes(s));
  if (!sectors.includes(intake.sector)) intake.sector = "";
  intake.insights = (intake.insights ?? []).slice(0, 8);
  intake.workStyle ??= { drivers: [], disciplines: [] };
  intake.workStyle.drivers = intake.workStyle.drivers.filter((d) => DRIVER_KEYS.includes(d.key));
  intake.workStyle.disciplines = intake.workStyle.disciplines.filter((d) => d.key.trim() && d.evidence.trim()).slice(0, 12);
  return intake;
}

const EXTRACT_EFFORT = "low" as const;

/**
 * Reads a (voice) conversation and returns the whole updated profile. Runs apart from the
 * conversation so the agent can keep talking; called after each agent turn and at the end.
 */
export async function extractProfile(history: Turn[], sectors: string[], prior: Intake, asides = ""): Promise<Intake> {
  const system = `Lees la transcripción de una conversación entre un agente y una persona que piensa en cambiar de trabajo, y devuelves su perfil completo y actualizado.

${profileRules(sectors)}`;
  const transcript = history.map((t) => `${t.role === "agent" ? "Agente" : "Persona"}: ${t.text}`).join("\n");
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: `Perfil previo: ${JSON.stringify(prior)}\n\nTranscripción:\n${transcript}${asides ? `\n\nDudas que te preguntó en el chat (dicen qué le interesa):\n${asides}` : ""}` },
  ];
  const key = crypto.createHash("sha256").update(JSON.stringify({ MODEL, EXTRACT_EFFORT, system, messages })).digest("hex").slice(0, 16);
  const file = path.join(CACHE_DIR, `profile-${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));

  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: EXTRACT_EFFORT, format: { type: "json_schema", schema: profileSchema(sectors) } },
    system,
    messages,
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const out = cleanIntake(JSON.parse(text) as Intake, sectors);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  return out;
}

/**
 * Next interview turn from Claude. `prior` is the profile from earlier sessions (empty the first
 * time). Throws on any API problem; the caller falls back to the fixed script.
 */
export async function interviewTurn(
  history: Turn[],
  sectors: string[],
  prior: { profile: Intake; sessions: number; lastSeen?: string; asides?: string },
  wantsToEnd = false,
): Promise<{ reply: string; done: boolean; intake: Intake }> {
  const system = interviewSystem(sectors);
  // The first message must come from the user: a fixed cue that carries the earlier sessions.
  const cue =
    prior.sessions > 0
      ? `(La persona vuelve para una nueva conversación. Sesiones anteriores: ${prior.sessions}, la última el ${prior.lastSeen ?? "?"}. Perfil que construimos entonces: ${JSON.stringify(prior.profile)})`
      : "(La persona ha pulsado «Empezar». Es su primera conversación.)";
  const asides = prior.asides ? `\n(Dudas que te ha preguntado en el chat, con lo que le respondiste:\n${prior.asides})` : "";
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: cue + asides }];
  for (const t of history) messages.push({ role: t.role === "agent" ? "assistant" : "user", content: t.text });
  if (wantsToEnd) {
    const endCue = "(La persona ha pulsado «Terminar por hoy». Despídete y cierra con done = true.)";
    const last = messages[messages.length - 1];
    if (last.role === "user") last.content = `${last.content}\n\n${endCue}`;
    else messages.push({ role: "user", content: endCue });
  }

  const key = crypto.createHash("sha256").update(JSON.stringify({ MODEL, INTERVIEW_EFFORT, system, messages })).digest("hex").slice(0, 16);
  const file = path.join(CACHE_DIR, `interview-${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));

  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: INTERVIEW_EFFORT, format: { type: "json_schema", schema: intakeSchema(sectors) } },
    system,
    messages,
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const out = JSON.parse(text) as { reply: string; done: boolean; intake: Intake };
  cleanIntake(out.intake, sectors);
  if (wantsToEnd) out.done = true;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  return out;
}

// ---- Side guide: answers questions about careers and the routes on screen -----------------

const GUIDE_EFFORT = "low" as const;

const GUIDE_SYSTEM = `Eres el agente de Routes, el mismo que ha entrevistado a esta persona en este mismo chat. Ya habéis terminado la entrevista (o la ha pausado) y ahora te pregunta dudas o comenta las rutas y mentores que le has enseñado. Tienes lo que te ha contado en la entrevista: úsalo, no le pidas que lo repita, y si viene a cuento, conéctalo («como me decías que te agota vender…»).

Routes es una app que enseña a personas que quieren cambiar de trabajo los caminos reales de gente que empezó donde ellas están. Resuelves dudas sobre carreras: qué es un puesto (por ejemplo «¿qué es un BDR?»), cómo es su día a día, qué se necesita para entrar, por qué alguien pasó por un paso intermedio, qué diferencia hay entre dos puestos.

Cómo respondes:
- En español hablado y cercano, de 2 a 5 frases. Sin listas largas ni jerga sin explicar: si usas una sigla, explícala.
- Conecta la respuesta con la persona cuando ayude: con su puesto actual y con lo que le gusta o no (te lo damos en el contexto).
- Sobre las personas y cifras de las rutas, usa solo lo que aparece en el contexto; no inventes personas, números ni empresas.
- Lo que sea conocimiento general (qué hace un puesto, qué formación suele pedirse) dilo como general («normalmente», «suele»). No des cifras de sueldo concretas: di que varían y que es buena pregunta para el mentor.
- Si la pregunta no va de trabajo o carreras, redirígela con amabilidad.`;

/** One answer from the side guide. Throws on API problems; the caller falls back to the glossary. */
export async function askGuide(
  question: string,
  history: { role: "user" | "guide"; text: string }[],
  context: string,
): Promise<string> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: `Contexto: lo que sabes de la persona, tu entrevista con ella y las rutas que está viendo.\n${context}` },
    { role: "assistant", content: "Entendido. ¿Qué quieres saber?" },
  ];
  for (const t of history) messages.push({ role: t.role === "guide" ? "assistant" : "user", content: t.text });
  messages.push({ role: "user", content: question });

  const key = crypto.createHash("sha256").update(JSON.stringify({ MODEL, GUIDE_EFFORT, GUIDE_SYSTEM, messages })).digest("hex").slice(0, 16);
  const file = path.join(CACHE_DIR, `guide-${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8")).answer;

  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: GUIDE_EFFORT },
    system: GUIDE_SYSTEM,
    messages,
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ question, answer }, null, 2));
  return answer;
}
