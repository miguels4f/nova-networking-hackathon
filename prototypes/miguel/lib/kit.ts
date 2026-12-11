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
    stages: stages
      .filter((st) => st.persona_id === kitId)
      .sort((x, y) => x.orden - y.orden)
      .map((st) => ({
        title: st.puesto,
        companyKind: st.descripcion,
        area: st.area,
        from: st.inicio,
        to: st.actual === "Si" ? "hoy" : s(st.fin),
      })),
  };
}
