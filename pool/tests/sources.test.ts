import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { all, get } from "../src/db";
import { importRows } from "../src/import";
import { completeness } from "../src/completeness";
import { kitExists, kitRows, KIT_DIR } from "../src/sources/kit";
import { novaRows, extractItems } from "../src/sources/nova";
import { toYm } from "../src/sources/dates";
import { memdb, tmpDir, HAS_DB } from "./helpers";

describe("toYm", () => {
  it("reads YYYY-MM-DD, YYYY-MM, MM/YYYY, {year, month} and a bare year", () => {
    expect(toYm("2021-05-17")).toBe("2021-05");
    expect(toYm("2021-5")).toBe("2021-05");
    expect(toYm("05/2021")).toBe("2021-05");
    expect(toYm({ year: 2021, month: 7 })).toBe("2021-07");
    expect(toYm("2021")).toBe("2021-01");
    expect(toYm("2021", "end")).toBe("2021-12");
    expect(toYm("soon")).toBeUndefined();
    expect(toYm("2021-13")).toBeUndefined();
    expect(toYm(null)).toBeUndefined();
  });
});

describe("kit", () => {
  it.skipIf(!kitExists())("reads all 200 respondents with their jobs and answers", () => {
    const rows = kitRows();
    expect(rows).toHaveLength(200);
    const r = rows.find((x) => x.sourceKey === "R001")!;
    expect(r).toMatchObject({ source: "kit", legalBasis: "synthetic", languages: ["es"] });
    expect(r.education).toEqual([{ degree: "Grado en Arquitectura" }, { degree: "máster en Arquitectura" }]);
    expect(r.stages!.map((s) => s.from)).toEqual(["2013-01", "2021-05", "2026-01"]);
    expect(r.stages![2]).toMatchObject({ to: null, current: true, companyKind: "Constructora estadounidense de hoteles y reformas" });
    expect(r.stages![0]).toMatchObject({ to: "2021-04", current: false });
    expect(r.mentor!.helpTypes).not.toContain("Mentoría en mi campo");
    expect(r.mentor!.inboundPerMonth).toBe("1-5");
    expect(rows.filter((x) => x.stages!.filter((s) => s.current).length > 1)).toHaveLength(25); // two jobs at once
  });

  it.skipIf(!kitExists() || !HAS_DB)("imports idempotently and is matchable apart from the people with no current job", async () => {
    const db = await memdb();
    const counts = await importRows(db, kitRows());
    expect(counts.imported).toBe(200);
    expect(await importRows(db, kitRows())).toMatchObject({ imported: 0, merged: 200 });
    expect((await get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM pool_person"))!.n).toBe(200);
    const levels = [];
    for (const p of await all<{ id: string }>(db, "SELECT id FROM pool_person")) levels.push(await completeness(db, p.id));
    expect(levels.filter((c) => c.level === "C").length).toBe(3); // 3 respondents have no current job in the kit
    expect(levels.filter((c) => c.level === "B").length).toBe(197);
  });

  it("a missing kit folder is a clear error", () => {
    expect(() => kitRows(path.join(tmpDir(), "nope"))).toThrow(/Kit not found/);
    expect(KIT_DIR).toContain("kit_hackathon_networking");
  });
});

describe("nova (provisional shape)", () => {
  const profile = {
    id: "n1",
    full_name: "Test Person",
    location: { city: "Madrid" },
    experiences: [
      { title: "Forward Deployed Engineer", company_name: "Acme", industry: "Software", start_date: "2023-04-01" },
      { position: "Consultant", companyName: "Beta", company_industry: "Consulting", startDate: { year: 2019, month: 9 }, endDate: "2023-03" },
    ],
    educations: [{ school: "Uni", degree_name: "BSc", field_of_study: "Aerospace", end_date: "2019" }],
  };

  it("reads an array, a wrapper object and an MCP tool result", () => {
    const wrapped = { content: [{ type: "text", text: JSON.stringify({ results: [profile] }) }] };
    for (const json of [[profile], { profiles: [profile] }, { candidates: [profile] }, { items: [profile] }, wrapped]) {
      expect(extractItems(json)).toHaveLength(1);
    }
    expect(extractItems({ nothing: 1 })).toEqual([]);
  });

  it("maps a profile: oldest first, current when there is no end, no emails unless revealed", () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify([profile, { name: "No id" }]));
    fs.writeFileSync(path.join(dir, "b.json"), JSON.stringify({ results: [{ profile_id: 7, email: "Rev@Example.com", experience: [{ role: "X", start: "2020-01", is_current: true }] }] }));
    const rows = novaRows(dir);
    expect(rows).toHaveLength(2);
    const [a, b] = rows;
    expect(a).toMatchObject({ source: "nova", sourceKey: "n1", legalBasis: "legitimate_interest", city: "Madrid", emails: [] });
    expect(a.phones).toBeUndefined(); // no phones from lists, Nova included
    expect(a.stages!.map((s) => [s.title, s.from, s.to])).toEqual([["Consultant", "2019-09", "2023-03"], ["Forward Deployed Engineer", "2023-04", null]]);
    expect(a.stages![0].companyKind).toBe("Consulting");
    expect(a.education).toEqual([{ degree: "BSc, Aerospace", university: "Uni", endYear: 2019 }]);
    expect(b).toMatchObject({ sourceKey: "7", emails: ["Rev@Example.com"] });
    expect(b.stages![0]).toMatchObject({ to: null, current: true });
  });

  it("an unknown end key does not turn every past job into a current one", () => {
    const dir = tmpDir();
    const jobs = [
      { title: "Old", start_date: "2018-01", ends_at: "2020-06" },
      { title: "New", start_date: "2020-07" },
    ];
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify([{ id: "x", experiences: jobs }]));
    fs.writeFileSync(path.join(dir, "b.json"), JSON.stringify([{ id: "y", experiences: [{ title: "Only", start_date: "2020-01" }, { title: "Undated" }] }]));
    const [a, b] = novaRows(dir);
    expect(a.stages!.map((s) => [s.title, s.current, s.to])).toEqual([["Old", false, undefined], ["New", true, null]]);
    expect(b.stages!.some((s) => s.current)).toBe(false); // no start on every stage: leave it to job_dates and current_job
  });

  it("a missing folder gives no rows and bad JSON is a clear error", () => {
    expect(novaRows(path.join(tmpDir(), "none"))).toEqual([]);
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "bad.json"), "{ nope");
    expect(() => novaRows(dir)).toThrow(/bad\.json/);
  });
});
