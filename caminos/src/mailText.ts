// The two emails the agent sends (docs/IDEA.md, step 4 and "Reglas"): pure functions, English copy, no I/O.
// Every email says it comes from an AI agent; the mentor's says how to stop receiving messages. Data and draft text are
// escaped in the html; the plain-text part is the same content in the same order without markup.
// The html follows the app's look (the green design system of community/style.css: light mint page, the green Routes logo,
// serif headlines in ink, a white rounded card, teal pill buttons) with email-safe markup only: one centred table of at most 560px (inside an MSO-only fixed 560px table, so
// Outlook on Windows, which ignores max-width, does not stretch it), inline styles, a light colour scheme, no external CSS,
// fonts or scripts, and no CSS background images. Remote images: the seeker's Google picture and the Routes logo (a PNG on
// PUBLIC_URL, only when that is a public https URL; otherwise the text wordmark).
import { CALL_MINUTES, type IntroCard } from "./intro";
import { googlePicture } from "./text";

export type Rendered = { subject: string; text: string; html: string };

const AGENT_LINE = "Routes is an AI assistant, not a person.";

/** HTML escape for text from data or from the draft. */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** "Sunday 13 December, 16:00" in Madrid time. */
export function whenText(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("weekday")} ${p("day")} ${p("month")}, ${p("hour")}:${p("minute")}`;
}

// The app's palette and type (community/style.css :root, the green design system). Georgia stands in for 'New York' where it
// is missing. Mail clients ignore CSS variables, so the tokens are copied here: mint = --gold, teal = --blue, cta = the solid end
// of --cta (Outlook drops gradients, so the solid colour alone must read as the button).
const C = {
  mint: "#a7f3d0", emerald: "#10b981", ink: "#123737", teal: "#005e52", cta: "#066756", ctaFrom: "#0c8971", grey: "#475e5b",
  line: "#d3e2da", tint: "#e0f0e9", cardBg: "#f1f9f5", page: "#eef6f2",
};
const SERIF = "'New York',Georgia,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";

/** Plain text to html: blank lines split paragraphs, single newlines become <br>. */
const paragraphs = (s: string) =>
  s.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => `<p style="margin:0 0 12px">${esc(b).replace(/\n/g, "<br>")}</p>`).join("\n");

/**
 * A pill button: the link inside a one-cell table whose bgcolor carries the colour where a client drops the link's styles
 * (Outlook). Primary: solid teal with the app's CTA gradient on top for clients that draw it. Secondary: teal outline.
 */
const pill = (url: string, label: string, primary: boolean) => {
  const bg = primary ? C.cta : "#ffffff";
  const a = `<a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:25px;text-decoration:none;font-weight:600;font-size:15px;` +
    (primary
      ? `background:${C.cta};background-image:linear-gradient(135deg,${C.ctaFrom} 0%,${C.cta} 100%);box-shadow:0 8px 20px rgba(6,103,86,0.22);border:2px solid ${C.cta};color:#ffffff`
      : `background:#ffffff;border:2px solid ${C.teal};color:${C.teal}`) + `">${esc(label)}</a>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;margin:0 8px 8px 0;vertical-align:top"><tr>` +
    `<td bgcolor="${bg}" style="border-radius:25px;background:${bg}">${a}</td></tr></table>`;
};

const wordmark =
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td width="30" height="30" align="center" valign="middle" style="width:30px;height:30px;border-radius:15px;background:${C.mint};color:${C.ink};font:normal 18px/30px ${SERIF}">R</td>` +
  `<td style="padding-left:10px;font:normal 24px/1 ${SERIF};letter-spacing:-0.5px;color:${C.teal}">Routes</td></tr></table>`;

/**
 * The absolute url of the Routes logo for mail (/comunidad/assets/routes-mail-green.png: the app's green routes-green.png cropped
 * to the artwork, 166x88, 4 KB, shown at 83x44; a PNG because Gmail does not render SVG; a new name rather than a new
 * routes-mail.png, because mails already sent point at that one and mail proxies cache by URL),
 * built from PUBLIC_URL without doubling slashes. null unless PUBLIC_URL is a public https URL: a laptop (http, localhost,
 * a private address) must never send an image that cannot load, so the mail falls back to the text wordmark.
 */
export function logoUrl(publicUrl: string | undefined = process.env.PUBLIC_URL): string | null {
  let u: URL;
  try { u = new URL((publicUrl ?? "").trim()); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || !host.includes(".") || host.endsWith(".local") || host.endsWith(".localhost") || /^(10|127)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}/comunidad/assets/routes-mail-green.png`;
}

/**
 * The header: the app's pill (white, thin border) with the logo and the name, "Routes". The mail logo is already cropped to the
 * artwork, so no client has to support overflow tricks.
 */
function header(): string {
  const logo = logoUrl();
  if (!logo) return wordmark;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${C.line};border-radius:30px"><tr>` +
    `<td style="padding:5px 2px 5px 14px">` +
    `<img src="${esc(logo)}" alt="Routes" width="83" height="44" style="display:block;width:83px;height:44px;border:0"></td>` +
    `<td style="padding:0 18px 0 8px;font:700 16px/1 ${SANS};letter-spacing:-0.3px;color:${C.teal};white-space:nowrap">Routes</td></tr></table>`;
}

/** One row of the card. */
const row = (inner: string, pad = "0 26px 14px") => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

/** The greeting as the card's serif heading, under a short mint marker (the app's mint highlight on the title). */
const greetingHtml = (greeting: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="44" height="5" bgcolor="${C.mint}" style="width:44px;height:5px;line-height:5px;font-size:0;border-radius:3px;background:${C.mint}">&nbsp;</td></tr></table>` +
  `<p style="margin:12px 0 6px;font:normal 26px/1.15 ${SERIF};letter-spacing:-0.5px;color:${C.ink}">${esc(greeting)}</p>`;

/**
 * The frame every email shares: the Routes header on the light page, the rows inside a white rounded card (like the entry
 * screen's sign-in card), and the small grey footer under the card (each footer entry is already html).
 * Outlook on Windows (Word rendering) ignores max-width, so an MSO-only conditional table fixes the width at 560px there.
 */
function frame(title: string, rows: string[], footerLines: string[]): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(title)}</title></head>
<body bgcolor="${C.page}" style="margin:0;padding:20px 12px;background:${C.page}">
<!--[if mso]><table role="presentation" align="center" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;font:15px/1.55 ${SANS};color:${C.ink}">
<tr><td style="padding:6px 0 16px">${header()}</td></tr>
<tr><td style="padding:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;background:#ffffff;border:1px solid ${C.line};border-radius:24px;box-shadow:0 10px 26px rgba(6,103,86,0.10)">
<tr><td style="padding:0;font-size:0;line-height:12px;height:12px">&nbsp;</td></tr>
${rows.join("\n")}
<tr><td style="padding:0;font-size:0;line-height:10px;height:10px">&nbsp;</td></tr>
</table>
</td></tr>
<tr><td style="padding:16px 6px 6px;font-size:12px;line-height:1.5;color:${C.grey}">${footerLines.join("<br>")}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</body></html>`;
}

const stopLink = (url: string) => `<a href="${esc(url)}" style="color:${C.grey};text-decoration:underline">stop receiving messages</a>`;

/** The round photo, or a round initial when there is no (valid) picture. */
function avatar(card: IntroCard): string {
  const pic = googlePicture(card.picture);
  const name = card.firstName || "";
  if (pic) return `<img src="${esc(pic)}" width="64" height="64" alt="${esc(name || "Profile picture")}" style="display:block;width:64px;height:64px;border-radius:32px;border:0;object-fit:cover;background:${C.tint}">`;
  const initial = Array.from(name)[0]?.toUpperCase() ?? "?";
  return `<div style="width:64px;height:64px;border-radius:32px;background:${C.mint};color:${C.ink};text-align:center;font:normal 28px/64px ${SERIF}">${esc(initial)}</div>`;
}

/** Who is asking: photo, first name, role and city, studies, where they want to get to. */
function cardHtml(card: IntroCard): string {
  const small = (t: string) => `<div style="font-size:14px;line-height:1.4;color:${C.grey}">${esc(t)}</div>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.cardBg}" style="width:100%;background:${C.cardBg};border:1px solid ${C.line};border-radius:18px"><tr>` +
    `<td width="64" valign="top" style="width:64px;padding:16px 0 16px 16px">${avatar(card)}</td>` +
    `<td valign="top" style="padding:16px">` +
    `<div style="font:normal 22px/1.15 ${SERIF};letter-spacing:-0.4px;color:${C.ink};margin:0 0 4px">${esc(card.firstName || "Someone")}</div>` +
    (card.line ? small(card.line) : "") + (card.studies ? small(card.studies) : "") +
    `<div style="font-size:14px;line-height:1.4;font-weight:600;color:${C.teal};margin-top:6px">Wants to move into ${esc(card.destination)}</div>` +
    `</td></tr></table>`;
}

const cardText = (card: IntroCard) =>
  [card.firstName || "Someone", card.line, card.studies ?? "", `Wants to move into ${card.destination}`].filter(Boolean).join("\n");

export type IntroInput = {
  mentorFirstName: string | null;
  subject: string;
  intro: string; // "I'm Routes, ... <Name> would like to talk to you."
  why: string; // why you: the mentor's path against the seeker's
  own?: string | null; // the seeker's own introduction (cleanIntroMessage): shown in their words, as a quote, in place of why
  ask: string; // the 30 minutes and the way out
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
  const greeting = x.mentorFirstName ? `Hello ${x.mentorFirstName},` : "Hello,";
  const cited = x.cited.slice(0, 3).map((c) => c.text);
  const commonTitle = "What you have in common";
  const onboardingText = x.onboardingUrl ? `This is the first time we write to you. If you like, review your mentor profile (two minutes): ${x.onboardingUrl}` : "";
  const own = x.own?.trim() || "";
  const ownLabel = x.seeker.firstName ? `In ${x.seeker.firstName}'s own words` : "In their own words";
  const ownHtml =
    `<p style="margin:0 0 6px;font:600 12px/1.4 ${SANS};letter-spacing:0.5px;text-transform:uppercase;color:${C.grey}">${esc(ownLabel)}</p>` +
    `<div style="border-left:3px solid ${C.emerald};background:${C.tint};border-radius:0 12px 12px 0;padding:12px 16px 2px">${paragraphs(own)}</div>`;

  const text = [
    "Routes",
    `${greeting}\n${x.intro.trim()}`,
    cardText(x.seeker),
    own ? `${ownLabel}:\n${own}` : x.why.trim(),
    cited.length ? `${commonTitle}\n${cited.map((c) => `- ${c}`).join("\n")}` : "",
    x.ask.trim(),
    `Yes, I accept: ${x.acceptUrl}\nNo, thanks: ${x.declineUrl}`,
    `--\n${[onboardingText, x.contactOrigin, AGENT_LINE, `If you don't want to receive more messages: ${x.stopUrl}`].filter(Boolean).join("\n")}`,
  ].filter(Boolean).join("\n\n");

  const html = frame(x.subject, [
    row(`${greetingHtml(greeting)}<p style="margin:0">${esc(x.intro.trim())}</p>`),
    row(cardHtml(x.seeker)),
    own ? row(ownHtml, "0 26px 14px") : row(paragraphs(x.why), "0 26px 2px"),
    cited.length
      ? row(`<p style="margin:0 0 4px;font:normal 20px/1.3 ${SERIF};letter-spacing:-0.3px;color:${C.ink}">${commonTitle}</p><ul style="margin:0;padding-left:20px">${cited.map((c) => `<li style="margin:0 0 3px">${esc(c)}</li>`).join("")}</ul>`)
      : "",
    row(paragraphs(x.ask), "0 26px 6px"),
    row(`${pill(x.acceptUrl, "Yes, I accept", true)}${pill(x.declineUrl, "No, thanks", false)}`, "0 26px 10px"),
  ].filter(Boolean), [
    x.onboardingUrl ? `This is the first time we write to you. If you like, <a href="${esc(x.onboardingUrl)}" style="color:${C.grey};text-decoration:underline">review your mentor profile</a> (two minutes).` : "",
    esc(x.contactOrigin),
    esc(AGENT_LINE),
    `If you don't want to receive more messages: ${stopLink(x.stopUrl)}`,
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
  const greeting = x.toFirstName ? `Hello ${x.toFirstName},` : "Hello,";
  const intro = `This is Routes, an AI assistant. Your ${CALL_MINUTES}-minute chat now has a date: ${when} (Madrid time).`;
  const reply = x.canReply ? `If you want to write before the chat, reply to this email: it will reach ${x.otherFirstName || "the other person"}.` : "";
  const stop = x.stopUrl ? `If you don't want to receive more messages from Routes: ${x.stopUrl}` : "";

  const text = ["Routes", greeting, intro, `Join here at that time: ${x.meetingUrl}`, reply, `--\n${[AGENT_LINE, stop].filter(Boolean).join(" ")}`].filter(Boolean).join("\n\n");
  const html = frame(`Your Routes chat: ${when}`, [
    row(`${greetingHtml(greeting)}${paragraphs(intro)}`),
    row(pill(x.meetingUrl, "Join the chat", true), "0 26px 6px"),
    reply ? row(paragraphs(reply)) : "",
  ].filter(Boolean), [esc(AGENT_LINE), x.stopUrl ? `If you don't want to receive more messages from Routes: ${stopLink(x.stopUrl)}` : ""].filter(Boolean));

  return { subject: `Your ${CALL_MINUTES}-minute Routes chat: ${when}`, text, html };
}

// ---- Reminders, the cancel notice and the profile refresh (caminos/src/reminders.ts) ----------------------------

export type IntroReminderInput = {
  mentorFirstName: string | null;
  seekerFirstName: string | null;
  subject: string | null; // the original subject: the reminder is "Reminder: <subject>"
  acceptUrl: string;
  declineUrl: string;
  onboardingUrl: string | null; // only when this mentor is still at their first mail
  contactOrigin: string;
  stopUrl: string;
};

/** The one reminder a mentor gets for an intro (never a third mail). Same links as the intro, shorter text. */
export function introReminderEmail(x: IntroReminderInput): Rendered {
  const greeting = x.mentorFirstName ? `Hello ${x.mentorFirstName},` : "Hello,";
  const subject = (x.subject?.trim() ? `Reminder: ${x.subject.trim()}` : "A quick reminder from Routes").slice(0, 200);
  const body =
    `A few days ago I wrote to you on behalf of ${x.seekerFirstName || "someone"}, who would love ${CALL_MINUTES} minutes to hear how you made your move. ` +
    `No pressure at all: if now is not a good time, just let me know and they will never receive a rejection.`;
  const onboardingText = x.onboardingUrl ? `This is the first time we write to you. If you like, review your mentor profile (two minutes): ${x.onboardingUrl}` : "";

  const text = [
    "Routes",
    `${greeting}\n${body}`,
    `Yes, I accept: ${x.acceptUrl}\nNo, thanks: ${x.declineUrl}`,
    `--\n${[onboardingText, x.contactOrigin, AGENT_LINE, `If you don't want to receive more messages: ${x.stopUrl}`].filter(Boolean).join("\n")}`,
  ].join("\n\n");

  const html = frame(subject, [
    row(`${greetingHtml(greeting)}${paragraphs(body)}`),
    row(`${pill(x.acceptUrl, "Yes, I accept", true)}${pill(x.declineUrl, "No, thanks", false)}`, "0 26px 10px"),
  ], [
    x.onboardingUrl ? `This is the first time we write to you. If you like, <a href="${esc(x.onboardingUrl)}" style="color:${C.grey};text-decoration:underline">review your mentor profile</a> (two minutes).` : "",
    esc(x.contactOrigin),
    esc(AGENT_LINE),
    `If you don't want to receive more messages: ${stopLink(x.stopUrl)}`,
  ].filter(Boolean));

  return { subject, text, html };
}

export type MeetingReminderInput = {
  toFirstName: string | null;
  otherFirstName: string | null;
  whenIso: string;
  meetingUrl: string;
  cancelUrl: string;
  confirmUrl?: string | null; // "I'll be there": the attendance confirmation the day before; no button without it
  stopUrl: string | null; // the mentor's copy only
};

/**
 * The reminder about 24 hours before a call ("Coming up", not "Tomorrow": it can land a day and a few hours ahead), to ONE side.
 * With a confirmUrl the primary button is "I'll be there" and the join link becomes the outlined one; the one-click cancel stays.
 */
export function meetingReminderEmail(x: MeetingReminderInput): Rendered {
  const when = whenText(x.whenIso);
  const other = x.otherFirstName || "the other person";
  const greeting = x.toFirstName ? `Hello ${x.toFirstName},` : "Hello,";
  const head = `Coming up: your ${CALL_MINUTES}-minute chat with ${other} at ${when} (Madrid time).`;
  const cancel = `Can't make it? Cancel in one click and we'll let ${other} know kindly.`;
  const stop = x.stopUrl ? `If you don't want to receive more messages from Routes: ${x.stopUrl}` : "";
  const subject = `Coming up: your ${CALL_MINUTES}-minute Routes chat with ${other}`.slice(0, 200);

  const text = ["Routes", greeting, head, x.confirmUrl ? `I'll be there: ${x.confirmUrl}` : "", `Join here at that time: ${x.meetingUrl}`, `${cancel}\n${x.cancelUrl}`, `--\n${[AGENT_LINE, stop].filter(Boolean).join(" ")}`].filter(Boolean).join("\n\n");
  const html = frame(subject, [
    row(`${greetingHtml(greeting)}${paragraphs(head)}`),
    row(x.confirmUrl ? `${pill(x.confirmUrl, "I'll be there", true)}${pill(x.meetingUrl, "Join the chat", false)}` : pill(x.meetingUrl, "Join the chat", true), "0 26px 6px"),
    row(paragraphs(cancel), "0 26px 6px"),
    row(pill(x.cancelUrl, "Cancel the chat", false), "0 26px 10px"),
  ], [esc(AGENT_LINE), x.stopUrl ? `If you don't want to receive more messages from Routes: ${stopLink(x.stopUrl)}` : ""].filter(Boolean));

  return { subject, text, html };
}

export type MeetingCancelledInput = {
  toFirstName: string | null;
  otherFirstName: string | null; // the one who cancelled
  whenIso: string;
  by: "mentor" | "seeker"; // who cancelled; the mail goes to the other side
  stopUrl: string | null; // the mentor's copy only
};

/** Tells the OTHER side that a call will not happen, kindly. */
export function meetingCancelledEmail(x: MeetingCancelledInput): Rendered {
  const when = whenText(x.whenIso);
  const greeting = x.toFirstName ? `Hello ${x.toFirstName},` : "Hello,";
  const text0 = x.by === "mentor"
    ? `${x.otherFirstName || "Your mentor"} can't make it to your chat on ${when} (Madrid time). These things happen, and it isn't about you. ` +
      `You can talk to someone else on your route in Routes.`
    : `${x.otherFirstName || "The person who asked"} can't make it to your chat on ${when} (Madrid time). Thank you for offering your time; ` +
      `we'll get in touch if someone else would like to talk.`;
  const stop = x.stopUrl ? `If you don't want to receive more messages from Routes: ${x.stopUrl}` : "";
  const subject = `Your Routes chat on ${when} is cancelled`;

  const text = ["Routes", greeting, text0, `--\n${[AGENT_LINE, stop].filter(Boolean).join(" ")}`].join("\n\n");
  const html = frame(subject, [
    row(`${greetingHtml(greeting)}${paragraphs(text0)}`),
  ], [esc(AGENT_LINE), x.stopUrl ? `If you don't want to receive more messages from Routes: ${stopLink(x.stopUrl)}` : ""].filter(Boolean));

  return { subject, text, html };
}

export type RefreshInput = { mentorFirstName: string | null; profileUrl: string; freshUrl: string; stopUrl: string };

/** Every 4 months (and every month until they answer): update the profile, or say it has not changed. */
export function refreshEmail(x: RefreshInput): Rendered {
  const greeting = x.mentorFirstName ? `Hello ${x.mentorFirstName},` : "Hello,";
  const body = "It's been a few months since you last checked your profile. People choose who to talk to from it, so it's worth keeping current.";
  const subject = "Is your path still up to date?";

  const text = [
    "Routes", `${greeting}\n${body}`,
    `Update my profile: ${x.profileUrl}\nMy path is still current: ${x.freshUrl}`,
    `--\n${[AGENT_LINE, `If you don't want to receive more messages: ${x.stopUrl}`].join("\n")}`,
  ].join("\n\n");
  const html = frame(subject, [
    row(`${greetingHtml(greeting)}${paragraphs(body)}`),
    row(`${pill(x.profileUrl, "Update my profile", true)}${pill(x.freshUrl, "My path is still current", false)}`, "0 26px 10px"),
  ], [esc(AGENT_LINE), `If you don't want to receive more messages: ${stopLink(x.stopUrl)}`]);

  return { subject, text, html };
}
