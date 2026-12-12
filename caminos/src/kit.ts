import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Mentor, Seeker } from "./types";

// Adapter: the organisers' kit (200 synthetic survey respondents, data/kit_hackathon_networking)
// -> Mentor[]. The kit is git-ignored: unzip resources/kit_hackathon_networking.zip into data/.
// In the kit, everyone can mentor on something (P22), so all 200 are in the pool.

const here = path.dirname(fileURLToPath(import.meta.url));
export const KIT_DIR =
  process.env.KIT_DIR ?? path.resolve(here, "../../data/kit_hackathon_networking/json");

type Row = Record<string, string | number | null>;
const s = (v: unknown) => (v == null ? "" : String(v));

function read(file: string): Row[] {
  try {
    return JSON.parse(fs.readFileSync(path.join(KIT_DIR, file), "utf8"));
  } catch {
    throw new Error(
      `Kit not found in ${KIT_DIR}. Unzip resources/kit_hackathon_networking.zip into data/ (see data/README.md).`,
    );
  }
}

let cache: { answers: Row[]; mentors: Mentor[] } | null = null;

function load() {
  if (cache) return cache;
  const answers = read("respuestas.json");
  const stages = read("historial_laboral.json");
  const byPerson = new Map<string, Row[]>();
  for (const st of stages) byPerson.set(s(st.persona_id), [...(byPerson.get(s(st.persona_id)) ?? []), st]);

  const mentors: Mentor[] = answers.map((a) => ({
    id: s(a.id),
    source: "kit",
    education: s(a.formacion),
    city: s(a.ciudad),
    canHelpWith: s(a.p22_tema_mentoria),
    story: [s(a.trayectoria), s(a.cambios_recientes)].filter(Boolean).join(" "),
    answersWhen: s(a.p25_que_te_hace_contestar),
    inboundPerMonth: s(a.p24_mensajes_mes),
    stages: (byPerson.get(s(a.id)) ?? [])
      .sort((x, y) => Number(x.orden) - Number(y.orden))
      .map((st) => ({
        title: s(st.puesto),
        area: s(st.area),
        companyKind: s(st.descripcion),
        city: s(st.ciudad),
        from: s(st.inicio),
        // The kit writes "Sí" with an accent for the current job.
        to: st.actual === "Sí" ? null : s(st.fin) || null,
      })),
  }));
  cache = { answers, mentors };
  return cache;
}

export const kitMentors = (): Mentor[] => load().mentors;

/**
 * A kit respondent as a seeker, for demos and tests: today's job is their origin.
 * The kit has no universities, so education is the degree only.
 */
export function kitSeeker(id: string, extra: Partial<Seeker> = {}): Seeker {
  const m = load().mentors.find((x) => x.id === id);
  if (!m) throw new Error(`${id} is not in the kit`);
  const cur = m.stages.find((st) => st.to === null) ?? m.stages[m.stages.length - 1];
  return {
    origin: { title: cur?.title, area: cur?.area, education: m.education },
    city: m.city,
    excludeIds: [id],
    ...extra,
  };
}

/** Fields of a kit respondent a demo may show: fictitious first name and survey answers. */
export function kitProfile(id: string) {
  const a = load().answers.find((x) => x.id === id);
  if (!a) throw new Error(`${id} is not in the kit`);
  return {
    id,
    firstName: s(a.nombre_ficticio).split(" ")[0],
    role: s(a.rol_actual),
    challenge: s(a.p09_reto_profesional),
    wantsToMeet: s(a.p11_conexiones_que_buscas),
  };
}
