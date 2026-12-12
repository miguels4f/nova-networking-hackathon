import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { novaRows } from "../src/sources/nova";
import { tmpDir } from "./helpers";

const FIXTURES = path.join(__dirname, "fixtures");
const full = JSON.parse(fs.readFileSync(path.join(FIXTURES, "nova-bundle-full.json"), "utf8"));

/** Copy fixtures into a nested search-<id> folder, like the fetchers write them. */
function nested(...files: string[]): string {
  const dir = tmpDir();
  const sub = path.join(dir, "search-3908");
  fs.mkdirSync(sub);
  for (const f of files) fs.copyFileSync(path.join(FIXTURES, f), path.join(sub, f));
  return dir;
}

describe("nova bundle (nova-bundle-1)", () => {
  const [row] = novaRows(nested("nova-bundle-full.json"));

  it("reads files recursively and maps the profile fields", () => {
    expect(row).toMatchObject({ source: "nova", sourceKey: "anon-test-0001", legalBasis: "legitimate_interest", name: "Lucia Ejemplo Prueba", city: "Madrid", emails: [] });
    expect(row.phones).toBeUndefined();
  });

  it("orders stages oldest first, null end = current, parallel jobs may overlap", () => {
    expect(row.stages!.map((s) => [s.title, s.from, s.to, s.current])).toEqual([
      ["Data Analyst", "2019-09", "2022-06", false],
      ["Data Scientist", "2022-07", "2024-01", false],
      ["Head of Data", "2024-02", null, true],
      ["Advisor", "2025-01", null, true],
    ]);
    expect(row.stages!.filter((s) => s.current)).toHaveLength(2);
  });

  it("keeps company, leaves companyKind empty and seniority unset, city from stage or profile", () => {
    const [analyst, , head, advisor] = row.stages!;
    expect(analyst).toMatchObject({ company: "Empresa Ficticia Dos", companyKind: "", city: "Barcelona" });
    expect(analyst.seniority).toBeUndefined();
    expect(head.city).toBe("Madrid");
    expect(advisor.city).toBe("Madrid"); // null location: profile city
  });

  it("drops secondary school and empty entries, merges duplicates keeping the longer school", () => {
    expect(row.education).toEqual([
      { degree: "Grado en Matematicas", university: "Universidad Inventada de Madrid", endYear: 2019 },
      { degree: "Master en Analitica (Big Data)", university: "Escuela Imaginaria de Negocios", endYear: 2020 },
    ]);
  });

  it("raw keeps only the listed fields", () => {
    const raw = JSON.stringify(row.raw);
    for (const dropped of ["description", "logoUrl", "companyLinkedinUrl", "dropped"]) expect(raw).not.toContain(dropped);
    expect(raw).toContain("employmentType");
    expect((row.raw as { profileId: string }).profileId).toBe("anon-test-0001");
  });

  it("a profile without experiences gives a row with no stages", () => {
    const [r] = novaRows(nested("nova-bundle-empty.json"));
    expect(r).toMatchObject({ sourceKey: "anon-test-0002", city: "Valencia" });
    expect(r.stages).toBeUndefined();
    expect(r.education).toBeUndefined();
  });

  it("degree alone, field alone, and a field already in the degree name", () => {
    const dir = tmpDir();
    const bundle = {
      format: "nova-bundle-1",
      profileId: "anon-test-0003",
      fullName: "X",
      location: "",
      experiences: [],
      educations: [
        { school: "A", degreeName: "BSc Physics", fieldOfStudy: "Physics", endDate: "2018-06-01T00:00:00Z" },
        { school: "B", degreeName: null, fieldOfStudy: "Economia", endDate: "2020-06-01T00:00:00Z" },
        { school: "C", degreeName: "Bachillerato", fieldOfStudy: "Ciencias" },
      ],
    };
    fs.writeFileSync(path.join(dir, "p.json"), JSON.stringify(bundle));
    const [r] = novaRows(dir);
    expect(r.city).toBeUndefined();
    expect(r.education).toEqual([
      { degree: "BSc Physics", university: "A", endYear: 2018 },
      { degree: "Economia", university: "B", endYear: 2020 },
    ]);
  });

  it("old shapes still parse next to bundles", () => {
    const dir = nested("nova-bundle-full.json");
    fs.writeFileSync(path.join(dir, "old.json"), JSON.stringify({ results: [{ id: "old1", experiences: [{ title: "T", start_date: "2020-01" }] }] }));
    const rows = novaRows(dir);
    expect(rows.map((r) => r.sourceKey).sort()).toEqual(["anon-test-0001", "old1"]);
    expect(rows.find((r) => r.sourceKey === "old1")!.stages![0]).toMatchObject({ current: true, to: null });
  });

  it("a bad file names its path", () => {
    const dir = nested();
    fs.writeFileSync(path.join(dir, "search-3908", "bad.json"), "{ nope");
    expect(() => novaRows(dir)).toThrow(/search-3908.bad\.json/);
  });
});
