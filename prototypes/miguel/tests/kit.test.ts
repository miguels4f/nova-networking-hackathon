import { describe, expect, it } from "vitest";
import { evidence, getPersona, leaversOf } from "@/lib/kit";

// Pinned against resources/kit_hackathon_networking.zip (run `npm run kit` first).
describe("kit", () => {
  it("counts the survey figures shown on screen", () => {
    const [sector, mentor, network] = evidence();
    expect([sector.count, sector.base]).toEqual([39, 200]);
    expect(mentor.count).toBe(62);
    expect(network.count).toBe(100);
  });

  it("finds the people who already left an area", () => {
    expect(leaversOf("Finanzas y seguros")).toHaveLength(15);
    expect(leaversOf("Salud")).toHaveLength(4);
    const r170 = leaversOf("Finanzas y seguros").find((l) => l.kitId === "R170");
    expect(r170?.now).toBe("Headhunter independiente de directores comerciales");
  });

  it("marks the current job as today (the kit writes «Sí»)", () => {
    const stages = getPersona("R034").stages;
    expect(stages.at(-1)?.to).toBe("hoy");
    expect(stages.filter((s) => s.to === "hoy")).toHaveLength(1);
  });
});
