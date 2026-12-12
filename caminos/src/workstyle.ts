import { normalize, overlap } from "./text";

// "Personalidad laboral": what energises a person at work and what drains them, at two levels:
// generic drivers (people, intellectual challenge, building things...) and disciplines (biology,
// accounting, sales...). The interview fills it; discover() and the match use it to rank
// destinations and mentors whose jobs fit. Role -> driver tagging is a keyword map on purpose:
// it is explainable, and every "fits you" line cites the job title it read.

export const DRIVERS = {
  personas: "Trato con gente",
  reto_intelectual: "Reto intelectual",
  construir: "Construir cosas",
  ayudar: "Ayudar a personas",
  creatividad: "Trabajo creativo",
  organizar: "Organizar y poner orden",
  liderar: "Liderar equipos",
  vender: "Vender y negociar",
  analizar: "Analizar datos",
  ensenar: "Enseñar y explicar",
  autonomia: "Autonomía",
  estabilidad: "Estabilidad",
} as const;
export type Driver = keyof typeof DRIVERS;
export const DRIVER_KEYS = Object.keys(DRIVERS) as Driver[];

/** -2 drains them a lot ... +2 energises them a lot. Evidence: their own words. */
export type Rated<T> = { key: T; score: -2 | -1 | 1 | 2; evidence: string };
export type WorkStyle = { drivers: Rated<Driver>[]; disciplines: Rated<string>[] };

export const emptyWorkStyle = (): WorkStyle => ({ drivers: [], disciplines: [] });

// Words in a job title or company description -> drivers that job exercises.
const ROLE_WORDS: Record<Driver, string[]> = {
  personas: ["atencion", "cliente", "comercial", "account", "recepcion", "recruiter", "talent", "seleccion", "rrhh", "community", "relaciones", "camarer", "dependient", "agente", "enfermer", "trabajador social"],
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
  personas: ["gente", "personas", "cliente", "atencion", "tratar", "equipo", "hablar"],
  reto_intelectual: ["reto", "pensar", "problemas", "aprender", "complej", "resolver", "intelectual"],
  construir: ["construir", "crear cosas", "fabricar", "montar", "programar", "hacer cosas"],
  ayudar: ["ayudar", "ayude", "cuidar", "servir", "impacto", "util"],
  creatividad: ["creativ", "disenar", "crear", "arte", "escribir", "ideas"],
  organizar: ["organizar", "orden", "planificar", "procesos", "gestionar"],
  liderar: ["liderar", "dirigir", "mandar", "decidir", "equipo a cargo"],
  vender: ["vender", "ventas", "negociar", "objetivos comerciales", "presion comercial", "productos que no"],
  analizar: ["datos", "numeros", "analizar", "excel", "cifras"],
  ensenar: ["explicar", "ensenar", "formar", "mentor"],
  autonomia: ["libertad", "autonom", "por mi cuenta", "horario", "independ"],
  estabilidad: ["estabilidad", "seguridad", "fijo", "tranquil"],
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
const NEGATIVE = /\b(odio|detesto|no me gusta|no soporto|me agota|me quema|me aburre|nada de)\b/;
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
    why.push({ text: `${DRIVERS[r.key]}: ${r.score > 0 ? "te gusta" : "no te gusta"}`, title });
  }
  for (const r of ws.disciplines) {
    if (overlap(r.key, `${title} ${companyKind} ${area}`) < 0.5) continue;
    score += r.score;
    why.push({ text: `${r.key}: ${r.score > 0 ? "te gusta" : "no te gusta"}`, title });
  }
  return { score, why };
}
