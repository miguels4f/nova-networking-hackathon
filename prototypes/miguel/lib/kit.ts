import fs from "node:fs";
import path from "node:path";
import { KIT_DIR } from "./paths";

// The organisers' kit (synthetic). Only the fields the product needs leave this module.

type Answer = Record<string, string | number | null>;
type Stage = {
  persona_id: string;
  orden: number;
  empresa: string;
  descripcion: string;
  area: string;
  ciudad: string;
  puesto: string;
  inicio: string;
  fin: string | null;
  actual: string;
};

export type Persona = {
  kitId: string;
  name: string; // fictitious name from the kit
  age: string;
  city: string;
  role: string;
  years: number;
  path: string;
  recentChanges: string;
  challenge: string; // P9
  wantsToMeet: string; // P11
  frustration: string; // P12
  idealTool: string; // P17
  canHelpWith: string; // P22
  answersWhen: string; // P25: what makes them reply
  stages: { title: string; companyKind: string; area: string; from: string; to: string }[];
};

let cache: { answers: Answer[]; stages: Stage[] } | null = null;

function load() {
  if (cache) return cache;
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(KIT_DIR, f), "utf8"));
  try {
    cache = { answers: read("respuestas.json"), stages: read("historial_laboral.json") };
  } catch {
    throw new Error(
      `Kit not found in ${KIT_DIR}. Run "npm run kit" to unzip resources/kit_hackathon_networking.zip.`,
    );
  }
  return cache;
}

const s = (v: unknown) => (v == null ? "" : String(v));

// The kit writes "Sí" with an accent. Compare in one place so no filter gets it wrong again.
const isCurrent = (st: Stage) => st.actual === "Sí";

export function getPersona(kitId: string): Persona {
  const { answers, stages } = load();
  const a = answers.find((r) => r.id === kitId);
  if (!a) throw new Error(`Persona ${kitId} is not in the kit`);
  return {
    kitId,
    name: s(a.nombre_ficticio),
    age: s(a.edad_rango),
    city: s(a.ciudad),
    role: s(a.rol_actual),
    years: Number(a.anos_experiencia_total ?? 0),
    path: s(a.trayectoria),
    recentChanges: s(a.cambios_recientes),
    challenge: s(a.p09_reto_profesional),
    wantsToMeet: s(a.p11_conexiones_que_buscas),
    frustration: s(a.p12_mayor_frustracion),
    idealTool: s(a.p17_herramienta_ideal),
    canHelpWith: s(a.p22_tema_mentoria),
    answersWhen: s(a.p25_que_te_hace_contestar),
    stages: stages
      .filter((st) => st.persona_id === kitId)
      .sort((x, y) => x.orden - y.orden)
      .map((st) => ({
        title: st.puesto,
        companyKind: st.descripcion,
        area: st.area,
        from: st.inicio,
        to: isCurrent(st) ? "hoy" : s(st.fin),
      })),
  };
}

/** One survey figure with its base, counted live from respuestas.json. */
export type Evidence = { count: number; base: number; label: string; source: string };

export function evidence(): Evidence[] {
  const { answers } = load();
  const base = answers.length;
  const has = (k: string, v: string) => answers.filter((a) => s(a[k]).split(";").map((x) => x.trim()).includes(v)).length;
  return [
    {
      count: has("p10_objetivos", "Cambiar de sector"),
      base,
      label: "quieren cambiar de sector",
      source: "P10",
    },
    { count: has("p10_objetivos", "Encontrar mentor/a"), base, label: "buscan mentor o mentora", source: "P10" },
    {
      count: answers.filter((a) => [1, 2].includes(Number(a.p14_satisfaccion_red))).length,
      base,
      label: "puntúan su red con 1 o 2 sobre 5",
      source: "P14",
    },
  ];
}

/** A kit persona who already left `area`: a past stage there and no current stage there. */
export type Leaver = {
  kitId: string;
  firstName: string; // fictitious, from the kit
  from: string; // last job title inside the area
  now: string; // current job title, empty if none
  canHelpWith: string; // P22
};

export function leaversOf(area: string): Leaver[] {
  const { answers, stages } = load();
  const byPersona = new Map<string, Stage[]>();
  for (const st of stages) byPersona.set(st.persona_id, [...(byPersona.get(st.persona_id) ?? []), st]);
  const out: Leaver[] = [];
  for (const a of answers) {
    const sts = (byPersona.get(s(a.id)) ?? []).sort((x, y) => x.orden - y.orden);
    const past = sts.filter((st) => st.area === area && !isCurrent(st));
    if (past.length === 0 || sts.some((st) => st.area === area && isCurrent(st))) continue;
    const current = sts.find(isCurrent);
    out.push({
      kitId: s(a.id),
      firstName: s(a.nombre_ficticio).split(" ")[0],
      from: past[past.length - 1].puesto,
      now: current?.puesto ?? "",
      canHelpWith: s(a.p22_tema_mentoria),
    });
  }
  return out;
}
