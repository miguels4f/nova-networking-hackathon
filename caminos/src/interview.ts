import type { Seeker } from "./types";
import { dice, normalize } from "./text";

// Part 1 of docs/IDEA.md, "Entrada y entrevista": a few spoken questions that end in a clear
// profile (origin, destination, likes, what to avoid, limits, their own question).
// Claude leads the conversation (claude.ts). This file holds the profile shape, the fixed script
// used when Claude is unavailable, and the mapping from profile to Seeker.

export type Intake = {
  currentRole: string; // job today, or "estudiante de X"
  sector: string; // one of the pool's sectors, "" if unknown
  education: string;
  city: string;
  likes: string; // what they enjoy or want more of
  avoidSectors: string[]; // sectors from the pool they don't want
  constraints: string; // time, salary, city, anything that limits the move
  destinationHint: string; // a sector or job title they lean to, "" if none
  question: string; // the question they want to ask someone who made the move, their words
};

export type Turn = { role: "agent" | "seeker"; text: string };

export const emptyIntake = (): Intake => ({
  currentRole: "", sector: "", education: "", city: "", likes: "", avoidSectors: [],
  constraints: "", destinationHint: "", question: "",
});

/** Fixed script: one question per field, short, in the order IDEA.md needs them. */
export const SCRIPT: { field: keyof Intake; ask: string }[] = [
  { field: "currentRole", ask: "Hola, soy un agente que te ayuda a encontrar a gente que ya hizo el cambio que buscas. Para empezar, ¿a qué te dedicas hoy?" },
  { field: "education", ask: "¿Qué estudiaste?" },
  { field: "city", ask: "¿En qué ciudad vives?" },
  { field: "likes", ask: "¿Qué parte de tu trabajo te gusta, y qué te gustaría hacer más?" },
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

/** Fixed-script turn: store the last answer, ask the next question. */
export function scriptTurn(history: Turn[], sectors: string[]): { reply: string; done: boolean; intake: Intake } {
  const intake = emptyIntake();
  const answers = history.filter((t) => t.role === "seeker").map((t) => t.text.trim());
  answers.forEach((a, i) => {
    const step = SCRIPT[i];
    if (!step) return;
    if (step.field === "avoidSectors") intake.avoidSectors = sectorsIn(a, sectors);
    else (intake[step.field] as string) = a;
  });
  intake.sector = sectorsIn(intake.currentRole, sectors)[0] ?? "";
  const next = SCRIPT[answers.length];
  return next ? { reply: next.ask, done: false, intake } : { reply: SCRIPT_DONE, done: true, intake };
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
  };
}
