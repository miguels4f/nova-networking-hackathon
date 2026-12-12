import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { Mentor, Seeker } from "../src/types";
import { discover, storyOf } from "../src/discover";
import { matchByRules, reasonIsGrounded } from "../src/match";
import { KIT_DIR, kitMentors, kitSeeker } from "../src/kit";

// Invented fixtures: no kit or Nova data needed to run these.
const st = (title: string, area: string, from: string, to: string | null, companyKind = "Empresa") => ({
  title, area, companyKind, city: "Madrid", from, to,
});

const pool: Mentor[] = [
  { id: "A", source: "kit", education: "Grado en ADE", city: "Madrid", inboundPerMonth: "1-5", canHelpWith: "Pasar de banca a producto",
    stages: [st("Gestor de banca personal", "Finanzas", "2015-01", "2021-06"), st("Analista de riesgos en fintech", "Finanzas", "2021-07", "2023-01"), st("Product owner", "Tecnología", "2023-02", null)] },
  { id: "B", source: "kit", education: "Licenciatura en Derecho", city: "Sevilla", inboundPerMonth: "Más de 50",
    stages: [st("Gestora de banca personal", "Finanzas", "2010-01", "2020-01"), st("Product manager", "Tecnología", "2020-02", null)] },
  { id: "C", source: "kit", education: "Grado en ADE", city: "Madrid",
    stages: [st("Cajero", "Finanzas", "2012-01", "2019-12"), st("Account executive", "Tecnología", "2024-03", null)] },
  { id: "D", source: "kit", education: "Grado en ADE", city: "Madrid",
    stages: [st("Gestor de banca personal", "Finanzas", "2012-01", null)] }, // never left
  { id: "E", source: "kit", education: "Grado en Enfermería", city: "Madrid",
    stages: [st("Enfermera", "Salud", "2012-01", "2018-01"), st("Formadora clínica", "Salud", "2018-02", "2022-01"), st("Clinical educator", "Tecnología", "2022-02", null)] },
  { id: "F", source: "kit", education: "Grado en ADE", city: "Madrid", optedOut: true,
    stages: [st("Gestor de banca personal", "Finanzas", "2014-01", "2022-01"), st("Product owner", "Tecnología", "2022-02", null)] },
];

const seeker: Seeker = {
  origin: { title: "Gestora de banca personal", area: "Finanzas", education: "Grado en ADE" },
  city: "Madrid",
  question: "¿Cómo paso de banca a producto?",
};

describe("storyOf", () => {
  it("finds the move out of the origin, its bridge and its timing", () => {
    const s = storyOf(pool[0], seeker.origin)!;
    expect(s.originMatch).toBe("role");
    expect(s.origin.title).toBe("Gestor de banca personal");
    expect(s.bridges.map((b) => b.title)).toEqual(["Analista de riesgos en fintech"]);
    expect(s.arrival.title).toBe("Product owner");
    expect(s.destination).toBe("Tecnología");
    expect(s.monthsToMove).toBe(20); // 2021-06 -> 2023-02
  });

  it("ignores people who never left or never were there", () => {
    expect(storyOf(pool[3], seeker.origin)).toBeNull();
    expect(storyOf(pool[4], seeker.origin)).toBeNull();
  });

  it("matches the same kind of job in the same sector when the title differs", () => {
    const s = storyOf(pool[2], seeker.origin)!; // Cajero: also deals with bank clients
    expect(s.originMatch).toBe("family");
    expect(s.originFamily).toBe("face-to-face sales to clients");
  });

  it("falls back to the sector when the job is of another kind", () => {
    const g: Mentor = { id: "G", source: "kit", education: "Física", city: "Madrid",
      stages: [st("Científico de datos", "Finanzas", "2015-01", "2020-01"), st("CTO", "Tecnología", "2020-02", null)] };
    expect(storyOf(g, seeker.origin)!.originMatch).toBe("area");
  });

  it("uses the whole path when the origin is a degree only", () => {
    const s = storyOf(pool[4], { education: "Grado en Enfermería" })!;
    expect(s.originMatch).toBe("education");
    expect(s.arrival.title).toBe("Clinical educator");
  });
});

describe("discover", () => {
  it("groups stories by destination with counts over the right base", () => {
    const its = discover(seeker, pool);
    expect(its).toHaveLength(1);
    expect(its[0].destination).toBe("Tecnología");
    expect(its[0].count).toBe(4); // A, B, C, F (opted-out people still count in figures)
    expect(its[0].base).toBe(5); // A, B, C, D, F started in Finanzas
    expect(its[0].directJumps).toBe(3);
  });

  it("leaves out sector-only stories when there are enough from the same kind of job", () => {
    const g: Mentor = { id: "G", source: "kit", education: "Física", city: "Madrid",
      stages: [st("Científico de datos", "Finanzas", "2015-01", "2020-01"), st("CTO", "Tecnología", "2020-02", null)] };
    const its = discover(seeker, [...pool, g]);
    expect(its[0].stories.map((x) => x.mentorId)).not.toContain("G");
    expect(its[0].base).toBe(5); // G did not start where the seeker is
  });
});

describe("matchByRules", () => {
  const ranked = matchByRules(seeker, pool, { destination: "Tecnología", bridge: "Analista de riesgos" });

  it("puts the closest, unsaturated mentor first and drops opted-out ones", () => {
    expect(ranked.map((m) => m.mentorId)).toEqual(["A", "C", "B"]);
  });

  it("gives reasons that all cite a real field", () => {
    const a = ranked[0];
    expect(a.reasons.map((r) => r.field)).toContain("stages[1].title"); // the bridge
    for (const m of ranked) {
      const mentor = pool.find((p) => p.id === m.mentorId)!;
      for (const r of m.reasons) expect(reasonIsGrounded(mentor, r)).toBe(true);
    }
  });

  it("rejects a reason that quotes a value the field does not hold", () => {
    expect(reasonIsGrounded(pool[0], { text: "x", field: "stages[0].title", value: "Notario" })).toBe(false);
    expect(reasonIsGrounded(pool[0], { text: "x", field: "salary", value: "1" })).toBe(false);
  });

  it("skips mentors at their monthly cap", () => {
    const capped = pool.map((m) => (m.id === "A" ? { ...m, capPerMonth: 2, requestsThisMonth: 2 } : m));
    expect(matchByRules(seeker, capped, { destination: "Tecnología" }).map((m) => m.mentorId)).not.toContain("A");
  });
});

describe.runIf(fs.existsSync(KIT_DIR))("with the kit (local only, data/ is git-ignored)", () => {
  it("finds at least one destination with grounded mentors for Inma (R034)", () => {
    const sk = kitSeeker("R034");
    const its = discover(sk, kitMentors());
    expect(its.length).toBeGreaterThan(0);
    const ms = matchByRules(sk, kitMentors(), { destination: its[0].destination });
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.every((m) => m.mentorId !== "R034")).toBe(true);
  });
});

describe("edge cases from review", () => {
  it("takes the most recent of two current jobs", () => {
    const m: Mentor = { id: "G", source: "kit", education: "", city: "",
      stages: [st("Gestor de banca personal", "Finanzas", "2010-01", "2018-01"), st("Profesora", "Educación", "2024-01", null), st("Product owner", "Tecnología", "2025-01", null)] };
    expect(storyOf(m, seeker.origin)!.destination).toBe("Tecnología");
  });
  it("rejects a reason whose value is only punctuation", () => {
    expect(reasonIsGrounded(pool[0], { text: "x", field: "education", value: "-" })).toBe(false);
  });
});

describe("interview filters", () => {
  it("drops destinations the seeker said they avoid", () => {
    expect(discover({ ...seeker, avoidSectors: ["Tecnología"] }, pool)).toHaveLength(0);
  });
});
