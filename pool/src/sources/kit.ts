import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../db";
import { KIT_UNIVERSAL_HELP, asSeniority, type ImportRow, type ImportStage } from "../types";

// Adapter: the organisers' kit (200 synthetic survey respondents) -> ImportRow[]. The kit is
// git-ignored: unzip resources/kit_hackathon_networking.zip into data/ (see data/README.md).

export const KIT_DIR = process.env.KIT_DIR ?? path.join(REPO_ROOT, "data", "kit_hackathon_networking", "json");

type Rec = Record<string, string | number | null>;
const s = (v: unknown) => (v == null ? "" : String(v).trim());

export const kitExists = (dir = KIT_DIR) => fs.existsSync(path.join(dir, "respuestas.json"));

function read(dir: string, file: string): Rec[] {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  } catch {
    throw new Error(`Kit not found in ${dir}. Unzip resources/kit_hackathon_networking.zip into data/ (see data/README.md).`);
  }
}

/** The kit writes "Sí" with an accent for the current job. */
function kitStage(st: Rec): ImportStage {
  const current = st.actual === "Sí";
  const to = s(st.fin);
  return {
    title: s(st.puesto),
    area: s(st.area) || undefined,
    company: s(st.empresa) || undefined,
    companyKind: s(st.descripcion) || undefined,
    city: s(st.ciudad) || undefined,
    from: s(st.inicio) || undefined,
    // null means current in ImportStage; a past job with no end date stays unknown (undefined).
    to: current ? null : to || undefined,
    current,
  };
}

/**
 * The kit gives seniority only for the current role (respuestas.seniority): it goes on the
 * latest-starting current stage (25 people hold two jobs at once), past stages stay unknown.
 */
function withSeniority(stages: ImportStage[], seniority: string | undefined): ImportStage[] {
  if (!seniority) return stages;
  let latest = -1;
  stages.forEach((st, i) => {
    if (st.current && (latest < 0 || (st.from ?? "") >= (stages[latest].from ?? ""))) latest = i;
  });
  return stages.map((st, i) => (i === latest ? { ...st, seniority } : st));
}

const list = (v: unknown) =>
  s(v)
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);

export function kitRows(dir: string = KIT_DIR): ImportRow[] {
  const answers = read(dir, "respuestas.json");
  const byPerson = new Map<string, Rec[]>();
  for (const st of read(dir, "historial_laboral.json")) {
    const id = s(st.persona_id);
    byPerson.set(id, [...(byPerson.get(id) ?? []), st]);
  }
  return answers.map((a) => ({
    source: "kit",
    sourceKey: s(a.id),
    legalBasis: "synthetic",
    name: s(a.nombre_ficticio) || undefined,
    city: s(a.ciudad) || undefined,
    languages: s(a.idioma_respuesta) ? [s(a.idioma_respuesta)] : undefined,
    education: s(a.formacion)
      .split(" + ")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((degree) => ({ degree })),
    stages: withSeniority(
      (byPerson.get(s(a.id)) ?? []).sort((x, y) => Number(x.orden) - Number(y.orden)).map(kitStage),
      asSeniority(a.seniority),
    ),
    mentor: {
      helpTypes: list(a.p22_puede_ayudar).filter((h) => h !== KIT_UNIVERSAL_HELP),
      topic: s(a.p22_tema_mentoria) || undefined,
      inboundPerMonth: s(a.p24_mensajes_mes) || undefined,
    },
    raw: a,
  }));
}
