import { describe, expect, it } from "vitest";
import { jobFit, mergeWorkStyle, roleDrivers, workStyleFromTalk, type WorkStyle } from "../src/workstyle";

describe("personalidad laboral", () => {
  it("tags a role with the drivers it exercises", () => {
    expect(roleDrivers("Desarrollador backend")).toContain("construir");
    expect(roleDrivers("Account manager")).toContain("personas");
  });

  it("reads likes and dislikes from free talk", () => {
    const ws = workStyleFromTalk("me encanta construir cosas y diseñar", "odio la atención al cliente");
    expect(ws.drivers.some((d) => d.score > 0)).toBe(true);
    expect(ws.drivers.some((d) => d.score < 0)).toBe(true);
  });

  it("a negative clause inside the likes answer counts as a dislike", () => {
    const ws = workStyleFromTalk("Me encanta tratar con gente; odio vender productos que no necesitan", "");
    expect(ws.drivers.find((d) => d.key === "personas")?.score).toBe(1);
    expect(ws.drivers.find((d) => d.key === "vender")?.score).toBe(-1);
  });

  it("a later interview overrides an earlier rating for the same driver", () => {
    const a: WorkStyle = { drivers: [{ key: "personas", score: 2, evidence: "antes" }], disciplines: [] };
    const b: WorkStyle = { drivers: [{ key: "personas", score: -1, evidence: "ahora" }], disciplines: [] };
    expect(mergeWorkStyle(a, b).drivers).toEqual([{ key: "personas", score: -1, evidence: "ahora" }]);
  });

  it("scores a job up when it exercises what energises the person, down when it drains them", () => {
    const builder: WorkStyle = { drivers: [{ key: "construir", score: 2, evidence: "construir cosas" }], disciplines: [] };
    const noPeople: WorkStyle = { drivers: [{ key: "personas", score: -2, evidence: "no gente" }], disciplines: [] };
    const dev = jobFit(builder, "Desarrollador backend");
    expect(dev.score).toBeGreaterThan(0);
    expect(dev.why[0].title).toBe("Desarrollador backend");
    expect(jobFit(noPeople, "Account manager").score).toBeLessThan(0);
    expect(jobFit(undefined, "Desarrollador backend").score).toBe(0);
  });
});
