import { describe, expect, it } from "vitest";
import { completeness } from "../src/completeness";
import { get } from "../src/db";
import { importRows } from "../src/import";
import { bPage, confirmB } from "../src/onboarding";
import { optOut } from "../src/suppression";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES } from "../src/types";
import { answers, memdb, mentorRow, dbDescribe } from "./helpers";

async function setup(over = {}) {
  const db = await memdb();
  await importRows(db, [mentorRow("A", over)]);
  return { db, id: (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id };
}

dbDescribe("level B page", () => {
  it("shows what we know, prefilled answers and the choices", async () => {
    const { db, id } = await setup({ mentor: { topic: "Datos", helpTypes: ["Dar trabajo o encargos"] } });
    const page = await bPage(db, id);
    expect(page.known.city).toBe("Madrid");
    expect(page.known.education).toEqual(["Grado en Ingenieria Industrial (Universidad Ejemplo)"]);
    expect(page.known.stages.map((s) => s.title)).toEqual(["Analista", "Consultor"]);
    expect(page.known.stages[1].to).toBeNull();
    expect(page.prefill).toEqual({ helpTypes: ["Dar trabajo o encargos"], topic: "Datos", callsPerMonth: null, audience: [] });
    expect(page.choices).toEqual({ HELP_TYPES, CALLS_PER_MONTH, AUDIENCES });
  });

  it("confirmB moves B to ready, as the mentor's own answers with consent", async () => {
    const { db, id } = await setup();
    expect((await completeness(db, id)).level).toBe("B");
    await confirmB(db, id, answers);
    expect(await completeness(db, id)).toMatchObject({ level: "ready", missing: [] });
    expect(await get(db, "SELECT legal_basis FROM pool_source_record WHERE source = 'mentor'")).toMatchObject({ legal_basis: "consent" });
    expect(await get(db, "SELECT type FROM pool_event WHERE type = 'confirmed'")).toBeTruthy();
  });

  it("validates against the constants", async () => {
    const { db, id } = await setup();
    await expect(confirmB(db, id, { ...answers, helpTypes: ["Cualquier cosa"] })).rejects.toThrow(/helpTypes/);
    await expect(confirmB(db, id, { ...answers, callsPerMonth: 4 })).rejects.toThrow(/callsPerMonth/);
    await expect(confirmB(db, id, { ...answers, audience: [] })).rejects.toThrow(/audience/);
    await expect(confirmB(db, id, { ...answers, audience: ["nobody"] })).rejects.toThrow(/audience/);
    await expect(confirmB(db, id, { ...answers, helpTypes: [], topic: " " })).rejects.toThrow(/help type or a topic/);
    expect((await completeness(db, id)).level).toBe("B");
  });

  it("0 calls (paused) is a valid answer, and an opted-out person cannot confirm", async () => {
    const { db, id } = await setup();
    await confirmB(db, id, { ...answers, callsPerMonth: 0 });
    expect((await completeness(db, id)).level).toBe("ready");
    await optOut(db, { personId: id }, "manual");
    await expect(confirmB(db, id, answers)).rejects.toThrow(/opted out/);
  });
});
