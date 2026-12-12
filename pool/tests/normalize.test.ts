import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { get, all } from "../src/db";
import { importRows } from "../src/import";
import { normalizeEducation, normalizeStore } from "../src/normalize";
import { memdb, mentorRow, dbDescribe } from "./helpers";

const askJson = vi.mocked(claude.askJson);
const hasKey = vi.mocked(claude.hasKey);

beforeEach(() => vi.clearAllMocks());

dbDescribe("normalizeStore", () => {
  it("without Claude writes nothing", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: [{ title: "Consultor", from: "2020-01", to: null }] })]);
    expect(await normalizeStore(db, { useClaude: false })).toEqual({ stages: 0, degrees: 0, failed: 0, skipped: 0 });
    expect(askJson).not.toHaveBeenCalled();
    expect(await get(db, "SELECT area FROM pool_stage")).toMatchObject({ area: null });
  });

  it("fills missing areas, sector, role and degrees in batches of 50 distinct strings, never overriding a valid area", async () => {
    const db = await memdb();
    const rows = Array.from({ length: 60 }, (_, i) =>
      mentorRow(`P${i}`, { emails: [], education: [{ degree: `iMAT ${i % 2}` }], stages: [{ title: `Puesto ${i}`, from: "2020-01", to: null }] }),
    );
    await importRows(db, [...rows, mentorRow("K", { emails: [], stages: [{ title: "Medico", area: "Salud", from: "2020-01", to: null }] })]);

    askJson.mockImplementation(async (_kind, system, payload) => {
      const items = (payload as { items: { id: number; title?: string; area?: string; text?: string }[] }).items;
      if (/titulaciones/.test(system)) {
        return { items: items.map((x) => ({ id: x.id, degree: "Grado en Ingeniería Matemática e Inteligencia Artificial", field: "Matemáticas e IA", university: "" })) };
      }
      return { items: items.map((x) => ({ id: x.id, area: "Tecnología", sector: x.area ? "Salud y farma" : "Datos e IA", roleFamily: "rol" })) };
    });

    const result = await normalizeStore(db, { useClaude: true });
    const stageCalls = askJson.mock.calls.filter((c) => /puestos/.test(c[1]));
    expect(stageCalls.map((c) => (c[2] as { items: unknown[] }).items.length)).toEqual([50, 11]); // 61 distinct, batches of 50
    expect(askJson.mock.calls.every((c) => c[0] === "bulk")).toBe(true);
    expect(result).toEqual({ stages: 61, degrees: 3, failed: 0, skipped: 0 });
    expect(await get(db, "SELECT area, sector FROM pool_stage WHERE title = 'Medico'")).toMatchObject({ area: "Salud", sector: "Salud y farma" });
    expect(await get(db, "SELECT area, sector, role_family FROM pool_stage WHERE title = 'Puesto 3'")).toMatchObject({ area: "Tecnología", sector: "Datos e IA", role_family: "rol" });
    expect(await all(db, "SELECT DISTINCT degree FROM pool_education")).toHaveLength(1);
  });

  it("sends no name, email, phone or company", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { name: "Secret Name", phones: ["600111222"], stages: [{ title: "Consultor", company: "Acme Corp", companyKind: "Consultora", from: "2020-01", to: null }] })]);
    askJson.mockResolvedValue({ items: [] });
    await normalizeStore(db, { useClaude: true });
    expect(JSON.stringify(askJson.mock.calls)).not.toMatch(/Secret|Acme|@|600111222/);
    expect(JSON.stringify(askJson.mock.calls)).toContain("Consultora");
  });

  it("removes the employer from a title before it goes to Claude", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { stages: [{ title: "Ingeniero de sistemas en Indra", company: "Indra", from: "2020-01", to: null }] }),
      mentorRow("B", { stages: [{ title: "Software Engineer at Zürich Insurance", company: "ZURICH insurance", from: "2020-01", to: null }] }),
    ]);
    askJson.mockResolvedValue({ items: [] });
    await normalizeStore(db, { useClaude: true });
    const sent = JSON.stringify(askJson.mock.calls);
    expect(sent).not.toMatch(/Indra|Zürich|Zurich/i);
    expect(sent).toContain("Ingeniero de sistemas");
    expect(sent).toContain("Software Engineer");
  });

  it("one title that looks like a phone number is skipped, the rest of the batch still goes", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { emails: [], stages: [{ title: "Técnico 112 024 680 emergencias", from: "2020-01", to: null }] }),
      mentorRow("B", { emails: [], stages: [{ title: "Consultor", from: "2020-01", to: null }] }),
    ]);
    askJson.mockImplementation(async (_k, system, payload) => {
      const items = (payload as { items: { id: number }[] }).items;
      return /titulaciones/.test(system)
        ? { items: [] }
        : { items: items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Datos e IA", roleFamily: "rol" })) };
    });
    const r = await normalizeStore(db, { useClaude: true });
    expect(r).toMatchObject({ stages: 1, failed: 0, skipped: 1 });
    expect(await get(db, "SELECT area FROM pool_stage WHERE title = 'Consultor'")).toMatchObject({ area: "Tecnología" });
  });

  it("a failed batch is counted, not thrown", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: [{ title: "Consultor", from: "2020-01", to: null }] })]);
    askJson.mockRejectedValue(new Error("down"));
    const r = await normalizeStore(db, { useClaude: true });
    expect(r.failed).toBeGreaterThan(0);
    expect(r.stages).toBe(0);
  });
});

describe("normalizeEducation", () => {
  it("returns the text when there is no key or the call fails", async () => {
    hasKey.mockReturnValue(false);
    expect(await normalizeEducation("iMAT")).toBe("iMAT");
    hasKey.mockReturnValue(true);
    askJson.mockRejectedValueOnce(new Error("down"));
    expect(await normalizeEducation("iMAT")).toBe("iMAT");
  });

  it("returns the canonical degree with a key", async () => {
    hasKey.mockReturnValue(true);
    askJson.mockResolvedValueOnce({ items: [{ id: 0, degree: "Grado en Ingeniería Matemática e Inteligencia Artificial", field: "", university: "" }] });
    expect(await normalizeEducation("iMAT")).toBe("Grado en Ingeniería Matemática e Inteligencia Artificial");
  });

});

dbDescribe("normalizeStore: seniority and one-person scope", () => {
  it("stores an unknown seniority as Desconocido so the stage is not sent again, and never exports it", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { emails: [], stages: [{ title: "Algo raro", area: "Tecnología", from: "2020-01", to: null }] })]);
    askJson.mockImplementation(async (_k, system, payload) => {
      const items = (payload as { items: { id: number }[] }).items;
      if (/titulaciones/.test(system)) return { items: items.map((x) => ({ id: x.id, degree: "Grado", field: "Campo", university: "" })) };
      return { items: items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Otro", roleFamily: "rol", seniority: "Desconocido" })) };
    });
    await normalizeStore(db, { useClaude: true });
    expect(await get(db, "SELECT seniority FROM pool_stage")).toMatchObject({ seniority: "Desconocido" });
    askJson.mockClear();
    await normalizeStore(db, { useClaude: true });
    expect(askJson.mock.calls.filter((c) => !/titulaciones/.test(c[1]))).toHaveLength(0); // no stage is sent again
    const { poolMentors } = await import("../src/mentors");
    const ms = await poolMentors(db);
    expect(ms.flatMap((m) => m.stages).some((st) => "seniority" in st)).toBe(false);
  });

  it("can be limited to one person", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { emails: [], stages: [{ title: "Puesto A", from: "2020-01", to: null }] }),
      mentorRow("B", { emails: [], stages: [{ title: "Puesto B", from: "2020-01", to: null }] }),
    ]);
    askJson.mockImplementation(async (_k, system, payload) => {
      const items = (payload as { items: { id: number }[] }).items;
      if (/titulaciones/.test(system)) return { items: items.map((x) => ({ id: x.id, degree: "Grado", field: "Campo", university: "" })) };
      return { items: items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Otro", roleFamily: "rol", seniority: "Junior" })) };
    });
    const a = await get<{ person_id: string }>(db, "SELECT person_id FROM pool_stage WHERE title = 'Puesto A'");
    await normalizeStore(db, { useClaude: true, personId: a!.person_id });
    expect(await get(db, "SELECT area FROM pool_stage WHERE title = 'Puesto A'")).toMatchObject({ area: "Tecnología" });
    expect(await get(db, "SELECT area FROM pool_stage WHERE title = 'Puesto B'")).toMatchObject({ area: null });
  });
});
