import fs from "node:fs";
import path from "node:path";
import { kitExists, kitRows } from "./sources/kit";
import type { ImportStage } from "./types";

// Synthetic community exports for demos and tests, seeded and written under data/communities/.
// Everything is invented: first names with a surname initial, emails at example.com only. The files
// match the mappings in pool/mappings/. team.csv is never overwritten: a teammate fills it in.

export const ALUMNI_FILE = "data/communities/universidad-ejemplo-alumni.csv";
export const COLEGIO_FILE = "data/communities/colegio-ejemplo.csv";
export const TEAM_FILE = "data/communities/team.csv";

const IMAT = "Grado en Ingeniería Matemática e Inteligencia Artificial (iMAT)";
const INDUSTRIAL = "Grado en Ingeniería en Tecnologías Industriales";

const ALUMNI_HEADER = ["id_alumni", "kit_id", "nombre", "email", "ciudad", "titulacion", "promocion", "puesto_actual", "tipo_empresa", "area_actual", "desde", "trayectoria"];
const COLEGIO_HEADER = ["num_colegiado", "nombre", "email", "especialidad", "alta"];
const TEAM_HEADER = ["id", "nombre", "email", "telefono", "ciudad", "titulacion", "puesto_actual", "tipo_empresa", "area_actual", "desde", "trayectoria"];

/** Small seeded PRNG (mulberry32): the same seed always writes the same files. */
function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const shuffle = <T>(xs: T[]): T[] => {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, shuffle };
}
type Rng = ReturnType<typeof prng>;

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (header: string[], rows: Record<string, string | number>[]) =>
  [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h] ?? "")).join(","))].join("\n") + "\n";

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
const email = (name: string, id: string) => `${slug(name)}.${id.toLowerCase()}@example.com`;

const FIRST_NAMES = ["Ainhoa", "Bruno", "Celia", "Dario", "Elena", "Fabio", "Gala", "Hugo", "Irene", "Joel", "Karla", "Leo", "Mara", "Nico", "Olga", "Pau", "Rita", "Saul", "Tania", "Uxia", "Vera", "Yago", "Zoe", "Aitor", "Berta", "Cesar"];
const INITIALS = "ABCDEFGHIJLMNPRSTV";
const CITIES = ["Madrid", "Barcelona", "Sevilla", "Valencia", "Bilbao", "Zaragoza", "Valladolid", "Málaga"];

function names(rng: Rng, n: number): string[] {
  return rng.shuffle(FIRST_NAMES).slice(0, n).map((f) => `${f} ${INITIALS[rng.int(0, INITIALS.length - 1)]}.`);
}

/** Overlay rows: about 20 kit people get the university, an example.com email and their first degree. */
function overlayRows(repoRoot: string, rng: Rng): Record<string, string | number>[] {
  const dir = path.join(repoRoot, "data", "kit_hackathon_networking", "json");
  if (!kitExists(dir)) return [];
  const kit = kitRows(dir).filter((r) => r.education?.length && r.stages?.[0]?.from);
  return rng.shuffle(kit).slice(0, 20).map((r, i) => ({
    id_alumni: `U${String(i + 1).padStart(3, "0")}`,
    kit_id: r.sourceKey,
    nombre: r.name ?? "",
    email: email(r.name ?? "alumno", r.sourceKey),
    ciudad: r.city ?? "",
    titulacion: r.education![0].degree,
    promocion: Number(r.stages![0].from!.slice(0, 4)) - 1,
  }));
}

const NEW_ALUMNI: { title: string; kind: string; degree: string }[] = [
  { title: "Forward Deployed Engineer", kind: "Empresa de software de IA", degree: IMAT },
  { title: "Consultor de estrategia", kind: "Consultora de estrategia", degree: IMAT },
  { title: "Ingeniera de aerodinámica en una escudería de Fórmula 1", kind: "Escudería de Fórmula 1", degree: INDUSTRIAL },
  { title: "Ingeniero de sistemas en una empresa de defensa", kind: "Empresa de defensa", degree: INDUSTRIAL },
  { title: "Analista de datos", kind: "Banco", degree: IMAT },
  { title: "Ingeniera de procesos", kind: "Fábrica de automoción", degree: INDUSTRIAL },
  { title: "Consultora tecnológica", kind: "Consultora tecnológica", degree: IMAT },
  { title: "Ingeniero de estructuras aeronáuticas", kind: "Empresa aeroespacial", degree: INDUSTRIAL },
];

/** New alumni with only a current job and no dates: level C. */
function newAlumniRows(rng: Rng, people: string[]): Record<string, string | number>[] {
  return NEW_ALUMNI.map((a, i) => {
    const id = `U${101 + i}`;
    return {
      id_alumni: id,
      nombre: people[i],
      email: email(people[i], id),
      ciudad: CITIES[rng.int(0, CITIES.length - 1)],
      titulacion: a.degree,
      promocion: rng.int(2012, 2024),
      puesto_actual: a.title,
      tipo_empresa: a.kind,
    };
  });
}

type Hop = [title: string, area: string, sector: string, kind: string, city: string, from: string];
const TECH = "Tecnología";
const CONSULT = "Derecho y consultoría";
const INDUSTRY = "Industria y energía";

/** Demo paths: stage by stage, with explicit kit areas and sectors. Arrivals at FDE: 2023-12 to 2025-12. */
const DEMO_PATHS: { degree: string; hops: Hop[] }[] = [
  { degree: IMAT, hops: [["Analista junior de datos", TECH, "Datos e IA", "Startup de datos", "Madrid", "2019-09"], ["Consultor tecnológico", CONSULT, "Consultoría tecnológica", "Consultora tecnológica", "Madrid", "2021-03"], ["Forward Deployed Engineer", TECH, "Software y producto", "Empresa de software de IA", "Madrid", "2024-02"]] },
  { degree: IMAT, hops: [["Becario de datos", TECH, "Datos e IA", "Empresa de software", "Barcelona", "2020-10"], ["Consultora tecnológica", CONSULT, "Consultoría tecnológica", "Consultora tecnológica", "Barcelona", "2021-09"], ["Forward Deployed Engineer", TECH, "Software y producto", "Empresa de software de IA", "Barcelona", "2025-04"]] },
  { degree: IMAT, hops: [["Analista de datos", TECH, "Datos e IA", "Banco", "Madrid", "2020-09"], ["Consultor tecnológico", CONSULT, "Consultoría tecnológica", "Consultora tecnológica", "Madrid", "2022-01"], ["Forward Deployed Engineer", TECH, "Datos e IA", "Empresa de IA aplicada", "Madrid", "2024-09"]] },
  { degree: IMAT, hops: [["Analista de datos", TECH, "Datos e IA", "Empresa de software", "Madrid", "2019-10"], ["Consultor de estrategia", CONSULT, "Consultoría estratégica", "Consultora de estrategia", "Madrid", "2022-01"]] },
  { degree: IMAT, hops: [["Analista de datos junior", TECH, "Datos e IA", "Startup de datos", "Valencia", "2021-09"], ["Consultora de estrategia", CONSULT, "Consultoría estratégica", "Consultora de estrategia", "Madrid", "2023-06"]] },
  { degree: INDUSTRIAL, hops: [["Ingeniera de procesos", INDUSTRY, "Industria manufacturera", "Fábrica de componentes industriales", "Zaragoza", "2017-09"], ["Ingeniera de estructuras aeronáuticas", INDUSTRY, "Aeroespacial", "Empresa aeroespacial", "Sevilla", "2019-10"], ["Ingeniera de aerodinámica", INDUSTRY, "Motorsport", "Escudería de Fórmula 1", "Londres", "2023-02"]] },
  { degree: INDUSTRIAL, hops: [["Ingeniero de integración de satélites", INDUSTRY, "Aeroespacial", "Empresa aeroespacial", "Madrid", "2016-09"], ["Ingeniero de sistemas", INDUSTRY, "Defensa", "Empresa de defensa", "Madrid", "2022-05"]] },
  { degree: INDUSTRIAL, hops: [["Ingeniero de calidad", INDUSTRY, "Automoción", "Fabricante de automóviles", "Valladolid", "2018-09"], ["Ingeniero de datos de carrera", INDUSTRY, "Motorsport", "Escudería de Fórmula 1", "Londres", "2023-08"]] },
];

const addMonths = (ym: string, k: number): string => {
  const t = Number(ym.slice(0, 4)) * 12 + (Number(ym.slice(5)) - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/** Each stage ends where the next begins; the last one is today's job (to = null). */
function trajectory(hops: Hop[], rng: Rng): ImportStage[] {
  const starts = hops.map((h, i) => (i === 0 ? h[5] : addMonths(h[5], rng.int(0, 2))));
  return hops.map(([title, area, sector, companyKind, city], i) => ({
    title, area, sector, companyKind, city, from: starts[i], to: i + 1 < hops.length ? starts[i + 1] : null,
  }));
}

function demoRows(rng: Rng, people: string[]): Record<string, string | number>[] {
  return DEMO_PATHS.map((p, i) => {
    const id = `U${201 + i}`;
    const stages = trajectory(p.hops, rng);
    return {
      id_alumni: id,
      nombre: people[i],
      email: email(people[i], id),
      ciudad: stages[stages.length - 1].city!,
      titulacion: p.degree,
      promocion: Number(stages[0].from!.slice(0, 4)),
      trayectoria: JSON.stringify(stages),
    };
  });
}

const SPECIALITIES = ["Ingeniería Industrial", "Ingeniería Aeronáutica", "Ingeniería de Telecomunicaciones", "Ingeniería Civil", "Ingeniería Informática", "Ingeniería Química"];

function colegioRows(rng: Rng, people: string[]): Record<string, string | number>[] {
  return people.map((nombre, i) => {
    const num = `COL-${String(1000 + i * 7)}`;
    return { num_colegiado: num, nombre, email: email(nombre, num), especialidad: SPECIALITIES[rng.int(0, SPECIALITIES.length - 1)], alta: rng.int(1998, 2022) };
  });
}

export type MockResult = { written: string[]; kept: string[]; rows: Record<string, number> };

function write(repoRoot: string, rel: string, content: string): void {
  const file = path.join(repoRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

export function generateMock(repoRoot: string, seed = 42): MockResult {
  const rng = prng(seed);
  const people = names(rng, 8 + 8);
  const colegiados = names(rng, 10);
  const alumni = [...overlayRows(repoRoot, rng), ...newAlumniRows(rng, people.slice(0, 8)), ...demoRows(rng, people.slice(8))];
  const colegio = colegioRows(rng, colegiados);
  write(repoRoot, ALUMNI_FILE, toCsv(ALUMNI_HEADER, alumni));
  write(repoRoot, COLEGIO_FILE, toCsv(COLEGIO_HEADER, colegio));
  const result: MockResult = { written: [ALUMNI_FILE, COLEGIO_FILE], kept: [], rows: { alumni: alumni.length, colegio: colegio.length } };
  if (fs.existsSync(path.join(repoRoot, TEAM_FILE))) result.kept.push(TEAM_FILE);
  else (write(repoRoot, TEAM_FILE, `${TEAM_HEADER.join(",")}\n`), result.written.push(TEAM_FILE));
  return result;
}

