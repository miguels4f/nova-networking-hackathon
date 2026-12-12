// The two emails the agent sends (docs/IDEA.md, step 4 and "Reglas"): pure functions, Spanish copy, no I/O.
// Every email says it comes from an AI agent; the mentor's says how to stop receiving messages. Data and draft text are
// escaped in the html; the plain-text part is the same content in the same order without markup.
// The html follows the app's look (web/index.html: Comillas blue and gold, serif headlines, pill buttons, rounded cards) with
// email-safe markup only: one centred table of at most 560px, inline styles, no external CSS, fonts, scripts or remote
// resources except the seeker's Google picture.
import type { IntroCard } from "./intro";
import { googlePicture } from "./text";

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

// The app's palette and type (web/index.html :root). Georgia stands in for 'New York' where it is missing.
const C = { gold: "#ffb81c", ink: "#192a6b", blue: "#003594", grey: "#53565a", line: "#e6eaf1", tint: "#edf3ff", cardBg: "#f3f7ff", cardLine: "#d5e1fc", page: "#e6ebf2", text: "#14263a" };
const SERIF = "'New York',Georgia,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";

/** Plain text to html: blank lines split paragraphs, single newlines become <br>. */
const paragraphs = (s: string) =>
  s.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => `<p style="margin:0 0 12px">${esc(b).replace(/\n/g, "<br>")}</p>`).join("\n");

const pill = (url: string, label: string, primary: boolean) =>
  `<a href="${esc(url)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 22px;border-radius:25px;text-decoration:none;font-weight:600;font-size:15px;` +
  (primary ? `background:${C.blue};border:2px solid ${C.blue};color:#ffffff` : `background:#ffffff;border:2px solid ${C.blue};color:${C.blue}`) + `">${esc(label)}</a>`;

const wordmark =
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td width="30" height="30" align="center" valign="middle" style="width:30px;height:30px;border-radius:15px;background:${C.gold};color:${C.ink};font:normal 18px/30px ${SERIF}">R</td>` +
  `<td style="padding-left:10px;font:normal 24px/1 ${SERIF};letter-spacing:-0.5px;color:${C.ink}">Routes</td></tr></table>`;

/** One row of the frame. */
const row = (inner: string, pad = "0 24px 14px") => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

/** The frame both emails share: the wordmark, the rows, and the small grey footer (each footer entry is already html). */
function frame(title: string, rows: string[], footerLines: string[]): string {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:20px 12px;background:${C.page}">
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border-radius:22px;font:15px/1.5 ${SANS};color:${C.text}">
${row(wordmark, "22px 24px 16px")}
${rows.join("\n")}
${row(`<p style="margin:0;padding-top:12px;border-top:1px solid ${C.line};font-size:12px;line-height:1.5;color:${C.grey}">${footerLines.join("<br>")}</p>`, "4px 24px 22px")}
</table>
</body></html>`;
}

const stopLink = (url: string) => `<a href="${esc(url)}" style="color:${C.grey}">dejar de recibir mensajes</a>`;

/** The round photo, or a round initial when there is no (valid) picture. */
function avatar(card: IntroCard): string {
  const pic = googlePicture(card.picture);
  const name = card.firstName || "";
  if (pic) return `<img src="${esc(pic)}" width="64" height="64" alt="${esc(name || "Foto de perfil")}" style="display:block;width:64px;height:64px;border-radius:32px;border:0;object-fit:cover;background:${C.tint}">`;
  const initial = Array.from(name)[0]?.toUpperCase() ?? "?";
  return `<div style="width:64px;height:64px;border-radius:32px;background:${C.gold};color:${C.ink};text-align:center;font:normal 28px/64px ${SERIF}">${esc(initial)}</div>`;
}

/** Who is asking: photo, first name, role and city, studies, where they want to get to. */
function cardHtml(card: IntroCard): string {
  const small = (t: string) => `<div style="font-size:14px;line-height:1.4;color:${C.grey}">${esc(t)}</div>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:${C.cardBg};border:1px solid ${C.cardLine};border-radius:18px"><tr>` +
    `<td width="64" valign="top" style="width:64px;padding:16px 0 16px 16px">${avatar(card)}</td>` +
    `<td valign="top" style="padding:16px">` +
    `<div style="font:normal 22px/1.15 ${SERIF};letter-spacing:-0.4px;color:${C.ink};margin:0 0 4px">${esc(card.firstName || "Una persona")}</div>` +
    (card.line ? small(card.line) : "") + (card.studies ? small(card.studies) : "") +
    `<div style="font-size:14px;line-height:1.4;font-weight:600;color:${C.ink};margin-top:6px">Quiere llegar a ${esc(card.destination)}</div>` +
    `</td></tr></table>`;
}

const cardText = (card: IntroCard) =>
  [card.firstName || "Una persona", card.line, card.studies ?? "", `Quiere llegar a ${card.destination}`].filter(Boolean).join("\n");

export type IntroInput = {
  mentorFirstName: string | null;
  subject: string;
  intro: string; // "Soy el agente de Routes... <Nombre> quiere hablar contigo."
  why: string; // why you: the mentor's path against the seeker's
  ask: string; // the 20 minutes and the way out
  seeker: IntroCard;
  cited: { text: string }[]; // at most 3 are shown
  acceptUrl: string;
  declineUrl: string;
  onboardingUrl: string | null; // only the first time we write to this mentor
  contactOrigin: string;
  stopUrl: string;
};

/** The first email to a mentor: who is asking (photo and first name), why this mentor, what they have in common, the ask and the two answer links. */
export function introEmail(x: IntroInput): Rendered {
  const greeting = x.mentorFirstName ? `Hola, ${x.mentorFirstName}:` : "Hola:";
  const cited = x.cited.slice(0, 3).map((c) => c.text);
  const commonTitle = "En común";
  const onboardingText = x.onboardingUrl ? `Es la primera vez que te escribimos. Si te apetece, revisa tu perfil de mentor (dos minutos): ${x.onboardingUrl}` : "";

  const text = [
    "Routes",
    `${greeting}\n${x.intro.trim()}`,
    cardText(x.seeker),
    x.why.trim(),
    cited.length ? `${commonTitle}\n${cited.map((c) => `- ${c}`).join("\n")}` : "",
    x.ask.trim(),
    `Sí, acepto: ${x.acceptUrl}\nNo, gracias: ${x.declineUrl}`,
    `--\n${[onboardingText, x.contactOrigin, AGENT_LINE, `Si no quieres recibir más mensajes: ${x.stopUrl}`].filter(Boolean).join("\n")}`,
  ].filter(Boolean).join("\n\n");

  const html = frame(x.subject, [
    row(`<p style="margin:0 0 4px;font:normal 20px/1.25 ${SERIF};color:${C.ink}">${esc(greeting)}</p><p style="margin:0">${esc(x.intro.trim())}</p>`),
    row(cardHtml(x.seeker)),
    row(paragraphs(x.why), "0 24px 2px"),
    cited.length
      ? row(`<p style="margin:0 0 4px;font:normal 17px/1.3 ${SERIF};color:${C.ink}">${commonTitle}</p><ul style="margin:0;padding-left:20px">${cited.map((c) => `<li style="margin:0 0 3px">${esc(c)}</li>`).join("")}</ul>`)
      : "",
    row(paragraphs(x.ask), "0 24px 6px"),
    row(`${pill(x.acceptUrl, "Sí, acepto", true)}${pill(x.declineUrl, "No, gracias", false)}`, "0 24px 10px"),
  ].filter(Boolean), [
    x.onboardingUrl ? `Es la primera vez que te escribimos. Si te apetece, <a href="${esc(x.onboardingUrl)}" style="color:${C.grey}">revisa tu perfil de mentor</a> (dos minutos).` : "",
    esc(x.contactOrigin),
    esc(AGENT_LINE),
    `Si no quieres recibir más mensajes: ${stopLink(x.stopUrl)}`,
  ].filter(Boolean));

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

  const text = ["Routes", greeting, intro, `Entra aquí a esa hora: ${x.meetingUrl}`, reply, `--\n${[AGENT_LINE, stop].filter(Boolean).join(" ")}`].filter(Boolean).join("\n\n");
  const html = frame(`Vuestra charla en Routes: ${when}`, [
    row(`<p style="margin:0 0 4px;font:normal 20px/1.25 ${SERIF};color:${C.ink}">${esc(greeting)}</p>${paragraphs(intro)}`),
    row(pill(x.meetingUrl, "Entrar a la charla", true), "0 24px 6px"),
    reply ? row(paragraphs(reply)) : "",
  ].filter(Boolean), [esc(AGENT_LINE), x.stopUrl ? `Si no quieres recibir más mensajes de Routes: ${stopLink(x.stopUrl)}` : ""].filter(Boolean));

  return { subject: `Vuestra charla en Routes: ${when}`, text, html };
}
