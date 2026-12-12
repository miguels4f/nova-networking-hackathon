import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { importRows } from "../src/import";
import { all, get } from "../src/db";
import { availableMappings, loadMapping, mappingRows, readMapping } from "../src/sources/table";
import { emailHash, isSuppressed, optOut, personOptedOut } from "../src/suppression";
import type { Mapping } from "../src/types";
import { memdb, mentorRow, tmpDir } from "./helpers";

const csv = [
  "id,nombre,email,telefono,ciudad,titulo,ano,puesto,tipo,desde,kit,tray",
  'A1,Ana B.,ana@example.com;ANA.work@example.com,600 111 222,Madrid,Grado en Fisica,2015,Consultora,Consultora,2020-03,,',
  '"A2",Beto C.,,,Sevilla,Grado en Derecho,2012,,,,R001,"[{""title"":""Abogado"",""area"":""Derecho y consultoría"",""from"":""2013-01"",""to"":null}]"',
  ",Sin clave,x@example.com,,,,,,,,,",
].join("\r\n");

const mapping: Mapping = {
  community: { id: "uni", kind: "university", name: "Uni", provides: "mentors" },
  file: "data/x.csv",
  legalBasis: "synthetic",
  membershipKind: "alumnus",
  columns: { key: "id", name: "nombre", email: "email", city: "ciudad", degree: "titulo", year: "ano", currentTitle: "puesto", currentCompanyKind: "tipo", currentFrom: "desde", linkKit: "kit", stagesJson: "tray" },
  constants: { university: "Universidad Ejemplo", languages: ["es"] },
};

function setup() {
  const root = tmpDir();
  fs.mkdirSync(path.join(root, "data"));
  fs.writeFileSync(path.join(root, "data", "x.csv"), csv);
  return root;
}

describe("mappingRows", () => {
  it("follows the mapping and counts rows without a key", () => {
    const { rows, skipped } = readMapping(mapping, setup());
    expect(skipped).toBe(1);
    expect(rows).toHaveLength(2);
    const [a, b] = rows;
    expect(a).toMatchObject({ source: "community:uni", sourceKey: "A1", legalBasis: "synthetic", city: "Madrid", languages: ["es"] });
    expect(a.emails).toEqual(["ana@example.com", "ANA.work@example.com"]);
    expect(a.education).toEqual([{ degree: "Grado en Fisica", university: "Universidad Ejemplo", endYear: 2015 }]);
    expect(a.current).toMatchObject({ title: "Consultora", companyKind: "Consultora", from: "2020-03", to: null });
    expect(a.membership).toEqual({ community: "uni", kind: "alumnus", year: 2015 });
    expect(b.linkTo).toEqual({ source: "kit", sourceKey: "R001" });
    expect(b.stages).toEqual([{ title: "Abogado", area: "Derecho y consultoría", from: "2013-01", to: null }]);
    expect(mappingRows(mapping, setup())).toHaveLength(2);
  });

  it("imports into the store, one person per key, with the community and membership", () => {
    const db = memdb();
    const counts = importRows(db, mappingRows(mapping, setup()), [mapping.community]);
    expect(counts).toEqual({ imported: 1, merged: 0, skippedOptedOut: 0, conflicts: 0, pendingLink: 1 }); // B links to a kit person who is not there yet
    const ana = get<{ id: string; city: string }>(db, "SELECT id, city FROM person WHERE name = 'Ana B.'")!;
    expect(all(db, "SELECT value FROM contact WHERE person_id = ? AND kind = 'email' ORDER BY value", ana.id)).toHaveLength(2);
    expect(all(db, "SELECT value FROM contact WHERE kind = 'phone'")).toHaveLength(0); // the telefono column is ignored: no phones from lists
    expect(get(db, "SELECT year FROM membership WHERE person_id = ?", ana.id)).toMatchObject({ year: 2015 });
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM stage WHERE person_id = ? AND is_current = 1", ana.id)!.n).toBe(1);
  });

  it("lists mappings whose file exists and reports the others as missing", () => {
    const root = setup();
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify(mapping));
    fs.writeFileSync(path.join(dir, "b.json"), JSON.stringify({ ...mapping, community: { ...mapping.community, id: "other" }, file: "data/none.csv" }));
    const { available, missing } = availableMappings(root, dir);
    expect(available.map((m) => m.community.id)).toEqual(["uni"]);
    expect(missing.map((m) => m.community.id)).toEqual(["other"]);
  });

  it("rejects a mapping without a key column", () => {
    const f = path.join(tmpDir(), "bad.json");
    fs.writeFileSync(f, JSON.stringify({ ...mapping, columns: {} }));
    expect(() => loadMapping(f)).toThrow(/columns.key/);
  });
});

describe("dedup", () => {
  it("the same email in two sources is one person", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: ["Shared@Example.com "] })]);
    const c = importRows(db, [mentorRow("B", { source: "nova", emails: ["shared@example.com"], name: "Other Name" })]);
    expect(c).toMatchObject({ imported: 0, merged: 1 });
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(1);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM source_record")!.n).toBe(2);
  });

  it("the same name with different emails is two people", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { name: "Same Name", emails: ["a@example.com"] }), mentorRow("B", { name: "Same Name", emails: ["b@example.com"] })]);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(2);
  });

  it("the same phone merges; a link column merges; the same source key updates", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: [], phones: ["+34 600 111 222"] })]);
    importRows(db, [mentorRow("B", { source: "nova", emails: [], phones: ["600111222"] })]);
    importRows(db, [mentorRow("C", { source: "kit", sourceKey: "R9", emails: [] }), mentorRow("D", { linkTo: { source: "kit", sourceKey: "R9" }, emails: [] })]);
    importRows(db, [mentorRow("A", { city: "Bilbao", emails: [] })]);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(2);
    expect(get<{ city: string }>(db, "SELECT city FROM person WHERE name = 'Person A'")!.city).toBe("Madrid"); // never overwritten
  });

  it("a row linked to a person who is not there yet waits, so the kit arriving later creates no duplicate", () => {
    const db = memdb();
    const link = { source: "kit", sourceKey: "R9" };
    const first = importRows(db, [mentorRow("A", { linkTo: link, emails: ["a@example.com"] }), mentorRow("N", { emails: ["n@example.com"] })]);
    expect(first).toMatchObject({ imported: 1, pendingLink: 1 });
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(1);
    importRows(db, [mentorRow("R9", { source: "kit", emails: [] })]);
    const again = importRows(db, [mentorRow("A", { linkTo: link, emails: ["a@example.com"] })]);
    expect(again).toMatchObject({ imported: 0, merged: 1, pendingLink: 0 });
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(2);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM contact WHERE value = 'a@example.com'")!.n).toBe(1);
  });

  it("two hard keys on two people attach to the first and log a conflict with ids only", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: ["a@example.com"] }), mentorRow("B", { emails: ["b@example.com"] })]);
    const c = importRows(db, [mentorRow("C", { source: "nova", emails: ["a@example.com", "b@example.com"] })]);
    expect(c.conflicts).toBe(1);
    const ev = get<{ data: string }>(db, "SELECT data FROM event WHERE type = 'conflict'")!;
    expect(ev.data).not.toMatch(/@/);
  });

  it("fills empty fields, never blanks one, and lets a mentor source correct the city", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { city: undefined, name: undefined })]);
    importRows(db, [mentorRow("A", { city: "Madrid", name: "Late Name" })]);
    importRows(db, [mentorRow("A", { city: undefined, name: undefined })]);
    expect(get(db, "SELECT name, city FROM person")).toMatchObject({ name: "Late Name", city: "Madrid" });
    const id = get<{ id: string }>(db, "SELECT id FROM person")!.id;
    importRows(db, [{ source: "mentor", sourceKey: id, legalBasis: "consent", linkTo: { source: "community:test", sourceKey: "A" }, city: "Valencia" }]);
    expect(get<{ city: string }>(db, "SELECT city FROM person")!.city).toBe("Valencia");
  });

  it("re-importing keeps the normalised values when the raw text is unchanged", () => {
    const db = memdb();
    importRows(db, [mentorRow("A")]);
    db.exec("UPDATE education SET degree = 'Canonical'; UPDATE stage SET sector = 'Otro', role_family = 'rol' WHERE ord = 1");
    importRows(db, [mentorRow("A")]);
    expect(get(db, "SELECT degree FROM education")).toMatchObject({ degree: "Canonical" });
    expect(get(db, "SELECT sector, role_family FROM stage WHERE ord = 1")).toMatchObject({ sector: "Otro", role_family: "rol" });
  });
});

describe("opt-out", () => {
  it("a row with an opted-out email is skipped entirely", () => {
    const db = memdb();
    optOut(db, { email: " No@Example.com" }, "manual");
    const c = importRows(db, [mentorRow("A", { emails: ["x@example.com", "no@example.com"] })]);
    expect(c.skippedOptedOut).toBe(1);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM person")!.n).toBe(0);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM source_record")!.n).toBe(0);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM contact")!.n).toBe(0);
    expect(get(db, "SELECT data FROM event WHERE type = 'skipped_opted_out'")).toBeTruthy();
  });

  it("opting out a person hashes all their emails and survives deleting them", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: ["a1@example.com", "a2@example.com"] })]);
    const id = get<{ id: string }>(db, "SELECT id FROM person")!.id;
    expect(optOut(db, { personId: id }, "stop_link")).toBeGreaterThanOrEqual(2);
    expect(personOptedOut(db, id)).toBe(true);
    db.exec("DELETE FROM person");
    expect(isSuppressed(db, "a2@example.com")).toBe(true);
    expect(importRows(db, [mentorRow("Z", { emails: ["a1@example.com"] })]).skippedOptedOut).toBe(1);
  });

  it("a person with no email can still opt out", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { emails: [] })]);
    const id = get<{ id: string }>(db, "SELECT id FROM person")!.id;
    optOut(db, { personId: id }, "request");
    expect(personOptedOut(db, id)).toBe(true);
  });

  it("a different secret gives a different hash", () => {
    expect(emailHash("a@example.com", "one")).not.toBe(emailHash("a@example.com", "two"));
    expect(emailHash("A@Example.com ", "one")).toBe(emailHash("a@example.com", "one"));
  });
});

describe("mentor answers", () => {
  it("a confirmed mentor can clear a field: empty help types and an empty topic replace the old values", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { mentor: { topic: "kit topic", helpTypes: ["Preparar entrevistas"], callsPerMonth: 2 } })]);
    const link = { source: "community:test", sourceKey: "A" };
    importRows(db, [{ source: "mentor", sourceKey: "p", legalBasis: "consent", linkTo: link, mentor: { helpTypes: [], topic: "", audience: ["anyone"], confirmed: true } }]);
    const p = get<{ help_types: string; topic: string | null; calls_per_month: number }>(db, "SELECT help_types, topic, calls_per_month FROM mentor_profile")!;
    expect(p.help_types).toBe("[]");
    expect(p.topic || null).toBeNull();
    expect(p.calls_per_month).toBe(2); // not given: kept
  });

  it("a confirmed mentor answer is never overwritten by kit or community answers", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { mentor: { topic: "kit topic", helpTypes: ["Preparar entrevistas"], inboundPerMonth: "1-5" } })]);
    const link = { source: "community:test", sourceKey: "A" };
    importRows(db, [{ source: "mentor", sourceKey: "p", legalBasis: "consent", linkTo: link, mentor: { topic: "mine", callsPerMonth: 3, audience: ["anyone"], helpTypes: [], confirmed: true } }]);
    importRows(db, [mentorRow("A", { mentor: { topic: "later community topic", callsPerMonth: 5, helpTypes: ["Dar trabajo o encargos"] } })]);
    expect(get(db, "SELECT topic, calls_per_month, help_types, answers_source, inbound_per_month FROM mentor_profile")).toMatchObject({
      topic: "mine",
      calls_per_month: 3,
      help_types: "[]",
      answers_source: "mentor",
      inbound_per_month: "1-5",
    });
    expect(get<{ c: string | null }>(db, "SELECT confirmed_at AS c FROM mentor_profile")!.c).toBe("2026-12-12");
  });
});
