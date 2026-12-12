import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { all } from "../src/db";
import { importRows } from "../src/import";
import { NOVA_COMMUNITY, novaRows } from "../src/sources/nova";
import { novaCsvExists, novaCsvRows, parseEducations, parseExperiences } from "../src/sources/novaCsv";
import { dbDescribe, dbIt, memdb, tmpDir } from "./helpers";

// Synthetic people only (tests/fixtures/nova-profiles.csv). The 40 columns are the real export's; every
// column the pool must not keep carries a "Dropped" or example.invalid marker.

const FIXTURES = path.join(__dirname, "fixtures");

/** A data folder like data/nova: the CSV and, optionally, the JSON fixture in a search-<id> folder. */
function novaDir(withJson = false): string {
  const dir = tmpDir();
  fs.copyFileSync(path.join(FIXTURES, "nova-profiles.csv"), path.join(dir, "nova_profiles.csv"));
  if (withJson) {
    fs.mkdirSync(path.join(dir, "search-3908"));
    fs.copyFileSync(path.join(FIXTURES, "nova-bundle-full.json"), path.join(dir, "search-3908", "nova-bundle-full.json"));
  }
  return dir;
}

describe("nova csv: the two text columns", () => {
  it("reads several experiences, an open-ended one, an optional location and a description with ; and @", () => {
    const e = parseExperiences(
      "A @ B (2020-01-present) Madrid, Spain :: Does x; y @ z.; C @ D (2018-05-2019-12) :: Notes; E @ F (2015-01-2016-02) Lisbon",
    );
    expect(e).toEqual([
      { title: "A", company: "B", location: "Madrid, Spain", start: "2020-01", end: "" },
      { title: "C", company: "D", location: "", start: "2018-05", end: "2019-12" },
      { title: "E", company: "F", location: "Lisbon", start: "2015-01", end: "2016-02" },
    ]);
  });

  it("an empty cell has no entries", () => {
    expect(parseExperiences("")).toEqual([]);
    expect(parseEducations("")).toEqual([]);
  });

  it("reads educations with full, open-ended, start-less and missing dates", () => {
    expect(parseEducations("A @ S1 (2010-09-2014-06); B (x) @ S2 (2015-09-); C @ S3 (-2020-06); D @ S4")).toEqual([
      { degree: "A", school: "S1", start: "2010-09", end: "2014-06" },
      { degree: "B (x)", school: "S2", start: "2015-09", end: "" },
      { degree: "C", school: "S3", start: "", end: "2020-06" },
      { degree: "D", school: "S4", start: "", end: "" },
    ]);
  });

  it("a ; inside a degree stays with its entry; an empty degree stays empty", () => {
    expect(parseEducations("Part one; part two @ S1; ? @ S2 (2010-09-2011-06)")).toEqual([
      { degree: "Part one; part two", school: "S1", start: "", end: "" },
      { degree: "", school: "S2", start: "2010-09", end: "2011-06" },
    ]);
  });
});

describe("nova csv: rows", () => {
  const dir = novaDir();
  const result = novaCsvRows(dir);
  const byId = (id: string) => result.rows.find((r) => r.sourceKey === id)!;

  it("finds the file by name and counts what it skips", () => {
    expect(novaCsvExists(dir)).toBe(true);
    expect(novaCsvExists(tmpDir())).toBe(false);
    expect(novaCsvRows(tmpDir()).rows).toEqual([]);
    expect(result.read).toBe(5);
    expect(result.rows.map((r) => r.sourceKey)).toEqual(["anon-test-0001", "anon-csv-0002", "anon-csv-0003"]);
    expect(result.skipped).toEqual({ noId: 1, duplicateId: 1 });
    expect([result.noStages, result.noEducation]).toEqual([1, 1]);
  });

  it("gives the JSON reader's shape: source, legal basis, key, city, no contacts", () => {
    expect(byId("anon-test-0001")).toMatchObject({ source: "nova", legalBasis: "legitimate_interest", name: "Lucia Ejemplo Prueba", city: "Madrid", emails: [], membership: { community: NOVA_COMMUNITY.id, kind: "participant" } });
    expect(byId("anon-test-0001").phones).toBeUndefined();
    expect(byId("anon-csv-0003").city).toBe("Sevilla");
  });

  it("orders stages oldest first; present = current; a missing location takes the profile city; a ; or @ in a description is not an entry", () => {
    expect(byId("anon-test-0001").stages!.map((s) => [s.title, s.company, s.city, s.from, s.to, s.current])).toEqual([
      ["Data Analyst", "Empresa Ficticia Dos", "Barcelona", "2019-09", "2022-06", false],
      ["Data Scientist", "Empresa Ficticia Tres", "Lisbon", "2022-07", "2024-01", false],
      ["Head of Data", "Empresa Ficticia Uno", "Madrid", "2024-02", null, true],
      ["Advisor", "Fundacion Inventada", "Madrid", "2025-01", null, true],
    ]);
    expect(byId("anon-csv-0002").stages).toHaveLength(1); // an empty description after " ::"
  });

  it("education: secondary school and empty degrees dropped, duplicate kept once, open or missing dates tolerated", () => {
    expect(byId("anon-test-0001").education).toEqual([
      { degree: "Grado en Matematicas", university: "Universidad Inventada de Madrid", endYear: 2019 },
      { degree: "Master en Analitica (Big Data)", university: "Escuela Imaginaria de Negocios", endYear: undefined },
      { degree: "Curso Libre", university: "Academia Sin Fecha", endYear: undefined },
      { degree: "Doctorado Inventado", university: "Instituto Falso", endYear: 2025 },
    ]);
    expect(byId("anon-csv-0002").education).toBeUndefined(); // empty column
    expect(byId("anon-csv-0003").education).toEqual([{ degree: "Grado en Derecho", university: "Universidad Ficticia del Sur", endYear: 2015 }]);
    expect(byId("anon-csv-0003").stages).toBeUndefined();
  });

  it("minimisation: nothing outside id, name, location, experiences and educations is in the rows", () => {
    const text = JSON.stringify(result.rows);
    for (const dropped of ["dropped", "example.invalid", "linkedin", "111", "222", "EUR", "97"]) expect(text.toLowerCase()).not.toContain(dropped.toLowerCase());
    expect(Object.keys(byId("anon-test-0001").raw as object).sort()).toEqual(["educations", "experiences", "format", "fullName", "location", "profileId"]);
  });
});

describe("POOL_DATA_DIR", () => {
  it("moves the Nova folder; unset keeps data/ at the repo root", async () => {
    const dir = tmpDir();
    vi.stubEnv("POOL_DATA_DIR", dir);
    vi.resetModules();
    expect((await import("../src/db")).DATA_DIR).toBe(path.resolve(dir));
    vi.unstubAllEnvs();
    vi.resetModules();
    const { DATA_DIR, REPO_ROOT } = await import("../src/db");
    expect(DATA_DIR).toBe(path.join(REPO_ROOT, "data"));
  });
});

dbDescribe("nova csv: the store", () => {
  dbIt("a profile in both the JSON search and the CSV is one person, and the dropped columns never reach any table", async () => {
    const db = await memdb();
    const dir = novaDir(true);
    const json = await importRows(db, novaRows(dir), [NOVA_COMMUNITY]);
    expect(json).toMatchObject({ imported: 1, merged: 0 });
    const csv = await importRows(db, novaCsvRows(dir).rows, [NOVA_COMMUNITY]);
    expect(csv).toMatchObject({ imported: 2, merged: 1, conflicts: 0 }); // anon-test-0001 merged
    expect(await all(db, "SELECT id FROM pool_person")).toHaveLength(3);
    expect(await all(db, "SELECT source_key FROM pool_source_record WHERE source = 'nova' ORDER BY source_key")).toEqual([{ source_key: "anon-csv-0002" }, { source_key: "anon-csv-0003" }, { source_key: "anon-test-0001" }]);
    // The CSV's trajectory replaces the JSON's for the shared id: one set of stages, not two.
    expect(await all(db, "SELECT title FROM pool_stage s JOIN pool_source_record r ON r.person_id = s.person_id WHERE r.source_key = 'anon-test-0001' ORDER BY ord")).toEqual([
      { title: "Data Analyst" },
      { title: "Data Scientist" },
      { title: "Head of Data" },
      { title: "Advisor" },
    ]);
    const stored = JSON.stringify(await Promise.all(["person", "source_record", "stage", "education", "contact", "membership"].map((t) => all(db, `SELECT * FROM pool_${t}`)))).toLowerCase();
    for (const dropped of ["dropped", "example.invalid", "linkedin"]) expect(stored).not.toContain(dropped);
  });

  dbIt("importing the CSV twice changes nothing", async () => {
    const db = await memdb();
    const rows = novaCsvRows(novaDir()).rows;
    await importRows(db, rows, [NOVA_COMMUNITY]);
    const again = await importRows(db, rows, [NOVA_COMMUNITY]);
    expect(again).toMatchObject({ imported: 0, merged: 3 });
    expect(await all(db, "SELECT id FROM pool_person")).toHaveLength(3);
  });
});
