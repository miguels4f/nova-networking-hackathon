import { describe, expect, it } from "vitest";
import { completeness } from "../src/completeness";
import { get } from "../src/db";
import { importRows } from "../src/import";
import { bPage, confirmB } from "../src/onboarding";
import { optOut } from "../src/suppression";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES } from "../src/types";
import { answers, memdb, mentorRow } from "./helpers";

function setup(over = {}) {
  const db = memdb();
  importRows(db, [mentorRow("A", over)]);
  return { db, id: get<{ id: string }>(db, "SELECT id FROM person")!.id };
}

describe("level B page", () => {
  it("shows what we know, prefilled answers and the choices", () => {
    const { db, id } = setup({ mentor: { topic: "Datos", helpTypes: ["Dar trabajo o encargos"] } });
    const page = bPage(db, id);
    expect(page.known.city).toBe("Madrid");
    expect(page.known.education).toEqual(["Grado en Ingenieria Industrial (Universidad Ejemplo)"]);
    expect(page.known.stages.map((s) => s.title)).toEqual(["Analista", "Consultor"]);
    expect(page.known.stages[1].to).toBeNull();
    expect(page.prefill).toEqual({ helpTypes: ["Dar trabajo o encargos"], topic: "Datos", callsPerMonth: null, audience: [] });
    expect(page.choices).toEqual({ HELP_TYPES, CALLS_PER_MONTH, AUDIENCES });
  });

  it("confirmB moves B to ready, as the mentor's own answers with consent", () => {
    const { db, id } = setup();
    expect(completeness(db, id).level).toBe("B");
    confirmB(db, id, answers);
    expect(completeness(db, id)).toMatchObject({ level: "ready", missing: [] });
    expect(get(db, "SELECT legal_basis FROM source_record WHERE source = 'mentor'")).toMatchObject({ legal_basis: "consent" });
    expect(get(db, "SELECT type FROM event WHERE type = 'confirmed'")).toBeTruthy();
  });

  it("validates against the constants", () => {
    const { db, id } = setup();
    expect(() => confirmB(db, id, { ...answers, helpTypes: ["Cualquier cosa"] })).toThrow(/helpTypes/);
    expect(() => confirmB(db, id, { ...answers, callsPerMonth: 4 })).toThrow(/callsPerMonth/);
    expect(() => confirmB(db, id, { ...answers, audience: [] })).toThrow(/audience/);
    expect(() => confirmB(db, id, { ...answers, audience: ["nobody"] })).toThrow(/audience/);
    expect(() => confirmB(db, id, { ...answers, helpTypes: [], topic: " " })).toThrow(/help type or a topic/);
    expect(completeness(db, id).level).toBe("B");
  });

  it("0 calls (paused) is a valid answer, and an opted-out person cannot confirm", () => {
    const { db, id } = setup();
    confirmB(db, id, { ...answers, callsPerMonth: 0 });
    expect(completeness(db, id).level).toBe("ready");
    optOut(db, { personId: id }, "manual");
    expect(() => confirmB(db, id, answers)).toThrow(/opted out/);
  });
});
