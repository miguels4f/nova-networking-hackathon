import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { get, openDb } from "../src/db";
import { confirmB } from "../src/onboarding";
import type { ImportRow } from "../src/types";

export const memdb = () => openDb(":memory:");

export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "pool-test-"));

/** A synthetic mentor whose matching fields are complete (level B until onboarded). */
export function mentorRow(key: string, over: Partial<ImportRow> = {}): ImportRow {
  return {
    source: "community:test",
    sourceKey: key,
    legalBasis: "synthetic",
    name: `Person ${key}`,
    emails: [`${key.toLowerCase()}@example.com`],
    city: "Madrid",
    education: [{ degree: "Grado en Ingenieria Industrial", university: "Universidad Ejemplo" }],
    stages: [
      { title: "Analista", area: "Tecnología", companyKind: "Banco", from: "2018-09", to: "2021-02" },
      { title: "Consultor", area: "Derecho y consultoría", sector: "Consultoría estratégica", companyKind: "Consultora", from: "2021-03", to: null },
    ],
    membership: { community: "test", kind: "alumnus", year: 2018 },
    ...over,
  };
}

export const answers = { helpTypes: ["Preparar entrevistas"], topic: "Pasar de datos a consultoria", callsPerMonth: 2, audience: ["anyone"] };

/** The mentor confirms the three answers on the B page. */
export function onboard(db: ReturnType<typeof memdb>, name: string, over: Partial<typeof answers> = {}): string {
  const id = get<{ id: string }>(db, "SELECT id FROM person WHERE name = ?", name)!.id;
  confirmB(db, id, { ...answers, ...over });
  return id;
}
