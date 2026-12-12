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
    expect(s.about).toContain("Le mueve: quiero crear producto");
    expect(s.about).toContain("Le frena: empezar de cero");
  });
});

describe("intro email draft", () => {
  const person = { role: "Gestora de banca", city: "Madrid", destination: "Tecnología", firstName: "Ana", picture: "https://lh3.googleusercontent.com/a/abc=s96-c", studies: "Grado en ADE" };
  const why = () => templateWhy(match, "Tecnología", "Gestora de banca");

  it("is structured: intro, why, ask and the seeker card, with no question of the seeker's", () => {
    const d = composeIntro("Lucía", person, why(), "template");
    expect(d).not.toHaveProperty("question");
    expect(d).not.toHaveProperty("top");
    expect(d.to).toBe("Lucía");
    expect(d.subject).toBe("Ana, de gestora de banca a tecnología: ¿20 minutos?");
    expect(d.intro).toBe("Soy el agente de Routes, un asistente con IA. Ana quiere hablar contigo.");
    expect(d.why).toBe(why().why.trim());
    expect(d.ask).toBe("¿Le dedicas 20 minutos? Si aceptas, os pongo en contacto y buscamos un hueco; si no, no pasa nada y no recibirá ningún rechazo.");
    expect(d.seeker).toEqual({ firstName: "Ana", picture: person.picture, line: "Gestora de banca · Madrid", studies: "Grado en ADE", destination: "Tecnología" });
    expect(d.by).toBe("template");
  });

  it("without a name: 'Una persona', the template's subject and no picture", () => {
    const d = composeIntro("", { role: "Gestora", destination: "Tecnología" }, why(), "template");
    expect(d.intro).toBe("Soy el agente de Routes, un asistente con IA. Una persona quiere hablar contigo.");
    expect(d.subject).toBe(why().subject);
    expect(d.seeker).toEqual({ firstName: null, picture: null, line: "Gestora", studies: null, destination: "Tecnología" });
  });

  it("keeps the subject at 200 characters at most", () => {
    expect(composeIntro("", { ...person, role: "x".repeat(300) }, why(), "template").subject.length).toBeLessThanOrEqual(200);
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

  it("sends Claude no names and no picture, even when the person has both", () => {
    const named = { ...person, firstName: "Marisol", motivation: "quiero crear producto" }; // a caller that hands over more than it should
    const p = JSON.stringify(introPayload(named, mentor, match, match.reasons));
    expect(p).not.toContain("Lucía");
    expect(p).not.toContain("Marisol");
    expect(p).not.toContain("googleusercontent");
    expect(p).not.toContain("Grado en ADE"); // the studies stay out too: only role, city, destination and motivation go
    expect(p).not.toMatch(/"id"/);
    expect(p).not.toContain(match.reasons[0].text); // only grounded field/value pairs, not free text
    expect(p).toContain("Gestora de banca");
  });
});
