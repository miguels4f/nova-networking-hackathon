import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Seeker } from "./types";
import { dice, normalize } from "./text";
import { emptyWorkStyle, mergeWorkStyle, workStyleFromTalk, type WorkStyle } from "./workstyle";

// Part 1 of docs/IDEA.md, "Entrada y entrevista". A warm, unhurried conversation (Claude leads it,
// see claude.ts) that ends in a profile. A person can come back for more interviews: every session
// is kept, and each one starts from the profile the earlier ones built and revises it.
// This file holds the profile shape, the storage, the fixed script used when Claude is
// unavailable, and the mapping from profile to Seeker.

export type Intake = {
  currentRole: string; // job today, or "estudiante de X"
  sector: string; // one of the pool's sectors, "" if unknown
  education: string;
  city: string;
  likes: string; // what they enjoy or want more of
  dislikes: string; // what they don't like about their situation today
  motivation: string; // why they want to change, in their terms
  worries: string; // what holds them back or scares them about the move
  avoidSectors: string[]; // sectors from the pool they don't want
  constraints: string; // time, salary, city, anything that limits the move
  destinationHint: string; // a sector or job title they lean to, "" if none
  question: string; // the question they want to ask someone who made the move, their words
  insights: string[]; // short things they said that matter: values, turning points, what lights them up
  workStyle: WorkStyle; // "personalidad laboral": drivers and disciplines that energise or drain them
};

export type Turn = { role: "agent" | "seeker"; text: string };

export type Session = {
  id: string;
  startedAt: string;
  updatedAt: string;
  turns: Turn[];
  done: boolean;
  priorProfile: Intake; // the profile when this session started
};

/** Everything we keep about one seeker: their sessions and the profile they add up to. */
export type SeekerFile = { id: string; profile: Intake; sessions: Session[]; asides?: Aside[]; requests?: IntroRequest[] };

/**
 * A chat the seeker asked the agent to request (docs/IDEA.md, step 4). Saved when the seeker
 * confirms the intro draft; nothing is sent in this MVP. One per mentor: asking again replaces it.
 */
export type IntroRequest = { at: string; mentorId: string; firstName: string; destination: string; question: string; subject: string; email: string };

/** Open requests a seeker can have at once (IDEA.md: limits per seeker). */
export const MAX_REQUESTS = 5;

export function recordRequest(f: SeekerFile, r: Omit<IntroRequest, "at">): SeekerFile {
  const others = (f.requests ?? []).filter((x) => x.mentorId !== r.mentorId);
  if (others.length >= MAX_REQUESTS) throw new RangeError(`at most ${MAX_REQUESTS} open requests`);
  return { ...f, requests: [...others, { ...r, at: new Date().toISOString() }] };
}

/**
 * A question asked in the side panel. The side panel and the interview are the same agent: each
 * sees what was said in the other (the interview prompt gets the asides, the side panel gets the
 * interview), so the person never has to repeat themselves.
 */
export type Aside = { at: string; sessionId: string; q: string; a: string };

export function recordAside(f: SeekerFile, sessionId: string, q: string, a: string): SeekerFile {
  const asides = [...(f.asides ?? []), { at: new Date().toISOString(), sessionId, q, a }].slice(-30);
  return { ...f, asides };
}

/** The side-panel exchanges, as lines for a prompt (most recent last). */
export function asidesText(f: SeekerFile, max = 10): string {
  return (f.asides ?? [])
    .slice(-max)
    .map((x) => `- Preguntó: «${x.q}». Le respondiste: «${x.a}»`)
    .join("\n");
}

export const emptyIntake = (): Intake => ({
  currentRole: "", sector: "", education: "", city: "", likes: "", dislikes: "", motivation: "", worries: "",
  avoidSectors: [], constraints: "", destinationHint: "", question: "", insights: [],
  workStyle: emptyWorkStyle(),
});

// ---------------------------------------------------------------------------------------------
// Storage: one JSON file per seeker in data/interviews (git-ignored: these are personal answers).

const here = path.dirname(fileURLToPath(import.meta.url));
const STORE = () => process.env.INTERVIEW_DIR ?? path.resolve(here, "../../data/interviews");

export const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9-]{8,64}$/.test(id);

export function loadSeeker(id: string): SeekerFile {
  if (!validId(id)) throw new Error("invalid seeker id");
  const file = path.join(STORE(), `${id}.json`);
  if (!fs.existsSync(file)) return { id, profile: emptyIntake(), sessions: [] };
  const f = JSON.parse(fs.readFileSync(file, "utf8")) as SeekerFile;
  return { ...f, profile: { ...emptyIntake(), ...f.profile } };
}

export function saveSeeker(f: SeekerFile) {
  if (!validId(f.id)) throw new Error("invalid seeker id");
  fs.mkdirSync(STORE(), { recursive: true });
  fs.writeFileSync(path.join(STORE(), `${f.id}.json`), JSON.stringify(f, null, 2));
}

/** Store this session's turns and the profile as revised by it. */
export function recordTurn(
  f: SeekerFile, sessionId: string, turns: Turn[], profile: Intake, done: boolean, priorProfile: Intake,
): SeekerFile {
  const now = new Date().toISOString();
  const sessions = [...f.sessions];
  const i = sessions.findIndex((s) => s.id === sessionId);
  const s: Session = { id: sessionId, startedAt: i >= 0 ? sessions[i].startedAt : now, updatedAt: now, turns, done, priorProfile };
  if (i >= 0) sessions[i] = s;
  else sessions.push(s);
  return { ...f, profile, sessions };
}

/**
 * The profile after a turn: new answers win, a field left empty keeps what earlier sessions said.
 * Sectors to avoid are replaced when the turn names any (people change their mind); insights add
 * up, keeping the latest 8.
 */
export function mergeProfile(prior: Intake, next: Partial<Intake>): Intake {
  const out = { ...prior };
  for (const k of Object.keys(next) as (keyof Intake)[]) {
    const v = next[k];
    if (k === "workStyle") out.workStyle = mergeWorkStyle(prior.workStyle ?? emptyWorkStyle(), (v as WorkStyle) ?? emptyWorkStyle());
    else if (k === "insights") out.insights = [...new Set([...prior.insights, ...((v as string[]) ?? [])])].slice(-8);
    else if (Array.isArray(v)) { if (v.length) (out[k] as string[]) = v; }
    else if (typeof v === "string" && v) (out[k] as string) = v;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Fixed script, used only when Claude is unavailable. One question per field.

export const SCRIPT: { field: keyof Intake; ask: string }[] = [
  { field: "currentRole", ask: "Hola, soy un agente que te ayuda a encontrar a gente que ya hizo el cambio que buscas. Para empezar, háblame un poco de ti: quién eres, a qué te dedicas y cómo has llegado hasta aquí." },
  { field: "dislikes", ask: "¿Qué es lo que no te gusta de tu situación ahora mismo?" },
  { field: "motivation", ask: "¿Y qué te gustaría que cambiara?" },
  { field: "education", ask: "¿Qué estudiaste?" },
  { field: "city", ask: "¿En qué ciudad vives?" },
  { field: "likes", ask: "Piensa en tu día a día: ¿qué te da energía? Por ejemplo tratar con gente, resolver problemas difíciles, construir cosas, ayudar a alguien, crear, organizar o analizar números." },
  { field: "worries", ask: "¿Qué es lo que más te frena o te preocupa del cambio?" },
  { field: "avoidSectors", ask: "¿Hay algún sector al que no quieras ir?" },
  { field: "constraints", ask: "¿Tienes alguna limitación? Por ejemplo tiempo para formarte, sueldo mínimo o no mudarte." },
  { field: "destinationHint", ask: "¿Tienes ya en mente un puesto o un sector? Si no, no pasa nada." },
  { field: "question", ask: "Última: si pudieras hacerle una pregunta a alguien que ya hizo tu cambio, ¿cuál sería?" },
];
export const SCRIPT_DONE = "Gracias. Ya tengo lo que necesito: te enseño los caminos de gente que salió de donde estás tú.";

// Words people say -> the kit's sector names. Only used by the fixed script.
const SECTOR_WORDS: Record<string, string[]> = {
  "Finanzas y seguros": ["banca", "banco", "seguros", "finanzas", "inversion", "contable"],
  "Salud": ["enfermer", "medic", "hospital", "farmac", "sanidad", "clinica", "salud"],
  "Tecnología": ["software", "tecnolog", "programa", "desarroll", "datos", "informatic", "startup"],
  "Educación": ["profesor", "maestr", "docente", "colegio", "educacion", "ensenanza"],
  "Hostelería, turismo y ocio": ["hotel", "restaura", "turismo", "hosteleria", "camarer", "cocin"],
  "Derecho y consultoría": ["abogad", "derecho", "legal", "consultor", "juridic"],
  "Marketing y RR. HH.": ["marketing", "recursos humanos", "rrhh", "seleccion", "comunicacion"],
  "Retail y moda": ["tienda", "retail", "moda", "dependient", "comercio"],
  "Construcción e inmobiliaria": ["arquitect", "construccion", "obra", "inmobiliari"],
  "Industria y energía": ["industria", "fabrica", "energia", "ingenier", "planta"],
  "Sector público y tercer sector": ["funcionari", "ayuntamiento", "ong", "administracion publica", "publico"],
  "Cultura, medios y diseño": ["disen", "periodis", "cultura", "medios", "audiovisual", "editorial"],
  "Ciencia e investigación": ["investiga", "laboratorio", "ciencia", "biolog", "quimic"],
  "Logística": ["logistic", "almacen", "transporte", "reparto"],
  "Agroalimentación": ["agricult", "aliment", "agro", "campo"],
};

/** Sectors named in a free answer, limited to the ones the pool has. */
export function sectorsIn(text: string, sectors: string[]): string[] {
  const t = normalize(text);
  return sectors.filter(
    (s) => (SECTOR_WORDS[s] ?? []).some((w) => t.includes(w)) || (t.length > 3 && dice(text, s) >= 0.5),
  );
}

/**
 * Fixed-script turn: store the answers, ask the next question. A returning seeker only gets the
 * questions whose field is still empty. `wantsToEnd` closes the session at once.
 */
export function scriptTurn(
  history: Turn[],
  sectors: string[],
  prior: Intake = emptyIntake(),
  wantsToEnd = false,
): { reply: string; done: boolean; intake: Intake } {
  const steps = SCRIPT.filter((s) => {
    const v = prior[s.field];
    return Array.isArray(v) ? v.length === 0 : !v;
  });
  // Nothing missing: one open question about what changed, kept as an insight.
  if (steps.length === 0) steps.push({ field: "insights", ask: "Hola de nuevo. ¿Qué ha cambiado o qué has pensado desde la última vez?" });
  const fresh = emptyIntake();
  const answers = history.filter((t) => t.role === "seeker").map((t) => t.text.trim());
  answers.forEach((a, i) => {
    const step = steps[i];
    if (!step) return;
    if (step.field === "avoidSectors") fresh.avoidSectors = sectorsIn(a, sectors);
    else if (step.field === "insights") fresh.insights = [a];
    else (fresh[step.field] as string) = a;
  });
  fresh.workStyle = workStyleFromTalk(fresh.likes, fresh.dislikes);
  if (fresh.currentRole) fresh.sector = sectorsIn(fresh.currentRole, sectors)[0] ?? "";
  const intake = mergeProfile(prior, fresh);
  const next = steps[answers.length];
  if (wantsToEnd || !next) return { reply: SCRIPT_DONE, done: true, intake };
  const returning = steps.length < SCRIPT.length && steps[0].field !== "insights";
  const ask = returning ? next.ask.replace(/^Hola, soy un agente[^.]*\. Para empezar, /, "") : next.ask;
  return { reply: (answers.length === 0 && returning ? "Hola de nuevo. Me faltan un par de cosas. " : "") + ask, done: false, intake };
}

/** The interview's profile as a Seeker for discover() and matchMentors(). */
export function toSeeker(partial: Partial<Intake>): Seeker {
  const intake = { ...emptyIntake(), ...partial };
  const role = intake.currentRole.replace(/^(soy|trabajo (como|de|en)|estudio)\s+/i, "").trim();
  return {
    origin: {
      title: role || undefined,
      area: intake.sector || undefined,
      education: intake.education || undefined,
    },
    city: intake.city || undefined,
    destinationHint: [intake.destinationHint, intake.likes].filter(Boolean).join(". ") || undefined,
    avoidSectors: intake.avoidSectors,
    question: intake.question || undefined,
    about: [
      intake.motivation && `Le mueve: ${intake.motivation}`,
      intake.worries && `Le frena: ${intake.worries}`,
      intake.likes && `Le gusta: ${intake.likes}`,
      intake.dislikes && `No le gusta: ${intake.dislikes}`,
      intake.constraints && `Límites: ${intake.constraints}`,
      intake.insights?.length && `Lo que importa: ${intake.insights.join("; ")}`,
    ].filter(Boolean).join("\n") || undefined,
    workStyle: intake.workStyle,
  };
}
