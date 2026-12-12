import { describe, expect, it } from "vitest";
import type { Mentor, Seeker } from "../src/types";
import { scoreMentor } from "../src/match";
import { composeIntro, groundedReasons, introPayload, templateWhy } from "../src/intro";
import { emptyIntake, toSeeker } from "../src/interview";

// Invented fixtures: no kit or Nova data needed to run these.
const st = (title: string, area: string, from: string, to: string | null) => ({ title, area, companyKind: "Empresa", city: "Madrid", from, to });

const mentor: Mentor = {
  id: "A", source: "kit", education: "Grado en ADE", city: "Madrid", canHelpWith: "Pasar de banca a producto",
  story: "Fue gestor en una oficina diez años. Le daba miedo empezar de cero con dos hijos.",
  answersWhen: "Si alguien viene de otra profesión y quiere saber cómo me reciclé, le contesto.",
  stages: [st("Gestor de banca personal", "Finanzas", "2015-01", "2021-06"), st("Analista de riesgos en fintech", "Finanzas", "2021-07", "2023-01"), st("Product owner", "Tecnología", "2023-02", null)],
};
const seeker: Seeker = { origin: { title: "Gestora de banca personal", area: "Finanzas" }, city: "Madrid" };
const match = scoreMentor(seeker, mentor, { destination: "Tecnología" })!;

describe("mentor signals from the kit's own words", () => {
  it("rewards a mentor who says they answer career changers, citing that answer", () => {
    const r = match.reasons.find((x) => x.field === "answersWhen");
    expect(r?.value).toBe(mentor.answersWhen);
    const without = scoreMentor(seeker, { ...mentor, answersWhen: "Que vaya al grano." }, { destination: "Tecnología" })!;
    expect(match.score - without.score).toBe(1);
  });

  it("passes what moves and holds back the seeker to matching", () => {
    const s = toSeeker({ ...emptyIntake(), currentRole: "Gestora", motivation: "quiero crear producto", worries: "empezar de cero" });
    expect(s.about).toContain("What drives them: quiero crear producto");
    expect(s.about).toContain("What holds them back: empezar de cero");
  });
});

describe("intro email draft", () => {
  it("carries the seeker's question exactly as written and presents itself as an agent", () => {
    const q = "  ¿Cómo explicaste en la entrevista que venías de banca?  ";
    const d = composeIntro("Lucía", { role: "gestora de banca", city: "Madrid", destination: "Tecnología" }, templateWhy(match, "Tecnología", "Gestora de banca"), q, "template");
    expect(d.question).toBe(q.trim());
    expect(d.top).toMatch(/I am the Routes agent/);
    expect(d.top).toContain("Hello Lucía");
    expect(d.top + d.bottom).not.toContain(q.trim()); // the question lives only in its own field
  });

  it("builds the template from the mentor's path", () => {
    const t = templateWhy(match, "Tecnología", "Gestora de banca");
    expect(t.why).toContain("«Gestor de banca personal»");
    expect(t.why).toContain("«Analista de riesgos en fintech»");
  });

  it("keeps only reasons the page sent that cite a real field, else the rules' reasons", () => {
    const good = { text: "Le daba miedo empezar de cero", field: "story", value: "empezar de cero con dos hijos" };
    const forged = { text: "Trabajó en Google", field: "story", value: "Google" };
    expect(groundedReasons(mentor, [good, forged], match.reasons)).toEqual([good]);
    expect(groundedReasons(mentor, [forged], match.reasons)).toEqual(match.reasons.slice(0, 3));
    expect(groundedReasons(mentor, "nope", match.reasons)).toEqual(match.reasons.slice(0, 3));
  });

  it("sends Claude no names", () => {
    const p = JSON.stringify(introPayload({ role: "gestora", destination: "Tecnología" }, mentor, match, match.reasons));
    expect(p).not.toContain("Lucía");
    expect(p).not.toMatch(/"id"/);
    expect(p).not.toContain(match.reasons[0].text); // only grounded field/value pairs, not free text
  });
});
