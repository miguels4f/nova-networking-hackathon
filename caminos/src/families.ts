import { normalize } from "./text";

// Job families: "same kind of job" when titles differ. A bank's personal-banking manager and an
// insurance salesman both sell financial products to clients face to face; a data scientist at
// the same bank does not share that starting point. Keyword map on purpose: explainable, and the
// family label is shown to the seeker.
export const FAMILIES = {
  comercial: {
    label: "face-to-face sales to clients",
    words: ["comercial", "ventas", "vendedor", "banca personal", "banquero", "cajer", "atencion al cliente", "account", "agente de", "asesor financiero", "asesora financiera", "oficina", "sucursal", "dependient", "teleoperador", "bdr", "sdr"],
  },
  tecnologia: {
    label: "technology",
    words: ["desarroll", "developer", "ingenier", "sre", "devops", "platform", "software", "programador", "datos", "data", "cto", "product manager", "front", "backend"],
  },
  analisis: {
    label: "financial analysis and control",
    words: ["analista", "contable", "contabilidad", "auditor", "auditoria", "private equity", "m&a", "riesgo", "cumplimiento", "kyc", "control", "tesorer", "financier"],
  },
  administracion: {
    label: "administration and management",
    words: ["administrativ", "gestora de casos", "gestor de casos", "auxiliar", "secretari", "asistente", "office", "recepcion", "back office", "operaciones"],
  },
  legal: {
    label: "legal and tax advice",
    words: ["abogad", "fiscal", "legal", "juridic", "laboralista", "notari"],
  },
  salud: { label: "health", words: ["enfermer", "medic", "fisioterap", "farmac", "celador"] },
  educacion: { label: "teaching", words: ["profesor", "docente", "maestr", "formador", "tutor", "educador"] },
} as const;
export type Family = keyof typeof FAMILIES;

/** Families a title belongs to. Words match at a word start ("cto" is not in "director"). */
export function familiesOf(title: string): Family[] {
  const t = ` ${normalize(title)} `;
  return (Object.keys(FAMILIES) as Family[]).filter((f) => FAMILIES[f].words.some((w) => t.includes(` ${normalize(w)}`)));
}

/** The family two titles share, if any (the first one of the seeker's). */
export function sharedFamily(a: string, b: string): Family | null {
  const fb = new Set(familiesOf(b));
  return familiesOf(a).find((f) => fb.has(f)) ?? null;
}
