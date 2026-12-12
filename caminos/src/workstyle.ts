import { normalize, overlap } from "./text";

// "Personalidad laboral": what energises a person at work and what drains them, at two levels:
// generic drivers (people, intellectual challenge, building things...) and disciplines (biology,
// accounting, sales...). The interview fills it; discover() and the match use it to rank
// destinations and mentors whose jobs fit. Role -> driver tagging is a keyword map on purpose:
// it is explainable, and every "fits you" line cites the job title it read.

export const DRIVERS = {
  personas: "Dealing with people",
  reto_intelectual: "Intellectual challenge",
  construir: "Building things",
  ayudar: "Helping people",
  creatividad: "Creative work",
  organizar: "Organising and keeping order",
  liderar: "Leading teams",
  vender: "Selling and negotiating",
  analizar: "Analysing data",
  ensenar: "Teaching and explaining",
  autonomia: "Autonomy",
  estabilidad: "Stability",
} as const;
export type Driver = keyof typeof DRIVERS;
export const DRIVER_KEYS = Object.keys(DRIVERS) as Driver[];

/** -2 drains them a lot ... +2 energises them a lot. Evidence: their own words. */
export type Rated<T> = { key: T; score: -2 | -1 | 1 | 2; evidence: string };
export type WorkStyle = { drivers: Rated<Driver>[]; disciplines: Rated<string>[] };

export const emptyWorkStyle = (): WorkStyle => ({ drivers: [], disciplines: [] });

// Words in a job title or company description -> drivers that job exercises.
const ROLE_WORDS: Record<Driver, string[]> = {
  personas: ["atencion", "cliente", "comercial", "account", "recepcion", "recruiter", "talent", "seleccion", "rrhh", "community", "relaciones", "camarer", "dependient", "agente", "enfermer", "trabajador social", "customer", "sales rep", "nurse", "recruit"],
  reto_intelectual: ["investig", "cientific", "ingenier", "arquitect", "analista", "consultor", "desarroll", "data", "datos", "estrateg", "postdoc", "predoc", "biolog", "fisic", "quimic", "abogad", "medic"],
  construir: ["desarroll", "ingenier", "developer", "engineer", "arquitect", "obra", "construc", "fabric", "product", "devops", "platform", "front", "back", "tecnic", "cofundador", "fundador"],
  ayudar: ["enfermer", "medic", "terapeut", "social", "educador", "orientador", "soporte", "atencion", "cuidad", "psicolog", "ong", "voluntari", "talent", "recruiter", "selecc", "clinical"],
  creatividad: ["disen", "design", "creativ", "redact", "contenido", "periodis", "fotograf", "audiovisual", "marketing", "arte", "editor", "comunicacion", "ux", "product designer"],
  organizar: ["administrativ", "coordinad", "gestor", "operacion", "planific", "logistic", "project", "office", "asistente", "secretari", "compras", "control", "sap", "contable"],
  liderar: ["director", "jefe", "jefa", "responsable", "manager", "lider", "head", "ceo", "cto", "vp", "fundador", "cofundador", "socio"],
  vender: ["comercial", "ventas", "account", "sales", "business development", "headhunter", "negoci", "agente", "compras", "inmobiliari"],
  analizar: ["analista", "datos", "data", "financier", "contable", "control", "riesgo", "auditor", "investig", "cientific", "sap", "bi "],
  ensenar: ["profesor", "docente", "formador", "maestr", "educador", "tutor", "instructor", "clinical educator", "certificacion"],
  autonomia: ["freelance", "autonom", "independiente", "por cuenta propia", "propio", "fundador", "cofundador", "remoto"],
  estabilidad: ["funcionari", "interin", "public", "administracion", "banca", "seguros"],
};

// Words a person says about what they like or dislike -> drivers. Used by the fixed script only;
// Claude rates drivers directly in the interview.
const TALK_WORDS: Record<Driver, string[]> = {
  personas: ["gente", "personas", "cliente", "atencion", "tratar", "equipo", "hablar", "people", "customer", "client", "team"],
  reto_intelectual: ["reto", "pensar", "problemas", "aprender", "complej", "resolver", "intelectual", "challeng", "problem", "learn", "solving"],
  construir: ["construir", "crear cosas", "fabricar", "montar", "programar", "hacer cosas", "build", "making things", "coding"],
  ayudar: ["ayudar", "ayude", "cuidar", "servir", "impacto", "util", "helping", "help ", "impact", "caring"],
  creatividad: ["creativ", "disenar", "crear", "arte", "escribir", "ideas", "design", "writing"],
  organizar: ["organizar", "orden", "planificar", "procesos", "gestionar", "organis", "organiz", "planning", "processes"],
  liderar: ["liderar", "dirigir", "mandar", "decidir", "equipo a cargo", "leading", "lead a team", "managing people"],
  vender: ["vender", "ventas", "negociar", "objetivos comerciales", "presion comercial", "productos que no", "selling", "negotiat", "sales target", "sales pressure"],
  analizar: ["datos", "numeros", "analizar", "excel", "cifras", "data", "numbers", "analys", "analyz", "spreadsheet"],
  ensenar: ["explicar", "ensenar", "formar", "mentor", "teaching", "explaining", "training people"],
  autonomia: ["libertad", "autonom", "por mi cuenta", "horario", "independ", "freedom", "my own", "flexib"],
  estabilidad: ["estabilidad", "seguridad", "fijo", "tranquil", "stability", "security", "stable", "calm"],
};

const has = (text: string, words: string[]) => {
  const t = ` ${normalize(text)} `;
  return words.some((w) => t.includes(w));
};

/** Drivers a job exercises, read from its title and what the company does. */
export function roleDrivers(title: string, companyKind = ""): Driver[] {
  return DRIVER_KEYS.filter((d) => has(`${title} ${companyKind}`, ROLE_WORDS[d]));
}

// "me encanta la gente; odio vender": a negative clause inside the likes answer is a dislike.
const NEGATIVE = /\b(odio|detesto|no me gusta|no soporto|me agota|me quema|me aburre|nada de|i hate|i dislike|i don't like|i do not like|i can't stand|drains me|burns me out|bores me)\b/;
const clauses = (text: string) =>
  text.split(/[.;,:!?\n]|\s(?:pero|aunque)\s/i).map((c) => normalize(c)).filter(Boolean);

/** Fallback when Claude is not there: liked clauses count +1, disliked ones -1, evidence is their words. */
export function workStyleFromTalk(likes: string, dislikes: string): WorkStyle {
  const pos: string[] = [];
  const neg: string[] = clauses(dislikes);
  for (const c of clauses(likes)) (NEGATIVE.test(c) ? neg : pos).push(c);
  const drivers: Rated<Driver>[] = [];
  for (const d of DRIVER_KEYS) {
    const n = neg.find((c) => has(c, TALK_WORDS[d]));
    const p = pos.find((c) => has(c, TALK_WORDS[d]));
    if (n) drivers.push({ key: d, score: -1, evidence: n });
    else if (p) drivers.push({ key: d, score: 1, evidence: p });
  }
  return { drivers, disciplines: [] };
}

/** Later answers win per driver or discipline. */
export function mergeWorkStyle(a: WorkStyle, b: WorkStyle): WorkStyle {
  const merge = <T>(x: Rated<T>[], y: Rated<T>[]) => {
    const m = new Map<string, Rated<T>>();
    for (const r of [...x, ...y]) m.set(normalize(String(r.key)), r);
    return [...m.values()];
  };
  return { drivers: merge(a.drivers, b.drivers), disciplines: merge(a.disciplines, b.disciplines) };
}

export type Fit = { score: number; why: { text: string; title: string }[] };

/**
 * How well one job fits a work style: sum of the person's ratings for the drivers the job
 * exercises, plus their ratings for disciplines the job names. Each term says why.
 */
export function jobFit(ws: WorkStyle | undefined, title: string, companyKind = "", area = ""): Fit {
  if (!ws) return { score: 0, why: [] };
  const why: Fit["why"] = [];
  let score = 0;
  const tags = new Set(roleDrivers(title, companyKind));
  for (const r of ws.drivers) {
    if (!tags.has(r.key)) continue;
    score += r.score;
    why.push({ text: `${DRIVERS[r.key]}: ${r.score > 0 ? "you like it" : "you don't like it"}`, title });
  }
  for (const r of ws.disciplines) {
    if (overlap(r.key, `${title} ${companyKind} ${area}`) < 0.5) continue;
    score += r.score;
    why.push({ text: `${r.key}: ${r.score > 0 ? "you like it" : "you don't like it"}`, title });
  }
  return { score, why };
}
