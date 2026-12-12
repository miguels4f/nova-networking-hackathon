import { describe, expect, it } from "vitest";
import { SCRIPT, scriptTurn, sectorsIn, toSeeker, type Turn } from "../src/interview";

const sectors = ["Finanzas y seguros", "Hostelería, turismo y ocio", "Salud", "Tecnología"];

describe("fixed-script interview (used when Claude is unavailable)", () => {
  it("asks every question once, then ends with a filled profile", () => {
    const answers = ["Soy gestora de banca personal", "Filología inglesa", "Málaga", "Tratar con gente",
      "Nada de hostelería", "No mudarme", "Tecnología", "¿Cómo diste el salto?"];
    const h: Turn[] = [];
    let r = scriptTurn(h, sectors);
    for (const a of answers) {
      expect(r.done).toBe(false);
      h.push({ role: "agent", text: r.reply }, { role: "seeker", text: a });
      r = scriptTurn(h, sectors);
    }
    expect(r.done).toBe(true);
    expect(answers).toHaveLength(SCRIPT.length);
    expect(r.intake.sector).toBe("Finanzas y seguros");
    expect(r.intake.avoidSectors).toEqual(["Hostelería, turismo y ocio"]);
    expect(r.intake.question).toBe("¿Cómo diste el salto?");

    const s = toSeeker(r.intake);
    expect(s.origin).toEqual({ title: "gestora de banca personal", area: "Finanzas y seguros", education: "Filología inglesa" });
    expect(s.avoidSectors).toEqual(["Hostelería, turismo y ocio"]);
  });

  it("maps spoken words to the pool's sectors only", () => {
    expect(sectorsIn("soy enfermera en un hospital", sectors)).toEqual(["Salud"]);
    expect(sectorsIn("trabajo en una fábrica", sectors)).toEqual([]); // Industria is not in this pool
  });
});
