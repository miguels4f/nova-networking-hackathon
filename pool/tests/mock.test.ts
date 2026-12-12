import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allCompleteness } from "../src/completeness";
import { all, get } from "../src/db";
import { importRows } from "../src/import";
import { poolMentors } from "../src/mentors";
import { generateMock, TEAM_FILE } from "../src/mock";
import { kitExists, kitRows, KIT_DIR } from "../src/sources/kit";
import { availableMappings, readMapping } from "../src/sources/table";
import { memdb, tmpDir, HAS_DB, dbIt } from "./helpers";

async function ingestMock(root: string) {
  const db = await memdb();
  if (fs.existsSync(path.join(root, "data", "kit_hackathon_networking"))) await importRows(db, kitRows(path.join(root, "data", "kit_hackathon_networking", "json")));
  const { available, missing } = availableMappings(root);
  expect(missing).toEqual([]);
  for (const m of available) await importRows(db, readMapping(m, root).rows, [m.community]);
  return db;
}

describe("generateMock", () => {
  it("is deterministic, uses example.com only and never overwrites team.csv", () => {
    const a = tmpDir();
    const b = tmpDir();
    generateMock(a, 42);
    generateMock(b, 42);
    const read = (root: string, f: string) => fs.readFileSync(path.join(root, "data", "communities", f), "utf8");
    expect(read(a, "universidad-ejemplo-alumni.csv")).toBe(read(b, "universidad-ejemplo-alumni.csv"));
    const c = tmpDir();
    generateMock(c, 7);
    expect(read(c, "universidad-ejemplo-alumni.csv")).not.toBe(read(a, "universidad-ejemplo-alumni.csv"));
    for (const f of ["universidad-ejemplo-alumni.csv", "colegio-ejemplo.csv"]) {
      const emails = read(a, f).match(/[^\s,"]+@[^\s,"]+/g) ?? [];
      expect(emails.length).toBeGreaterThan(5);
      expect(emails.every((e) => e.endsWith("@example.com"))).toBe(true);
    }
    expect(read(a, "team.csv").trim().split("\n")).toHaveLength(1);
    expect(read(a, "team.csv")).toContain("trayectoria"); // the teammate can give a full trajectory
    fs.writeFileSync(path.join(a, TEAM_FILE), "id,nombre\nT1,Teammate\n");
    expect(generateMock(a, 42)).toMatchObject({ kept: [TEAM_FILE] });
    expect(read(a, "team.csv")).toContain("Teammate");
  });

  dbIt("the teammate's team.csv can carry a full trajectory, so the mentor shows for title and area origins", async () => {
    const root = tmpDir();
    generateMock(root, 42);
    const stages = JSON.stringify([
      { title: "Analista", area: "Finanzas y seguros", from: "2018-09", to: "2021-02" },
      { title: "Ingeniero de estructuras", area: "Industria y energía", from: "2021-03", to: null },
    ]);
    fs.writeFileSync(
      path.join(root, "data", "communities", "team.csv"),
      `id,nombre,email,telefono,ciudad,titulacion,puesto_actual,tipo_empresa,area_actual,desde,trayectoria\nT1,Teammate,t@example.com,,Madrid,Grado en Ingenieria,Ingeniero,Empresa de defensa,Industria y energía,2021-03,"${stages.replaceAll('"', '""')}"\n`,
    );
    const db = await ingestMock(root);
    const t = (await poolMentors(db)).find((m) => m.stages.some((s) => s.title === "Ingeniero de estructuras"))!;
    expect(t.stages.map((s) => s.title)).toEqual(["Analista", "Ingeniero de estructuras"]);
  });

  dbIt("writes new alumni (level C), demo-path alumni (complete) and colegiados (level C, no phone column)", async () => {
    const root = tmpDir();
    generateMock(root);
    const db = await ingestMock(root);
    const comps = await allCompleteness(db);
    expect(comps).toHaveLength(8 + 8 + 10); // no kit in this root: no overlay rows
    expect((await get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM pool_membership WHERE community_id = 'colegio-ejemplo'"))!.n).toBe(10);
    expect(comps.filter((c) => c.level === "C")).toHaveLength(18);
    expect((await get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM pool_contact WHERE kind = 'phone'"))!.n).toBe(0);
    const mentors = await poolMentors(db);
    expect(mentors).toHaveLength(8);
    expect(mentors.every((m) => m.stages.every((s) => s.area && s.sector && s.from) && m.stages.at(-1)!.to === null)).toBe(true);
    const fde = mentors.filter((m) => m.stages.at(-1)!.title === "Forward Deployed Engineer");
    expect(fde).toHaveLength(3);
    expect(fde.every((m) => m.stages.at(-1)!.from >= "2023-12" && m.stages.at(-1)!.from <= "2025-12")).toBe(true);
    expect(new Set(mentors.flatMap((m) => m.stages.map((s) => s.sector)))).toEqual(
      new Set(["Datos e IA", "Consultoría tecnológica", "Software y producto", "Consultoría estratégica", "Industria manufacturera", "Aeroespacial", "Motorsport", "Defensa", "Automoción"]),
    );
    const newAlumni = await all<{ title: string }>(db, "SELECT title FROM pool_stage WHERE source = 'community:universidad-ejemplo' AND from_ym IS NULL");
    expect(newAlumni.map((s) => s.title)).toContain("Forward Deployed Engineer");
    expect(newAlumni.map((s) => s.title)).toContain("Ingeniera de aerodinámica en una escudería de Fórmula 1");
  });

  it.skipIf(!kitExists() || !HAS_DB)("overlays about 20 kit people with the university, an example.com email and their first degree", async () => {
    const root = tmpDir();
    const kit = path.join(root, "data", "kit_hackathon_networking", "json");
    fs.mkdirSync(kit, { recursive: true });
    for (const f of ["respuestas.json", "historial_laboral.json"]) fs.copyFileSync(path.join(KIT_DIR, f), path.join(kit, f));
    generateMock(root);
    const db = await ingestMock(root);
    expect((await get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM pool_person"))!.n).toBe(200 + 8 + 8 + 10);
    const overlaid = await all<{ person_id: string }>(db, "SELECT person_id FROM pool_source_record WHERE source = 'community:universidad-ejemplo' AND person_id IN (SELECT person_id FROM pool_source_record WHERE source = 'kit')");
    expect(overlaid).toHaveLength(20);
    const id = overlaid[0].person_id;
    expect(await get(db, "SELECT university FROM pool_education WHERE person_id = ? AND source = 'community:universidad-ejemplo'", id)).toMatchObject({ university: "Universidad Ejemplo" });
    expect((await get<{ value: string }>(db, "SELECT value FROM pool_contact WHERE person_id = ?", id))!.value).toMatch(/@example\.com$/);
    const end = (await get<{ end_year: number }>(db, "SELECT end_year FROM pool_education WHERE person_id = ? AND source = 'community:universidad-ejemplo'", id))!.end_year;
    const firstJob = (await get<{ from_ym: string }>(db, "SELECT from_ym FROM pool_stage WHERE person_id = ? AND source = 'kit' AND ord = 1", id))!.from_ym;
    expect(end).toBe(Number(firstJob.slice(0, 4)) - 1);
  });
});
