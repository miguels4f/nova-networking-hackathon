import { describe, expect, it } from "vitest";
import type { Mentor, Seeker } from "../src/types";
import { scoreMentor } from "../src/match";
import { composeIntro, groundedReasons, introPayload, lower, templateWhy } from "../src/intro";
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
  const person = { role: "Gestora de banca", city: "Madrid", destination: "Tecnología", firstName: "Ana", picture: "https://lh3.googleusercontent.com/a/abc=s96-c", studies: "Grado en ADE" };
  const why = () => templateWhy(match, "Tecnología", "Gestora de banca", { firstName: "Ana" });

  it("is structured and in English: intro, why, ask and the seeker card, with no question of the seeker's", () => {
    const d = composeIntro("Lucía", person, why(), "template");
    expect(d).not.toHaveProperty("question");
    expect(d).not.toHaveProperty("top");
    expect(d.to).toBe("Lucía");
    expect(d.subject).toBe("Ana, from gestora de banca to tecnología: a 30-minute chat?");
    expect(d.intro).toBe("I'm the Routes agent, an AI assistant that connects people who want to change jobs with people who already made that move. Ana would like to talk to you.");
    expect(d.why).toBe(why().why.trim());
    expect(d.ask).toContain("30 minutes to help someone start the path you walked");
    expect(d.ask).toContain("never receive a rejection");
    expect(d.seeker).toEqual({ firstName: "Ana", picture: person.picture, line: "Gestora de banca · Madrid", studies: "Grado en ADE", destination: "Tecnología" });
    expect(d.by).toBe("template");
  });

  it("without a name: 'Someone', the template's subject and no picture", () => {
    const t = templateWhy(match, "Tecnología", "Gestora");
    const d = composeIntro("", { role: "Gestora", destination: "Tecnología" }, t, "template");
    expect(d.intro).toMatch(/ Someone would like to talk to you\.$/);
    expect(d.subject).toBe(t.subject);
    expect(d.subject).toBe("From gestora to tecnología: a 30-minute chat?");
    expect(d.seeker).toEqual({ firstName: null, picture: null, line: "Gestora", studies: null, destination: "Tecnología" });
  });

  it("with only the fallback role, the subject is the template's and never quotes the role", () => {
    const t = templateWhy(match, "Tecnología", "someone who wants to change jobs", { firstName: "Ana", roleFallback: true });
    const d = composeIntro("", { ...person, role: "someone who wants to change jobs", roleFallback: true }, t, "template");
    expect(d.subject).toBe("Your move to tecnología: a 30-minute chat?");
    expect(d.subject).not.toContain("someone who");
  });

  it("lowercases a role or destination only when its second letter is lowercase", () => {
    expect(lower("Tecnología")).toBe("tecnología");
    expect(lower("UX designer")).toBe("UX designer");
    expect(lower("IA aplicada")).toBe("IA aplicada");
    expect(lower("x")).toBe("x");
    const d = composeIntro("", { ...person, role: "QA tester", destination: "UX y diseño" }, why(), "template");
    expect(d.subject).toBe("Ana, from QA tester to UX y diseño: a 30-minute chat?");
  });

  it("keeps the subject at 200 characters at most", () => {
    expect(composeIntro("", { ...person, role: "x".repeat(300) }, why(), "template").subject.length).toBeLessThanOrEqual(200);
  });

  it("builds the English template from the mentor's path, with the seeker's first name or 'this person'", () => {
    const t = templateWhy(match, "Tecnología", "Gestora de banca", { firstName: "Ana" });
    expect(t.why).toContain("«Gestor de banca personal»");
    expect(t.why).toContain("«Analista de riesgos en fintech»");
    expect(t.why).toMatch(/^I'm writing to you because you started as «Gestor de banca personal», where Ana is today, and moved into Tecnología, going through «Analista de riesgos en fintech»\. Today you are «Product owner»/);
    expect(t.why).toMatch(/It's exactly the path Ana is considering\.$/);
    const anon = templateWhy(match, "Tecnología", "Gestora de banca");
    expect(anon.why).toContain("where this person is today");
    expect(anon.why).toMatch(/the path this person is considering\.$/);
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
