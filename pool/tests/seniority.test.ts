import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { all, get } from "../src/db";
import { importRows } from "../src/import";
import { poolMentors } from "../src/mentors";
import { normalizeStore } from "../src/normalize";
import { kitExists, kitRows } from "../src/sources/kit";
import { mappingRows } from "../src/sources/table";
import { novaRows } from "../src/sources/nova";
import { SENIORITY, asSeniority, type Mapping } from "../src/types";
import { memdb, mentorRow, tmpDir } from "./helpers";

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

  it("goes on the latest-starting current stage only; past stages stay NULL", () => {
    const rows = kitRows(kitDir());
    expect(rows[0].stages!.map((s) => s.seniority)).toEqual([undefined, undefined, "Senior"]);
    expect(rows[1].stages![0].seniority).toBeUndefined(); // the kit gave none
    const db = memdb();
    importRows(db, rows);
    expect(all(db, "SELECT title, seniority FROM stage ORDER BY title")).toEqual([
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

describe("normalisation fills seniority", () => {
  it("fills NULL only and never overrides a source value", async () => {
    const db = memdb();
    importRows(db, [
      mentorRow("A", { emails: [], stages: [{ title: "Becario", area: "Tecnología", sector: "Datos e IA", from: "2018-01", to: "2019-01" }, { title: "Director de operaciones", from: "2019-02", to: null, seniority: "Director/a" }] }),
    ]);
    answerStages("Junior");
    await normalizeStore(db, { useClaude: true });
    expect(all(db, "SELECT title, seniority FROM stage ORDER BY ord")).toEqual([
      { title: "Becario", seniority: "Junior" }, // had area and sector, only seniority was missing
      { title: "Director de operaciones", seniority: "Director/a" },
    ]);
  });

  it("sends the seniority scale and asks for it in the schema", async () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "Jefe de proyecto", from: "2020-01", to: null }] })]);
    answerStages("Mánager");
    await normalizeStore(db, { useClaude: true });
    const call = askJson.mock.calls.find((c) => /puestos/.test(c[1]))!;
    expect(call[1]).toContain("Mánager");
    expect(JSON.stringify(call[3])).toContain("seniority");
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: "Mánager" });
  });

  it("lets the model say it does not know: no default Intermedio, and the stage stays empty", async () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "Responsable de cosas", from: "2020-01", to: null }] })]);
    answerStages("Desconocido");
    await normalizeStore(db, { useClaude: true });
    const call = askJson.mock.calls.find((c) => /puestos/.test(c[1]))!;
    expect(call[1]).not.toMatch(/Si el título no da pistas, Intermedio/);
    expect(call[1]).toContain("Desconocido");
    expect(JSON.stringify(call[3])).toContain("Desconocido");
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: null });
  });

  it("ignores an answer outside the scale and an answer with no seniority", async () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "X", from: "2020-01", to: null }] })]);
    answerStages("Rey");
    await normalizeStore(db, { useClaude: true });
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: null });
    answerStages(undefined);
    await normalizeStore(db, { useClaude: true });
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: null });
  });

  it("without Claude nothing is written", async () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { stages: [{ title: "Becario", from: "2020-01", to: null }] })]);
    await normalizeStore(db, { useClaude: false });
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: null });
  });

  it("a re-import keeps the inferred value while the title is unchanged", async () => {
    const db = memdb();
    const row = mentorRow("A", { emails: [], stages: [{ title: "Becario", from: "2020-01", to: null }] });
    importRows(db, [row]);
    answerStages("Junior");
    await normalizeStore(db, { useClaude: true });
    importRows(db, [row]);
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: "Junior" });
    importRows(db, [{ ...row, stages: [{ title: "Becario", from: "2020-01", to: null, seniority: "Senior" }] }]);
    expect(get(db, "SELECT seniority FROM stage")).toMatchObject({ seniority: "Senior" }); // a source value wins
  });
});

describe("export", () => {
  it("carries seniority per stage when known and omits it otherwise", () => {
    const db = memdb();
    importRows(db, [
      mentorRow("A", { stages: [{ title: "Analista", area: "Tecnología", from: "2018-01", to: "2020-01" }, { title: "Jefa", area: "Tecnología", from: "2020-02", to: null, seniority: "Mánager" }] }),
    ]);
    const [m] = poolMentors(db);
    expect(m.stages[0]).not.toHaveProperty("seniority");
    expect(m.stages[1]).toMatchObject({ seniority: "Mánager" });
  });
});

describe("migration", () => {
  it("adds the new columns to a store created before them and keeps its data", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const file = path.join(tmpDir(), "old.sqlite");
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE person (id TEXT PRIMARY KEY, name TEXT, city TEXT, country TEXT, languages TEXT, roles TEXT NOT NULL DEFAULT '["mentor"]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE stage (person_id TEXT NOT NULL, source TEXT NOT NULL, ord INTEGER NOT NULL, title TEXT NOT NULL, role_family TEXT, area TEXT, sector TEXT, company TEXT, company_kind TEXT, city TEXT, from_ym TEXT, to_ym TEXT, is_current INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (person_id, source, ord));
      CREATE TABLE enrichment (id INTEGER PRIMARY KEY, person_id TEXT NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL, missing TEXT NOT NULL, transcript TEXT NOT NULL DEFAULT '[]', started_at TEXT NOT NULL, finished_at TEXT);
      INSERT INTO person (id, created_at, updated_at) VALUES ('p_old', '2026-12-01', '2026-12-01');
      INSERT INTO stage (person_id, source, ord, title) VALUES ('p_old', 'kit', 1, 'Vieja');`);
    old.close();
    const { openDb } = await import("../src/db");
    const db = openDb(file);
    openDb(file).close(); // a second open must not fail
    expect(get(db, "SELECT title, seniority FROM stage")).toEqual({ title: "Vieja", seniority: null });
    expect(all<{ name: string }>(db, "PRAGMA table_info(enrichment)").map((c) => c.name)).toEqual(expect.arrayContaining(["scheduled_for", "booked_at"]));
    expect(get(db, "SELECT name FROM sqlite_master WHERE name = 'stage_seniority'")).toBeTruthy();
    db.close();
  });
});
