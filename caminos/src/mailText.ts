// The two emails the agent sends to mentors (docs/IDEA.md, step 4 and "Reglas"): pure functions, Spanish copy, no I/O.
// Every email says it comes from an AI agent and how to stop receiving messages. Data and draft text are
// escaped in the html; the plain-text part is the same content without markup.

export type Rendered = { subject: string; text: string; html: string };

const AGENT_LINE = "Routes es un agente de IA, no una persona.";

/** HTML escape for text from data or from the draft. */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** "domingo 13 de diciembre, 16:00" in Madrid time. */
export function whenText(iso: string): string {
  const parts = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("weekday")} ${p("day")} de ${p("month")}, ${p("hour")}:${p("minute")}`;
}

/** Plain text to html: blank lines split paragraphs, single newlines become <br>. */
const paragraphs = (s: string) =>
  s.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => `<p style="margin:0 0 14px">${esc(b).replace(/\n/g, "<br>")}</p>`).join("\n");

const button = (url: string, label: string, primary: boolean) =>
  `<a href="${esc(url)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold;` +
  (primary ? "background:#1a56db;color:#ffffff" : "background:#e5e7eb;color:#111827") + `">${esc(label)}</a>`;

const page = (inner: string) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#111827;max-width:560px">\n${inner}\n</div>`;

/** Small print; each entry is already html. */
const footer = (htmlLines: string[]) =>
  `<p style="margin:18px 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${htmlLines.join("<br>")}</p>`;
const stopLink = (url: string) => `<a href="${esc(url)}">dejar de recibir mensajes</a>`;

export type IntroInput = {
  mentorFirstName: string | null;
  subject: string;
  top: string; // the approved draft's top: starts with a greeting line
  bottom: string;
  cited: { text: string }[];
  acceptUrl: string;
  declineUrl: string;
  onboardingUrl: string | null;
  contactOrigin: string;
  stopUrl: string;
};

/** The first email to a mentor: the approved draft, what they have in common, and the two answer links. */
export function introEmail(x: IntroInput): Rendered {
  const greeting = x.mentorFirstName ? `Hola, ${x.mentorFirstName}:` : "Hola:";
  const lines = x.top.trim().split("\n");
  // The draft's first line is a greeting ("Hola:" or "Hola, <name>:"): ours replaces it. Without one, ours goes first.
  const rest = (/^\s*hola\b[^\n]*$/i.test(lines[0]) ? lines.slice(1) : lines).join("\n").trim();
  const cited = x.cited.map((c) => c.text);
  const commonTitle = "Lo que tenéis en común (de tu perfil):";
  const onboarding = x.onboardingUrl ? `Es la primera vez que te escribimos. Si te apetece, revisa tu perfil de mentor (dos minutos): ${x.onboardingUrl}` : "";
  const foot = [x.contactOrigin, AGENT_LINE, `Si no quieres recibir más mensajes: ${x.stopUrl}`];

  const text = [
    greeting,
    rest,
    cited.length ? `${commonTitle}\n${cited.map((c) => `- ${c}`).join("\n")}` : "",
    x.bottom.trim(),
    `Sí, acepto: ${x.acceptUrl}\nNo, gracias: ${x.declineUrl}`,
    onboarding,
    `--\n${foot.join("\n")}`,
  ].filter(Boolean).join("\n\n");

  const html = page([
    paragraphs(`${greeting}\n\n${rest}`),
    cited.length ? `<p style="margin:0 0 6px">${esc(commonTitle)}</p>\n<ul style="margin:0 0 14px;padding-left:20px">${cited.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : "",
    paragraphs(x.bottom),
    `<p style="margin:0 0 14px">${button(x.acceptUrl, "Sí, acepto", true)}${button(x.declineUrl, "No, gracias", false)}</p>`,
    x.onboardingUrl ? `<p style="margin:0 0 14px">Es la primera vez que te escribimos. Si te apetece, <a href="${esc(x.onboardingUrl)}">revisa tu perfil de mentor</a> (dos minutos).</p>` : "",
    footer([esc(x.contactOrigin), esc(AGENT_LINE), `Si no quieres recibir más mensajes: ${stopLink(x.stopUrl)}`]),
  ].filter(Boolean).join("\n"));

  return { subject: x.subject, text, html };
}

export type ScheduleInput = {
  toFirstName: string | null; // the person this copy is for
  otherFirstName: string | null; // the other side of the call, named in the reply line
  whenIso: string;
  meetingUrl: string;
  stopUrl: string | null; // the mentor's copy only: the seeker's copy never carries a mentor link
  canReply: boolean; // the other side can be written to by replying (the mail has a reply-to)
};

/** The email to ONE side once the call has a date. The mentor's copy has the stop link, the seeker's copy has no link but the meeting's. */
export function scheduleEmail(x: ScheduleInput): Rendered {
  const when = whenText(x.whenIso);
  const greeting = x.toFirstName ? `Hola, ${x.toFirstName}:` : "Hola:";
  const intro = `Os escribe el agente de Routes, un asistente con IA. Ya tenéis fecha para vuestra charla de 20 minutos: ${when} (hora de Madrid).`;
  const reply = x.canReply ? `Si quieres escribirle antes, responde a este email: le llegará a ${x.otherFirstName || "esta persona"}.` : "";
  const stop = x.stopUrl ? `Si no quieres recibir más mensajes de Routes: ${x.stopUrl}` : "";

  const text = [greeting, intro, `Entra aquí a esa hora: ${x.meetingUrl}`, reply, `--\n${[AGENT_LINE, stop].filter(Boolean).join(" ")}`].filter(Boolean).join("\n\n");
  const html = page([
    paragraphs(`${greeting}\n\n${intro}`),
    `<p style="margin:0 0 14px">${button(x.meetingUrl, "Entrar a la charla", true)}<br>Entra aquí a esa hora: <a href="${esc(x.meetingUrl)}">${esc(x.meetingUrl)}</a></p>`,
    reply ? paragraphs(reply) : "",
    footer([[esc(AGENT_LINE), x.stopUrl ? `Si no quieres recibir más mensajes de Routes: ${stopLink(x.stopUrl)}` : ""].filter(Boolean).join(" ")]),
  ].filter(Boolean).join("\n"));

  return { subject: `Vuestra charla en Routes: ${when}`, text, html };
}
