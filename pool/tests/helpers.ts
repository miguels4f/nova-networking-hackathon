import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mysql from "mysql2/promise";
import { afterAll, describe, it } from "vitest";
import { openDb, type Db } from "../src/db";
import { confirmB } from "../src/onboarding";
import type { ImportRow } from "../src/types";
import { TEST_BASE, adminOptions, mysqlAnswers } from "./mysql";

// DB tests run against a throw-away MySQL database, one per test file, created on POOL_TEST_DATABASE_URL
// (default: the local Docker one, `npm run db:local`) and dropped when the file is done. When no MySQL
// answers, the DB suites are skipped (tests/global-setup.ts prints the notice) so `npm run build` still passes without Docker.

const BASE = TEST_BASE;

export const HAS_DB = await mysqlAnswers();

/** describe / it that run only when a MySQL answers. */
export const dbDescribe = describe.skipIf(!HAS_DB);
export const dbIt = it.skipIf(!HAS_DB);

// Children before parents, so DELETE never meets a foreign key.
const TABLES = ["event", "meeting", "request", "suppression", "enrichment", "mentor_profile", "membership", "stage", "education", "contact", "source_record", "community", "person", "cache", "meta"];

let shared: { db: Db; name: string } | undefined;

/** The file's database, emptied: every test starts from an empty store (one store per test, never two at once). */
export async function memdb(): Promise<Db> {
  if (!shared) {
    const name = `pool_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
    const admin = await mysql.createConnection(adminOptions());
    await admin.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`);
    await admin.end();
    shared = { db: await openDb(`${BASE}/${name}`), name };
    return shared.db;
  }
  for (const t of TABLES) await shared.db.run(`DELETE FROM pool_${t}`);
  shared.db.memo.clear();
  return shared.db;
}

/** A second, independent database (the migration test builds an old-shaped one by hand). Dropped after the file. */
export async function freshDatabase(): Promise<string> {
  const name = `pool_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = await mysql.createConnection(adminOptions());
  await admin.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`);
  await admin.end();
  extra.push(name);
  return `${BASE}/${name}`;
}
const extra: string[] = [];

afterAll(async () => {
  if (!shared && !extra.length) return;
  await shared?.db.close();
  const admin = await mysql.createConnection(adminOptions());
  for (const name of [...(shared ? [shared.name] : []), ...extra]) await admin.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await admin.end();
});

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
export async function onboard(db: Db, name: string, over: Partial<typeof answers> = {}): Promise<string> {
  const id = (await db.get<{ id: string }>("SELECT id FROM pool_person WHERE name = ?", name))!.id;
  await confirmB(db, id, { ...answers, ...over });
  return id;
}
