import { describe, expect, it } from "vitest";
import { esc, introEmail, scheduleEmail, whenText, type IntroInput } from "../src/mailText";

const intro: IntroInput = {
  mentorFirstName: "Lucía",
  subject: "De gestora a producto: ¿una charla?",
  top: "Hola:\nSoy el agente de Routes, un asistente con IA.\n\nTe escribo porque empezaste como gestora.",
  bottom: "¿Le contarías un poco tu experiencia?\nSin presión.",
  cited: [{ text: "Misma carrera: Grado en ADE" }, { text: "Hizo el salto hace 2 años" }],
  acceptUrl: "https://routes.test/m/accept?t=AAA&x=1",
  declineUrl: "https://routes.test/m/decline?t=BBB",
  onboardingUrl: "https://routes.test/mentor/CCC",
  contactOrigin: "Sacamos tu contacto de la base de datos de Nova.",
  stopUrl: "https://routes.test/m/stop?t=DDD",
};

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
      expect(part).toContain("Lo que tenéis en común (de tu perfil):");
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

  it("replaces the draft's greeting with the mentor's name, or a bare one", () => {
    expect(e.text.startsWith("Hola, Lucía:\n\nSoy el agente de Routes")).toBe(true);
    expect(e.text.match(/Hola/g)).toHaveLength(1);
    const anon = introEmail({ ...intro, mentorFirstName: null, top: "Hola, Pepe:\nSoy el agente." });
    expect(anon.text.startsWith("Hola:\n\nSoy el agente.")).toBe(true);
    expect(anon.text).not.toContain("Pepe");
  });

  it("adds the onboarding line only with a url, and leaves out an empty common section", () => {
    const none = introEmail({ ...intro, onboardingUrl: null, cited: [] });
    expect(none.text).not.toContain("primera vez");
    expect(none.html).not.toContain("primera vez");
    expect(none.text).not.toContain("Lo que tenéis en común");
    expect(e.text).toContain("Es la primera vez que te escribimos.");
  });

  it("escapes data and draft text in the html and turns newlines into paragraphs", () => {
    const x = introEmail({ ...intro, top: "Hola:\nLinea <b>1</b>\n\nOtro", cited: [{ text: "<script>alert(1)</script>" }], bottom: "a & b" });
    expect(x.html).not.toContain("<script>");
    expect(x.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(x.html).toContain("Linea &lt;b&gt;1&lt;/b&gt;");
    expect(x.html).toContain("a &amp; b");
    expect(x.html).toContain("<p");
    expect(x.text).toContain("<script>alert(1)</script>");
  });
});

describe("scheduleEmail", () => {
  const base = { toFirstName: "Lucía", otherFirstName: "Pepe", whenIso: "2026-12-13T15:00:00Z", meetingUrl: "https://meet.test/abc-def", stopUrl: "https://routes.test/mentor/r/tok/optout", canReply: true };
  it("the mentor's copy: greeting, Madrid time, 20 minutes, meeting url, reply line naming the seeker, stop link", () => {
    const e = scheduleEmail(base);
    expect(e.subject).toBe("Vuestra charla en Routes: domingo 13 de diciembre, 16:00");
    expect(e.text.startsWith("Hola, Lucía:")).toBe(true);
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
    expect(e.text.startsWith("Hola, Pepe:")).toBe(true);
    expect(e.text).toContain("https://meet.test/abc-def");
    expect(e.html).not.toContain("href=\"https://routes.test");
  });
  it("names 'esta persona' without a name, drops the reply line when the other side cannot be written to, and greets bare without a name", () => {
    expect(scheduleEmail({ ...base, otherFirstName: null }).text).toContain("le llegará a esta persona.");
    const none = scheduleEmail({ ...base, canReply: false });
    expect(none.text).not.toContain("responde a este email");
    expect(none.html).not.toContain("responde a este email");
    expect(scheduleEmail({ ...base, toFirstName: null }).text.startsWith("Hola:\n")).toBe(true);
  });
});
