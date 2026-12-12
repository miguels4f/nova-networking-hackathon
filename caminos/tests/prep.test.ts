import { describe, expect, it } from "vitest";
import type { Mentor } from "../src/types";
import { prepPayload, templatePrep } from "../src/prep";
import { emptyIntake } from "../src/interview";

// Invented fixtures.
const st = (title: string, from: string, to: string | null) => ({ title, area: "Tecnología", companyKind: "Startup de IA", city: "Madrid", from, to });
const mentor: Mentor = { id: "A", source: "kit", education: "Grado en iMAT", city: "Madrid", stages: [st("Consultor en prácticas", "2023-07", "2024-06"), st("Forward Deployed Engineer", "2024-07", null)] };

describe("the seeker's brief without a key", () => {
  it("uses the seeker's own question first, then questions from the mentor's path", () => {
    const p = templatePrep({ ...emptyIntake(), currentRole: "estudiante de iMAT", motivation: "quiero construir con clientes", question: "¿Cómo elegiste tus prácticas?" }, mentor);
    expect(p.questions).toHaveLength(3);
    expect(p.questions[0]).toBe("¿Cómo elegiste tus prácticas?");
    expect(p.questions[1]).toContain("Forward Deployed Engineer");
    expect(p.about).toContain("Hoy: estudiante de iMAT.");
    expect(p.about).toContain("Quieres llegar a Forward Deployed Engineer.");
  });

  it("asks about the jump when the seeker has no question, and works with an empty profile and no mentor", () => {
    expect(templatePrep(emptyIntake(), mentor).questions[0]).toBe("¿Cómo pasaste de Consultor en prácticas a Forward Deployed Engineer?");
    const p = templatePrep(emptyIntake(), undefined);
    expect(p.questions).toHaveLength(3);
    expect(p.about).toBeTruthy();
  });

  it("sends Claude no names and no company names", () => {
    const payload = JSON.stringify(prepPayload({ ...emptyIntake(), currentRole: "estudiante" }, mentor));
    expect(payload).not.toMatch(/"name"|"company"/);
    expect(payload).toContain("Startup de IA");
  });
});
