import { describe, expect, it } from "vitest";
import { esc, introEmail, scheduleEmail, whenText, type IntroInput } from "../src/mailText";

const PIC = "https://lh3.googleusercontent.com/a/ACg8ocJ_x=s96-c";
const intro: IntroInput = {
  mentorFirstName: "Lucía",
  subject: "Ana, de gestora a producto: ¿20 minutos?",
  intro: "Soy el agente de Routes, un asistente con IA. Ana quiere hablar contigo.",
  why: "Te escribo porque empezaste como gestora.\n\nEs justo el camino que se plantea.",
  ask: "¿Le dedicas 20 minutos? Si aceptas, os pongo en contacto.",
  seeker: { firstName: "Ana", picture: PIC, line: "Gestora de banca · Madrid", studies: "Grado en ADE", destination: "Tecnología" },
  cited: [{ text: "Misma carrera: Grado en ADE" }, { text: "Hizo el salto hace 2 años" }, { text: "Tercero" }, { text: "Cuarto, no se muestra" }],
  acceptUrl: "https://routes.test/m/accept?t=AAA&x=1",
  declineUrl: "https://routes.test/m/decline?t=BBB",
  onboardingUrl: "https://routes.test/mentor/CCC",
  contactOrigin: "Sacamos tu contacto de la base de datos de Nova.",
  stopUrl: "https://routes.test/m/stop?t=DDD",
};

/** Every width the html sets: width="N" attributes and width:Npx styles (max-width included). */
const widths = (html: string) => [...html.matchAll(/(?:\bwidth="(\d+)"|width:(\d+)px)/g)].map((m) => Number(m[1] ?? m[2]));

describe("esc and whenText", () => {
  it("escapes html", () => expect(esc(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;"));
  it("writes the date in Madrid time", () => {
    expect(whenText("2026-12-13T15:00:00Z")).toBe("domingo 13 de diciembre, 16:00");
    expect(whenText("2026-07-14T20:30:00Z")).toBe("martes 14 de julio, 22:30");
  });
});

describe("introEmail", () => {
  const e = introEmail(intro);
  it("holds every link, the origin, the AI line and the cited texts, in text and html", () => {
    expect(e.subject).toBe(intro.subject);
    for (const part of [e.text, e.html]) {
      expect(part).toContain("agente de IA");
      expect(part).toContain(intro.contactOrigin);
      expect(part).toContain("Misma carrera: Grado en ADE");
      expect(part).toContain("Hizo el salto hace 2 años");
      expect(part).toContain("En común");
    }
    expect(e.text).toContain(`Sí, acepto: ${intro.acceptUrl}`);
    expect(e.text).toContain(`No, gracias: ${intro.declineUrl}`);
    expect(e.text).toContain(`Si no quieres recibir más mensajes: ${intro.stopUrl}`);
    expect(e.text).toContain(`revisa tu perfil de mentor (dos minutos): ${intro.onboardingUrl}`);
    expect(e.html).toContain(`href="https://routes.test/m/accept?t=AAA&amp;x=1"`);
    expect(e.html).toContain(`href="${intro.declineUrl}"`);
    expect(e.html).toContain(`href="${intro.stopUrl}"`);
    expect(e.html).toContain(`href="${intro.onboardingUrl}"`);
    expect(e.html).toContain("Sí, acepto");
    expect(e.html).toContain("No, gracias");
  });

  it("shows at most 3 cited texts", () => {
    for (const part of [e.text, e.html]) {
      expect(part).toContain("Tercero");
      expect(part).not.toContain("Cuarto");
    }
  });

  it("text and html go in the same order: wordmark, greeting and intro, the seeker, why, common, ask, answers, footer", () => {
    const marks = ["Routes", "Hola, Lucía:", "quiere hablar contigo", "Gestora de banca · Madrid", "Grado en ADE", "Quiere llegar a Tecnología", "Te escribo porque", "En común", "Misma carrera", "¿Le dedicas 20 minutos?", "Sí, acepto", "No, gracias", "primera vez", "base de datos de Nova", "agente de IA", "más mensajes"];
    for (const part of [e.text, e.html]) {
      const at = marks.map((m) => part.indexOf(m));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect(at).toEqual([...at].sort((x, y) => x - y));
    }
    expect(e.text.startsWith("Routes\n\nHola, Lucía:\nSoy el agente de Routes")).toBe(true);
  });

  it("the seeker card: round 64px photo with the name as alt text, the name, the line, the studies and the destination", () => {
    expect(e.html).toContain(`<img src="${PIC}" width="64" height="64" alt="Ana"`);
    expect(e.html).toContain("border-radius:32px");
    expect(e.html).toContain(">Ana</div>");
    expect(e.html).toContain("Quiere llegar a Tecnología");
    expect(e.text).toContain("Ana\nGestora de banca · Madrid\nGrado en ADE\nQuiere llegar a Tecnología");
  });

  it("without a picture (or with one that is not Google's) there is a round initial and no img; without a name, 'Una persona'", () => {
    for (const picture of [null, "https://evil.example.com/a.png", "http://lh3.googleusercontent.com/a", "javascript:alert(1)", `https://lh3.googleusercontent.com/${"a".repeat(500)}`]) {
      const x = introEmail({ ...intro, seeker: { ...intro.seeker, picture } });
      expect(x.html).not.toContain("<img");
      expect(x.html).not.toContain("evil.example.com");
      expect(x.html).toMatch(/28px\/64px[^>]*>A<\/div>/);
    }
    const anon = introEmail({ ...intro, cited: [], seeker: { ...intro.seeker, firstName: null, picture: null, studies: null } });
    expect(anon.text).toContain("Una persona\nGestora de banca · Madrid\nQuiere llegar a Tecnología");
    expect(anon.html).toContain(">Una persona</div>");
    expect(anon.html).not.toContain("Grado en ADE");
  });

  it("greets the mentor by name, or bare", () => {
    expect(e.text).toContain("Hola, Lucía:\n");
    expect(e.text.match(/Hola/g)).toHaveLength(1);
    const anon = introEmail({ ...intro, mentorFirstName: null });
    expect(anon.text).toContain("Hola:\n");
    expect(anon.html).toContain(">Hola:</p>");
  });

  it("adds the onboarding line only with a url, and leaves out an empty common section", () => {
    const none = introEmail({ ...intro, onboardingUrl: null, cited: [] });
    expect(none.text).not.toContain("primera vez");
    expect(none.html).not.toContain("primera vez");
    expect(none.text).not.toContain("En común");
    expect(none.html).not.toContain("En común");
    expect(e.text).toContain("Es la primera vez que te escribimos.");
    expect(e.html).toContain("Es la primera vez que te escribimos.");
  });

  it("escapes data and draft text in the html: a name with markup, a why, a cited text, a destination", () => {
    const x = introEmail({
      ...intro,
      mentorFirstName: `Lu<i>cía</i>`,
      intro: "Soy <b>el agente</b>",
      why: "Linea <b>1</b>\n\nOtro & más",
      cited: [{ text: "<script>alert(1)</script>" }],
      ask: `a & "b"`,
      seeker: { ...intro.seeker, firstName: `<img src=x onerror=alert(1)>`, line: "<u>rol</u>", studies: "<s>x</s>", destination: "<script>d</script>" },
    });
    for (const bad of ["<script", "<img src=x", "<b>", "<i>", "<u>", "<s>"]) expect(x.html).not.toContain(bad);
    expect(x.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(x.html).toContain("alt=\"&lt;img src=x onerror=alert(1)&gt;\"");
    expect(x.html).toContain("Linea &lt;b&gt;1&lt;/b&gt;");
    expect(x.html).toContain("Otro &amp; más");
    expect(x.html).toContain("a &amp; &quot;b&quot;");
    expect(x.html).toContain("Quiere llegar a &lt;script&gt;d&lt;/script&gt;");
    expect(x.html).toContain("<p");
    expect(x.text).toContain("<img src=x onerror=alert(1)>"); // plain text is not escaped
  });

  it("is email-safe: one table of at most 560px, inline styles, no external css, fonts or scripts, serif headline with Georgia", () => {
    expect(Math.max(...widths(e.html))).toBeLessThanOrEqual(560);
    expect(e.html).toContain("max-width:560px");
    expect(e.html).toContain("align=\"center\"");
    expect(e.html.match(/<body/g)).toHaveLength(1);
    expect(e.html).not.toMatch(/<style|<script|<link|@import|@font-face|url\(/i);
    expect(e.html).toContain("Georgia");
    expect(e.html).toContain("#003594"); // the app's blue on the filled and outlined pill
    expect(e.html).toContain("border-radius:25px");
  });
});

describe("scheduleEmail", () => {
  const base = { toFirstName: "Lucía", otherFirstName: "Pepe", whenIso: "2026-12-13T15:00:00Z", meetingUrl: "https://meet.test/abc-def", stopUrl: "https://routes.test/mentor/r/tok/optout", canReply: true };
  it("the mentor's copy: greeting, Madrid time, 20 minutes, meeting url, reply line naming the seeker, stop link", () => {
    const e = scheduleEmail(base);
    expect(e.subject).toBe("Vuestra charla en Routes: domingo 13 de diciembre, 16:00");
    expect(e.text.startsWith("Routes\n\nHola, Lucía:")).toBe(true);
    expect(e.text).toContain("vuestra charla de 20 minutos: domingo 13 de diciembre, 16:00 (hora de Madrid)");
    expect(e.text).not.toContain("30 minutos");
    expect(e.text).toContain("https://meet.test/abc-def");
    expect(e.text).toContain("Si quieres escribirle antes, responde a este email: le llegará a Pepe.");
    expect(e.text).toContain("Routes es un agente de IA, no una persona. Si no quieres recibir más mensajes de Routes: https://routes.test/mentor/r/tok/optout");
    expect(e.html).toContain(`href="https://meet.test/abc-def"`);
    expect(e.html).toContain(`href="https://routes.test/mentor/r/tok/optout"`);
    expect(e.html).toContain("le llegará a Pepe.");
  });
  it("the seeker's copy has no stop link and no /mentor/ url at all, in text and html", () => {
    const e = scheduleEmail({ ...base, toFirstName: "Pepe", otherFirstName: "Lucía", stopUrl: null });
    for (const part of [e.text, e.html]) {
      expect(part).not.toContain("/mentor/");
      expect(part).not.toContain("más mensajes");
      expect(part).toContain("Routes es un agente de IA, no una persona.");
      expect(part).toContain("le llegará a Lucía.");
    }
    expect(e.text.startsWith("Routes\n\nHola, Pepe:")).toBe(true);
    expect(e.text).toContain("https://meet.test/abc-def");
    expect(e.html).not.toContain("href=\"https://routes.test");
  });
  it("names 'esta persona' without a name, drops the reply line when the other side cannot be written to, and greets bare without a name", () => {
    expect(scheduleEmail({ ...base, otherFirstName: null }).text).toContain("le llegará a esta persona.");
    const none = scheduleEmail({ ...base, canReply: false });
    expect(none.text).not.toContain("responde a este email");
    expect(none.html).not.toContain("responde a este email");
    expect(scheduleEmail({ ...base, toFirstName: null }).text.startsWith("Routes\n\nHola:\n")).toBe(true);
  });
  it("has the same frame as the intro: wordmark, one pill button to the meeting link, at most 560px, no external resources", () => {
    const e = scheduleEmail(base);
    expect(e.html).toContain(">Routes</td>");
    expect(e.html).toContain("Entrar a la charla");
    expect(e.html.match(/<a href="https:\/\/meet\.test\/abc-def"/g)).toHaveLength(1);
    expect(e.html).toContain("border-radius:25px");
    expect(Math.max(...widths(e.html))).toBeLessThanOrEqual(560);
    expect(e.html).not.toMatch(/<style|<script|<link|<img|@import|url\(/i);
    expect(e.text.startsWith("Routes\n\n")).toBe(true);
  });
  it("neither copy, in text or html, carries a /mentor/ link (the stop link of the mentor's copy is the pool's /mentor/r/... one only when given)", () => {
    const seeker = scheduleEmail({ ...base, toFirstName: "Pepe", otherFirstName: "Lucía", stopUrl: null });
    expect(seeker.text + seeker.html).not.toContain("/mentor/");
    const mentor = scheduleEmail({ ...base, stopUrl: null });
    expect(mentor.text + mentor.html).not.toContain("/mentor/");
    expect(mentor.html).not.toContain("más mensajes");
  });
});

