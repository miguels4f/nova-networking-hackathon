import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import mysql from "mysql2/promise";
import { all, get, openDb, poolOptions } from "../src/db";
import { importRows } from "../src/import";
import { poolMentors } from "../src/mentors";
import { normalizeStore } from "../src/normalize";
import { kitExists, kitRows } from "../src/sources/kit";
import { mappingRows } from "../src/sources/table";
import { novaRows } from "../src/sources/nova";
import { SENIORITY, asSeniority, type Mapping } from "../src/types";
import { memdb, mentorRow, tmpDir, dbDescribe, dbIt, freshDatabase } from "./helpers";

const askJson = vi.mocked(claude.askJson);

beforeEach(() => vi.clearAllMocks());

/** A mock that answers every stage item with one seniority and the degrees with a fixed one. */
function answerStages(seniority: string | undefined) {
  askJson.mockImplementation(async (_k, system, payload) => {
    const items = (payload as { items: { id: number }[] }).items;
    if (/titulaciones/.test(system)) return { items: items.map((x) => ({ id: x.id, degree: "Grado", field: "", university: "" })) };
    return { items: items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Datos e IA", roleFamily: "rol", ...(seniority ? { seniority } : {}) })) };
  });
}

describe("seniority scale", () => {
  it("is the kit scale and matches without case or accents", () => {
    expect(SENIORITY).toEqual(["Junior", "Intermedio", "Senior", "Mánager", "Director/a", "C-level"]);
    expect(asSeniority("manager")).toBe("Mánager");
    expect(asSeniority(" SENIOR ")).toBe("Senior");
    expect(asSeniority("jefe")).toBeUndefined();
    expect(asSeniority(undefined)).toBeUndefined();
  });
});

describe("seniority from the kit", () => {
  // Two jobs held at once (the later start is the person's main current job), plus a past one.
  function kitDir(): string {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "respuestas.json"), JSON.stringify([{ id: "R1", nombre_ficticio: "K One", ciudad: "Madrid", formacion: "Grado en X", seniority: "Senior", p22_puede_ayudar: "", p24_mensajes_mes: "1-5" }, { id: "R2", seniority: "" }]));
    fs.writeFileSync(
      path.join(dir, "historial_laboral.json"),
      JSON.stringify([
        { persona_id: "R1", orden: 1, puesto: "Becario", area: "Tecnología", inicio: "2015-01", fin: "2016-01", actual: "No" },
        { persona_id: "R1", orden: 2, puesto: "Consultor", area: "Derecho y consultoría", inicio: "2020-01", fin: "", actual: "Sí" },
        { persona_id: "R1", orden: 3, puesto: "Asesor", area: "Derecho y consultoría", inicio: "2023-01", fin: "", actual: "Sí" },
        { persona_id: "R2", orden: 1, puesto: "Analista", area: "Tecnología", inicio: "2020-01", fin: "", actual: "Sí" },
      ]),
    );
    return dir;
  }

  dbIt("goes on the latest-starting current stage only; past stages stay NULL", async () => {
    const rows = kitRows(kitDir());
    expect(rows[0].stages!.map((s) => s.seniority)).toEqual([undefined, undefined, "Senior"]);
    expect(rows[1].stages![0].seniority).toBeUndefined(); // the kit gave none
    const db = await memdb();
    await importRows(db, rows);
    expect(await all(db, "SELECT title, seniority FROM pool_stage ORDER BY title")).toEqual([
      { title: "Analista", seniority: null },
      { title: "Asesor", seniority: "Senior" },
      { title: "Becario", seniority: null },
      { title: "Consultor", seniority: null },
    ]);
  });

  it.skipIf(!kitExists())("in the real kit every person with a current job gets exactly one seniority", () => {
    for (const r of kitRows()) {
      const current = r.stages!.filter((s) => s.current);
      expect(r.stages!.filter((s) => s.seniority)).toHaveLength(current.length ? 1 : 0);
      expect(current.length ? current.some((s) => s.seniority) : true).toBe(true);
    }
  });
});

describe("seniority from tables and Nova", () => {
  it("a community column currentSeniority", () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify([{ id: "1", puesto: "Jefa", nivel: "manager" }, { id: "2", puesto: "Otro", nivel: "gurú" }]));
    const mapping: Mapping = {
      community: { id: "c", kind: "other", name: "C", provides: "mentors" },
      file: "a.json",
      legalBasis: "community_agreement",
      membershipKind: "alumnus",
      columns: { key: "id", currentTitle: "puesto", currentSeniority: "nivel" },
    };
    const [a, b] = mappingRows(mapping, dir);
    expect(a.current).toMatchObject({ title: "Jefa", seniority: "Mánager" });
    expect(b.current?.seniority).toBeUndefined(); // not on the scale: left for normalisation
  });

  it("a Nova seniority or level field, per experience or on the profile", () => {
    const dir = tmpDir();
    fs.writeFileSync(
      path.join(dir, "a.json"),
      JSON.stringify([
        { id: "a", experiences: [{ title: "Old", start_date: "2018-01", end_date: "2020-01", level: "Junior" }, { title: "Now", start_date: "2020-02", is_current: true }], seniority: "Director/a" },
        { id: "b", experiences: [{ title: "Now", start_date: "2020-02", is_current: true, seniority: "C-level" }], seniority: "Senior" },
      ]),
    );
    const [a, b] = novaRows(dir);
    expect(a.stages!.map((s) => s.seniority)).toEqual(["Junior", "Director/a"]);
    expect(b.stages![0].seniority).toBe("C-level"); // the stage's own value wins over the profile's
  });
});

dbDescribe("normalisation fills seniority", () => {
  it("fills NULL only and never overrides a source value", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { emails: [], stages: [{ title: "Becario", area: "Tecnología", sector: "Datos e IA", from: "2018-01", to: "2019-01" }, { title: "Director de operaciones", from: "2019-02", to: null, seniority: "Director/a" }] }),
    ]);
    answerStages("Junior");
    await normalizeStore(db, { useClaude: true });
    expect(await all(db, "SELECT title, seniority FROM pool_stage ORDER BY ord")).toEqual([
      { title: "Becario", seniority: "Junior" }, // had area and sector, only seniority was missing
      { title: "Director de operaciones", seniority: "Director/a" },
    ]);
  });

  it("sends the seniority scale and asks for it in the schema", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "Jefe de proyecto", from: "2020-01", to: null }] })]);
    answerStages("Mánager");
    await normalizeStore(db, { useClaude: true });
    const call = askJson.mock.calls.find((c) => /puestos/.test(c[1]))!;
    expect(call[1]).toContain("Mánager");
    expect(JSON.stringify(call[3])).toContain("seniority");
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Mánager" });
  });

  it("lets the model say it does not know: no default Intermedio; stored as Desconocido so it is not asked again", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "Responsable de cosas", from: "2020-01", to: null }] })]);
    answerStages("Desconocido");
    await normalizeStore(db, { useClaude: true });
    const call = askJson.mock.calls.find((c) => /puestos/.test(c[1]))!;
    expect(call[1]).not.toMatch(/Si el título no da pistas, Intermedio/);
    expect(call[1]).toContain("Desconocido");
    expect(JSON.stringify(call[3])).toContain("Desconocido");
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Desconocido" });
  });

  it("treats an answer outside the scale, or no answer, as unknown (Desconocido), never as a level", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { emails: [], stages: [{ title: "X", from: "2020-01", to: null }] }),
    ]);
    answerStages("Rey");
    await normalizeStore(db, { useClaude: true });
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Desconocido" });
    const db2 = await memdb();
    await importRows(db2, [mentorRow("B", { emails: [], stages: [{ title: "Y", from: "2020-01", to: null }] })]);
    answerStages(undefined);
    await normalizeStore(db2, { useClaude: true });
    expect(await get(db2, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Desconocido" });
  });

  it("without Claude nothing is written", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: [{ title: "Becario", from: "2020-01", to: null }] })]);
    await normalizeStore(db, { useClaude: false });
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: null });
  });

  it("a re-import keeps the inferred value while the title is unchanged", async () => {
    const db = await memdb();
    const row = mentorRow("A", { emails: [], stages: [{ title: "Becario", from: "2020-01", to: null }] });
    await importRows(db, [row]);
    answerStages("Junior");
    await normalizeStore(db, { useClaude: true });
    await importRows(db, [row]);
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Junior" });
    await importRows(db, [{ ...row, stages: [{ title: "Becario", from: "2020-01", to: null, seniority: "Senior" }] }]);
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Senior" }); // a source value wins
  });
});

dbDescribe("export", () => {
  it("carries seniority per stage when known and omits it otherwise", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { stages: [{ title: "Analista", area: "Tecnología", from: "2018-01", to: "2020-01" }, { title: "Jefa", area: "Tecnología", from: "2020-02", to: null, seniority: "Mánager" }] }),
    ]);
    const [m] = await poolMentors(db);
    expect(m.stages[0]).not.toHaveProperty("seniority");
    expect(m.stages[1]).toMatchObject({ seniority: "Mánager" });
  });
});

dbDescribe("migration", () => {
  it("adds the new columns and indexes to a store created before them and keeps its data", async () => {
    const url = await freshDatabase();
    const old = await mysql.createConnection(poolOptions(url));
    const tail = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin";
    await old.query(`CREATE TABLE pool_person (id VARCHAR(191) NOT NULL, name TEXT, city TEXT, country TEXT, languages TEXT, roles TEXT NOT NULL DEFAULT ('["mentor"]'), created_at VARCHAR(191) NOT NULL, updated_at VARCHAR(191) NOT NULL, PRIMARY KEY (id)) ${tail}`);
    await old.query(`CREATE TABLE pool_stage (person_id VARCHAR(191) NOT NULL, source VARCHAR(191) NOT NULL, ord INT NOT NULL, title TEXT NOT NULL, role_family VARCHAR(191), area VARCHAR(191), sector VARCHAR(191), company TEXT, company_kind TEXT, city TEXT, from_ym VARCHAR(16), to_ym VARCHAR(16), is_current TINYINT NOT NULL DEFAULT 0, PRIMARY KEY (person_id, source, ord)) ${tail}`);
    await old.query(`CREATE TABLE pool_enrichment (id BIGINT NOT NULL AUTO_INCREMENT, person_id VARCHAR(191) NOT NULL, channel VARCHAR(16) NOT NULL, status VARCHAR(16) NOT NULL, missing TEXT NOT NULL, transcript MEDIUMTEXT NOT NULL DEFAULT ('[]'), started_at VARCHAR(191) NOT NULL, finished_at VARCHAR(191), PRIMARY KEY (id)) ${tail}`);
    await old.query("INSERT INTO pool_person (id, created_at, updated_at) VALUES ('p_old', '2026-12-01', '2026-12-01')");
    await old.query("INSERT INTO pool_stage (person_id, source, ord, title) VALUES ('p_old', 'kit', 1, 'Vieja')");
    await old.end();
    const db = await openDb(url);
    await (await openDb(url)).close(); // a second open must not fail
    expect(await get(db, "SELECT title, seniority FROM pool_stage")).toEqual({ title: "Vieja", seniority: null });
    const cols = await all<{ c: string }>(db, "SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'pool_enrichment'");
    expect(cols.map((x) => x.c)).toEqual(expect.arrayContaining(["scheduled_for", "booked_at"]));
    expect(await get(db, "SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'pool_stage' AND index_name = 'stage_seniority'")).toBeTruthy();
    expect(await get(db, "SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'pool_enrichment' AND index_name = 'enrichment_due'")).toBeTruthy();
    await db.close();
  });
});
