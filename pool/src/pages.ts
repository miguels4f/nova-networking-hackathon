import type { AskDay } from "./booking";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES, helpLabel } from "./types";

/** How long a seeker-mentor chat lasts (caminos/src/intro.ts CALL_MINUTES says the same in the emails). */
export const CALL_MINUTES = 30;

// HTML for the mentor pages (web.ts). Plain server-rendered pages in English with inline CSS and one small
// inline script for the browser call. Every value that comes from the store or the request goes through esc().
// Stored choices (help types) keep their Spanish values: only their labels here are English.

export const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type Ctx = {
  nonce: string;
  /** Where the forms of this page post to: /mentor/<token> (or /mentor/r/<token>). */
  base: string;
  /** Where the data on this page came from, in words. */
  sources: string[];
  /** The mentor's first name, if we have one. */
  firstName: string | null;
  /** A fixed message chosen from a whitelist (never a copy of the query string). */
  flash?: { kind: "ok" | "error"; text: string };
};

/**
 * The Routes mark, drawn after Javi's green logo (community/assets/routes-green.png): a dark dot and the dark path
 * that leads to a grey bar (where you are, among the grey roads you did not take), and the green roads that open
 * after it. Inline SVG with fixed colours, so the page CSP needs no img-src.
 */
const LOGO = `<svg class="mark" width="44" height="23" viewBox="-1 -1 109 57" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">\
<g stroke="#93a2ae" stroke-width="2.9"><path d="M54.9 1.5V54"/><path d="M13 26.3C18 24 20 21 22 19C26 15.5 29 15.8 32 15.5C36 15 38 12 40.5 10C43 8 46.5 7.5 53.6 7.5"/>\
<path d="M22 27.2C27 27 30 25 33 23C37 20 41 19 53.6 19"/><path d="M13 31.5C18 33.5 20 36 22 39C25 43 28 44 32 44C36 44 38 45.5 41 48C44 50.5 47 51 53.6 51"/><path d="M38.5 36.4C42 38.5 44 40.8 53.6 40.8"/></g>\
<circle cx="4.6" cy="29" r="3.6" fill="#11574c"/><path d="M8.6 29C14 29 17 28.6 21 30.6C26 33 30 36 36 33C40 30.5 43 28.2 53.6 28.2" stroke="#11574c" stroke-width="3.1"/>\
<g stroke="#20a07c" stroke-width="3.1"><path d="M56 28.2C63 28.2 66 23 69 18C73 12 75 12.5 79 11C83 10 85 8 88 5C92 1.5 97 1.1 105 1.1"/><path d="M64 28.2L76 28C82 28 84 25 87 22C91 18 94 16 105 16"/>\
<path d="M76 28.4C82 30 84 33 87 36C90 38.5 93 38.7 105 38.7"/><path d="M56 28.6C63 28.6 67 32 70 38C73 44 76 45 79 46C83 47 86 49 89 51C93 53 97 52.8 105 52.8"/></g></svg>`;

// Luminous Editorial Green (Javi's design system, community/style.css :root): ink #123737, the brand teal #005e52
// as the accent, mint #a7f3d0 as the highlight, green-grey lines, serif titles, a light aurora behind a frosted
// page, primary buttons in the CTA gradient and secondary ones as soft mint pills. Thin lines instead of boxes,
// spacing 4-32. The opt-out is a quiet grey button (red is only for risk) and stays visible.
const CSS = `
:root{color-scheme:light;accent-color:#005e52;--bg:#f6fcf9;--surface:#fff;--surface-2:#eef5f1;--glass:rgb(255 255 255 / .88);--ink:#123737;--muted:#475e5b;--line:#d3e2da;--line-strong:#b9cfc5;
--accent:#005e52;--on-accent:#fff;--accent-ink:#005e52;--accent-soft:#e0f0e9;--brand:#a7f3d0;--on-brand:#123737;--emerald:#10b981;
--cta:linear-gradient(135deg,#0c8971 0%,#066756 100%);--cta-shadow:0 10px 26px rgb(6 103 86 / .24);
--ok-bg:#dcf5ea;--ok-ink:#0b5e4f;--risk-bg:#fbeceb;--risk-ink:#a33734;--on-risk:#fff;--call-bg:#000;
--aurora:radial-gradient(115% 65% at 14% 5%,rgb(167 243 208 / .3) 0%,transparent 58%),radial-gradient(95% 60% at 92% 22%,rgb(153 246 228 / .24) 0%,transparent 55%),radial-gradient(110% 70% at 50% 96%,rgb(254 243 199 / .3) 0%,rgb(209 250 229 / .18) 46%,transparent 76%),linear-gradient(180deg,#f8fffc 0%,#f0faf6 55%,#f7fcfa 100%);
--font-body:-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",Roboto,Arial,sans-serif;--font-head:"New York",Georgia,"Times New Roman",serif;
--fs-xs:12px;--fs-s:14px;--fs-m:16px;--fs-l:20px;--fs-xl:28px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;
--r-btn:13px;--r-pill:999px;--tap:44px;--focus:0 0 0 3px rgb(16 185 129 / .4)}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font:var(--fs-m)/1.5 var(--font-body);color:var(--ink);background:var(--aurora) fixed,var(--bg)}
main{max-width:40rem;margin:0 auto;padding:var(--s5) var(--s4) var(--s6)}
@media (min-width:44rem){main{margin:var(--s6) auto;padding:var(--s6) var(--s6) var(--s5);background:var(--glass);border:1px solid rgb(255 255 255 / .7);border-radius:28px;box-shadow:0 24px 60px rgb(18 55 55 / .08),0 1px 0 rgb(255 255 255 / .9) inset}}
:focus-visible{outline:none;box-shadow:var(--focus)}
header.brand{display:flex;align-items:center;gap:9px;font:700 21px/1 var(--font-body);letter-spacing:-.04em;color:var(--accent);margin-bottom:var(--s5)}
header.brand svg{display:block;flex:none}
h1{font:400 var(--fs-xl)/1.15 var(--font-head);letter-spacing:-.01em;margin:0 0 var(--s4)}h2{font:400 var(--fs-l)/1.2 var(--font-head);margin:var(--s5) 0 var(--s2)}
section,fieldset{border:0;border-top:1px solid var(--line);padding:var(--s4) 0;margin:0}
section>p:first-child,fieldset>p:first-of-type{margin-top:0}
legend{font-weight:600;padding:var(--s4) 0 0;float:left;width:100%}legend+*{clear:both}
label{display:block;margin:var(--s2) 0}label.inline{display:inline-block;margin-right:var(--s4)}
input[type=text],input[type=tel],textarea{width:100%;font:inherit;color:inherit;min-height:var(--tap);padding:0 var(--s4);border:1px solid var(--line-strong);border-radius:var(--r-btn);background:var(--surface)}
input[type=text]:focus-visible,input[type=tel]:focus-visible,textarea:focus-visible{border-color:var(--emerald)}
button,a.button{font:inherit;font-weight:600;min-height:var(--tap);padding:0 var(--s5);margin:0 var(--s2) var(--s2) 0;border-radius:var(--r-pill);border:1px solid transparent;background:var(--cta);box-shadow:var(--cta-shadow);color:var(--on-accent);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
button.secondary,a.button.secondary{background:var(--accent-soft);box-shadow:none;color:var(--accent-ink);border-color:transparent}
button:hover,a.button:hover{filter:brightness(1.08)}button.secondary:hover,a.button.secondary:hover{filter:none;background:#d3eadf}
button:focus-visible,a.button:focus-visible{box-shadow:var(--focus)}
button.stop{background:transparent;box-shadow:none;border:0;padding:0;min-height:var(--tap);color:var(--muted);font-weight:400;text-decoration:underline}
button.stop:hover{filter:none;color:var(--ink)}
a{color:var(--accent-ink)}
.flash{padding:var(--s3) var(--s4);border-radius:var(--r-btn);margin:0 0 var(--s4)}.flash.ok{background:var(--ok-bg);color:var(--ok-ink)}.flash.error{background:var(--risk-bg);color:var(--risk-ink)}
.hint{color:var(--muted);font-size:var(--fs-s)}ul.plain{padding-left:var(--s5);margin:var(--s1) 0}
.rate{display:flex;gap:var(--s2);margin:var(--s2) 0}.rate label{flex:1;position:relative;margin:0}
.rate input{position:absolute;opacity:0;pointer-events:none}
.rate span{display:flex;align-items:center;justify-content:center;min-height:var(--tap);border:1px solid var(--line-strong);border-radius:var(--r-btn);background:var(--surface);font-weight:600;cursor:pointer}
.rate span:hover{background:var(--accent-soft)}
.rate input:checked+span{background:var(--cta);border-color:transparent;color:var(--on-accent);box-shadow:var(--cta-shadow)}.rate input:focus-visible+span{box-shadow:var(--focus)}
#log p{margin:var(--s2) 0;padding:var(--s2) var(--s3);border-radius:var(--r-btn)}#log p.agent{background:var(--accent-soft)}#log p.mentor{background:var(--surface-2)}
footer{margin-top:var(--s6);border-top:1px solid var(--line);padding-top:var(--s4);font-size:var(--fs-s);color:var(--muted)}
[hidden]{display:none!important}
`;

/** `css` and `js`: a page's own style and script, appended with the same nonce (the CSP allows nothing else). */
function layout(ctx: Ctx, title: string, body: string, opts: { script?: boolean; footer?: boolean; css?: string; js?: string } = {}): string {
  const footer =
    opts.footer === false
      ? ""
      : `<footer>
<p>Routes is an AI assistant, not a person. We help people who want to change careers talk to someone who already did. ${
          ctx.sources.length ? `Your data comes from: ${esc(ctx.sources.join("; "))}. ` : ""
        }You can ask us to stop writing to you at any time.</p>
<form method="post" action="${esc(ctx.base)}/optout"><button type="submit" class="stop">I don't want to receive more messages</button></form>
</footer>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style nonce="${esc(ctx.nonce)}">${CSS}${opts.css ?? ""}</style></head>
<body><main><header class="brand">${LOGO}Routes</header>
${ctx.flash ? `<div class="flash ${ctx.flash.kind}" role="status">${esc(ctx.flash.text)}</div>` : ""}
${body}
${footer}
</main>${opts.script ? `<script nonce="${esc(ctx.nonce)}">${CALL_SCRIPT}</script>` : ""}${opts.js ? `<script nonce="${esc(ctx.nonce)}">${opts.js}</script>` : ""}</body></html>`;
}

const hello = (ctx: Ctx) => `<h1>${ctx.firstName ? `Hello ${esc(ctx.firstName)}` : "Hello"}</h1>`;

// ---------------------------------------------------------------------------------------------
// Labels

export const AUDIENCE_LABEL: Record<(typeof AUDIENCES)[number], string> = {
  same_university: "People from my university",
  same_degree: "People with my degree",
  same_origin_sector: "People leaving my sector",
  same_city: "People in my city",
  same_language: "People who speak my language",
  career_changers: "People changing careers",
  students_recent_grads: "Students and recent graduates",
  anyone: "Anyone",
};


const CALLS_LABEL = (n: number) => (n === 0 ? "Paused: none for now" : n === 1 ? "1 a month" : `${n} a month`);
const CALL_CHOICES = [1, 2, 3, 5, 0].filter((n) => (CALLS_PER_MONTH as readonly number[]).includes(n));

export const MISSING_LABEL: Record<string, string> = {
  education: "your studies",
  current_job: "your current job",
  job_dates: "the dates of your jobs",
  city: "the city you live in",
};

const madridFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "Monday 14 December, 09:00" (Madrid time) for an ISO time. */
export const whenLabel = (iso: string): string => {
  const parts = madridFmt.formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("weekday")} ${p("day")} ${p("month")}, ${p("hour")}:${p("minute")}`;
};

// ---------------------------------------------------------------------------------------------
// Level B and ready

export type Known = { education: string[]; city: string | null; stages: { title: string; companyKind?: string; city?: string; from?: string; to?: string | null }[] };
export type Prefill = { helpTypes: string[]; topic: string; callsPerMonth: number | null; audience: string[] };

function knownBlock(k: Known): string {
  const stages = k.stages
    .map((s) => {
      const span = s.from ? `${s.from} to ${s.to === null ? "today" : s.to || "?"}` : "no dates";
      return `<li><strong>${esc(s.title)}</strong>${[s.companyKind, s.city].filter(Boolean).map((x) => ` · ${esc(x)}`).join("")} · ${esc(span)}</li>`;
    })
    .join("");
  return `<section><h2>What we already know about you</h2>
${k.education.length ? `<p>Studies:</p><ul class="plain">${k.education.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
${k.city ? `<p>City: ${esc(k.city)}</p>` : ""}
${stages ? `<p>Jobs:</p><ul class="plain">${stages}</ul>` : ""}</section>`;
}

const checks = (name: string, values: readonly string[], label: (v: string) => string, picked: string[]) =>
  values.map((v) => `<label><input type="checkbox" name="${name}" value="${esc(v)}"${picked.includes(v) ? " checked" : ""}> ${esc(label(v))}</label>`).join("");

const calls = (current: number | null, required: boolean) =>
  CALL_CHOICES.map((n) => `<label class="inline"><input type="radio" name="callsPerMonth" value="${n}"${current === n ? " checked" : ""}${required ? " required" : ""}> ${esc(CALLS_LABEL(n))}</label>`).join("");

/** `review`: the same form for a mentor who is already complete (the refresh mail's "Review your profile"); it posts to /profile. */
export function pageB(ctx: Ctx, known: Known, prefill: Prefill, opts: { review?: boolean } = {}): string {
  const review = !!opts.review;
  return layout(
    ctx,
    review ? "Routes: review your profile" : "Routes: confirm your mentor profile",
    `${review ? `<h1>Review your profile</h1>` : hello(ctx)}
<p>${review ? "This is what we hold about you and what you told us. Change what is no longer true and save. It takes two minutes." : "Routes connects people who want to change careers with people who already did, and asks you for a chat only when it fits. To start, confirm what we know about you and answer three questions. It takes two minutes."}</p>
${knownBlock(known)}
<form method="post" action="${esc(ctx.base)}/${review ? "profile" : "confirm"}">
<fieldset><legend>1. What can you help with?</legend>
${checks("helpTypes", HELP_TYPES, helpLabel, prefill.helpTypes)}
<label>A topic in one line (optional if you tick something above)<input type="text" name="topic" maxlength="300" value="${esc(prefill.topic)}"></label>
</fieldset>
<fieldset><legend>2. How many chats a month do you accept?</legend>${calls(prefill.callsPerMonth, true)}</fieldset>
<fieldset><legend>3. Whom do you prefer to help?</legend>${checks("audience", AUDIENCES, (v) => AUDIENCE_LABEL[v as keyof typeof AUDIENCE_LABEL], prefill.audience)}</fieldset>
<button type="submit">${review ? "Save" : "Confirm"}</button>
</form>`,
  );
}

/** "Is your path still current?": one button that POSTs to the same URL (a GET never changes anything). `profileUrl`: the review page. */
export const pageFresh = (ctx: Ctx, profileUrl: string): string =>
  layout(
    ctx,
    "Routes: is your path still current?",
    `<h1>Is your path still current?</h1><section><p>We ask every few months so the people who write to you meet your real path. If nothing has changed, one click is enough.</p>
<form method="post" action="${esc(ctx.base)}/fresh"><p><button type="submit">Yes, it's still current</button></p></form>
<p>Something changed? <a href="${esc(profileUrl)}">Review your profile</a>.</p></section>`,
  );

export const pageFreshDone = (ctx: Ctx, profileUrl: string): string =>
  layout(ctx, "Routes: thank you", `<h1>Thanks!</h1><section><p>Your profile stays as it is.</p><p><a href="${esc(profileUrl)}">Review your profile</a></p></section>`);

/** What a GET on a cancel link shows: one button that POSTs to the same URL. `action`: that URL. No names or contacts. */
export const pageCancelConfirm = (ctx: Ctx, when: string, action: string): string =>
  layout(
    ctx,
    "Routes: cancel your chat?",
    `<h1>Cancel your chat on ${esc(whenLabel(when))}?</h1><section><p>Madrid time. We will let the other person know.</p>
<form method="post" action="${esc(action)}"><p><button type="submit">Cancel the chat</button></p></form></section>`,
    { footer: false },
  );

/** The attendance page behind "I'll be there" in the reminder mail: one button. A GET shows it and changes nothing. */
export const pageAttendConfirm = (ctx: Ctx, when: string, action: string): string =>
  layout(
    ctx,
    "Routes: will you be there?",
    `<h1>Your chat is on ${esc(whenLabel(when))}</h1><section><p>Madrid time. One tap tells us you will be there.</p>
<form method="post" action="${esc(action)}"><p><button type="submit">I'll be there</button></p></form></section>`,
    { footer: false },
  );

export function pageReady(ctx: Ctx, current: number | null): string {
  return layout(
    ctx,
    "Routes: thank you",
    `${hello(ctx)}
<section><p>Thank you: your mentor profile is complete. When someone who is where you once were wants to talk to you, we will write with a request you can accept or decline.</p>
<p>You now accept: <strong>${esc(current == null ? "no limit chosen" : CALLS_LABEL(current))}</strong>.</p></section>
<form method="post" action="${esc(ctx.base)}/calls"><fieldset><legend>Do you want to change it or pause requests?</legend>${calls(current, true)}
<p><button type="submit" class="secondary">Save</button></p></fieldset></form>`,
  );
}

// ---------------------------------------------------------------------------------------------
// Level C

export type Booking = { when: string; channel: string; dueNow: boolean; started: boolean; expired: boolean };

const bookForm = (ctx: Ctx, slots: string[], label: string) =>
  `<form method="post" action="${esc(ctx.base)}/book"><fieldset><legend>${esc(label)}</legend>
${slots.map((s, i) => `<label><input type="radio" name="when" value="${esc(s)}"${i === 0 ? " checked" : ""} required> ${esc(whenLabel(s))}</label>`).join("")}
<label>Your phone (to remind you; with the +34 prefix or 9 digits)<input type="tel" name="phone" required maxlength="30" autocomplete="tel"></label>
<label><input type="checkbox" name="consent" value="yes" required> I agree that Routes uses this phone only for the call I am booking.</label>
<p><button type="submit">Book the call</button></p></fieldset></form>`;

const callConfig = (): string =>
  JSON.stringify({ helpTypes: HELP_TYPES.map((h) => ({ value: h, label: helpLabel(h) })), calls: CALL_CHOICES.map((n) => ({ value: n, label: CALLS_LABEL(n) })), audiences: AUDIENCES.map((a) => ({ value: a, label: AUDIENCE_LABEL[a] })) }).replace(/</g, "\\u003c");

export function pageC(ctx: Ctx, missing: string[], slots: string[], booking: Booking | null): string {
  const what = missing.map((m) => MISSING_LABEL[m]).filter(Boolean);
  const intro = `${hello(ctx)}
<p>Before we can suggest you to someone we still need ${what.length ? `to know ${what.map(esc).join(", ")}` : "one detail"}, plus your three mentor answers (what you help with, how many chats a month and whom you prefer to help). We sort it out in a short call with Routes, <strong>only at the time you choose</strong>: Routes never calls you at any other time. The call is by voice in this browser, and you can also type.</p>`;
  const live = booking && booking.channel === "web_voice";
  if (!booking || booking.expired) {
    return layout(ctx, "Routes: book your call", `${intro}${booking?.expired ? `<p class="hint">The time you booked (${esc(whenLabel(booking.when))}) has already passed. Choose another one.</p>` : ""}${bookForm(ctx, slots, "Choose when")}`);
  }
  const cfg = live ? `<script type="application/json" id="cfg">${callConfig()}</script>` : "";
  const panel = !live
    ? `<p>We will call the phone you gave us at that time.</p>`
    : booking.dueNow || booking.started
      ? `<section id="call"><h2>Your call</h2>
<p class="hint">Press the button and talk to Routes. If the browser does not let you use the microphone, type your answers.</p>
<button type="button" id="start">${booking.started ? "Continue the call" : "Start the call"}</button>
<div id="talk" hidden><div id="log" aria-live="polite"></div>
<form id="say" autocomplete="off"><label>Your answer<input type="text" id="text" maxlength="2000"></label>
<p><button type="submit">Send</button> <button type="button" class="secondary" id="mic">Speak</button> <label class="inline"><input type="checkbox" id="sound" checked> Hear Routes</label></p></form>
<div id="card" hidden></div></div><p id="status" class="hint" role="status"></p></section>`
      : `<p class="hint">You can start the call here 10 minutes before the time, on this same page.</p>`;
  return layout(
    ctx,
    "Routes: your call",
    `${hello(ctx)}
<section><p>You have a call booked: <strong>${esc(whenLabel(booking.when))}</strong> (Madrid time).</p>${panel}</section>
${cfg}
${booking.started ? "" : `<details><summary>Change the time</summary>${bookForm(ctx, slots, "Choose another time")}</details>`}
<form method="post" action="${esc(ctx.base)}/cancel"><p><button type="submit" class="secondary">Cancel the call</button></p></form>`,
    { script: !!live && (booking.dueNow || booking.started) },
  );
}

// ---------------------------------------------------------------------------------------------
// Opt-out, requests, errors

export const pageOptedOut = (ctx: Ctx): string =>
  layout(ctx, "Routes: we will not write to you again", `<h1>Done</h1><section><p>We will not write to you or call you again. If you had a call booked, it is cancelled. Thank you for your time.</p></section>`, { footer: false });

export function pageRequest(ctx: Ctx, outcome: "accepted" | "declined" | "expired", already: boolean, profileLink: string): string {
  const text =
    outcome === "accepted"
      ? already
        ? "You had already accepted this request. Thank you."
        : "Thank you for accepting. When this person picks one of your times, you will both get an email with the time and the link to the chat."
      : outcome === "declined"
        ? already
          ? "You had already said no to this request. Nothing else is needed."
          : "Thank you for answering. That is completely fine, and no reason is needed."
        : "This request has expired. You do not need to do anything.";
  return layout(ctx, "Routes: thank you for your answer", `<h1>${esc(outcome === "expired" ? "Request expired" : "Thank you")}</h1><section><p>${esc(text)}</p>${outcome === "accepted" && !already ? `<p><a href="${esc(profileLink)}">Review or complete your mentor profile</a></p>` : ""}</section>`);
}

/** What the booked-call page shows (pageBooked): the time, the links and the feedback state. */
export type BookedView = {
  /** The approved slot (Madrid ISO). */
  when: string;
  /** Where «Join the call» goes: the call inside Routes (…/llamada). */
  joinUrl: string;
  /** Google Calendar template link. */
  calendar: string;
  /** The mentor's after-call feedback page (M3); null on the shared /reunion/ page (it does not know who opens it). */
  feedbackUrl: string | null;
  feedbackOpen: boolean;
  feedbackGiven: boolean;
  /** The mentor's own profile page; null on the shared /reunion/ page. */
  profileLink: string | null;
  /** The mentor room in caminos (/mentor-room/<token>): the agent's interview about their path, their feedback, and the seeker's results if shared. Mentor's page only. */
  roomUrl?: string | null;
};

/**
 * M2, the booked chat (style A, Mario's review): the time, «Join the call» (the call opens inside Routes, decision 672)
 * and «Add to Google Calendar» as buttons, no banner. The feedback form (M3) is its own page; here only its button.
 * Shown on the mentor's request link once the seeker approved a slot, and on the /reunion/<token> link of both emails.
 */
export function pageBooked(ctx: Ctx, v: BookedView): string {
  const after = !v.feedbackUrl
    ? ""
    : v.feedbackGiven
      ? `<p class="hint">Thank you for telling us how the chat went.</p>`
      : v.feedbackOpen
        ? `<p><a class="button secondary" href="${esc(v.feedbackUrl)}">We have talked</a></p>`
        : `<p class="hint">After the chat, come back to this link to tell us how it went. Three questions.</p>`;
  const body = `<h1>Your chat is booked</h1><section><p><strong>${esc(whenLabel(v.when))}</strong> (Madrid time, 30 minutes)</p>
<p><a class="button" href="${esc(v.joinUrl)}">Join the call</a><a class="button secondary" href="${esc(v.calendar)}" target="_blank" rel="noopener">Add to Google Calendar</a></p>${after}${v.roomUrl ? `<p><a href="${esc(v.roomUrl)}">Talk to the Routes agent: your path before the chat, how it went after, and what the person did with your advice</a></p>` : ""}</section>`;
  return layout(ctx, "Routes: your chat", `${body}${v.profileLink ? `<p><a href="${esc(v.profileLink)}">Review or complete your mentor profile</a></p>` : ""}`, { footer: !!v.profileLink });
}

/** The Content-Security-Policy of the live call page: the page policy plus meet.jit.si for the script and the iframe. */
export const liveCallCsp = (nonce: string): string =>
  `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}' https://meet.jit.si; frame-src https://meet.jit.si; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

/**
 * The live call (…/llamada), decision 672: Jitsi embedded with the meet.jit.si IFrame API, no prejoin screen, no
 * extension notice, a plain black box over Jitsi's logo (no Routes mark on it: Mario, 12 Dec), «Leave the call»
 * back to the booked page (`back`). Same screen as the seeker's in the React web. `room` is the stored room name
 * (Routes-<16 hex>), checked again here before it goes into the script.
 */
export function pageLiveCall(ctx: Ctx, room: string, when: string, back: string): string {
  if (!/^[\w-]+$/.test(room)) throw new Error("bad room");
  const css = `${CSS}
html,body{height:100%}body{background:var(--call-bg)}
.bar{position:fixed;top:0;left:0;right:0;height:56px;display:flex;align-items:center;gap:var(--s3);padding:0 var(--s4);background:var(--aurora),var(--bg);border-bottom:1px solid var(--line);z-index:3}
.bar header.brand{margin:0}.bar .who{flex:1;min-width:0;font-size:var(--fs-s);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar a.leave{margin:0;background:var(--risk-ink);box-shadow:none;color:var(--on-risk)}
#call{position:fixed;top:56px;left:0;right:0;bottom:0}
.cover{position:fixed;top:56px;left:0;width:140px;height:72px;background:#040404;z-index:2}
#failed{position:fixed;top:56px;left:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--s3);color:#fff;z-index:1}`;
  const opts = JSON.stringify({ room, back });
  const script = `(function(){var o=${opts};var api=null;
function leave(){try{if(api)api.dispose()}catch(e){}location.href=o.back}
document.getElementById("leave").addEventListener("click",function(e){e.preventDefault();leave()});
var s=document.createElement("script");s.src="https://meet.jit.si/external_api.js";s.nonce=${JSON.stringify(ctx.nonce)};
s.onerror=function(){document.getElementById("failed").hidden=false};
s.onload=function(){api=new JitsiMeetExternalAPI("meet.jit.si",{roomName:o.room,parentNode:document.getElementById("call"),width:"100%",height:"100%",
configOverwrite:{prejoinConfig:{enabled:false},disableDeepLinking:true,chromeExtensionBanner:null,startWithAudioMuted:false,startWithVideoMuted:false,
toolbarButtons:["microphone","camera","desktop","chat","tileview","hangup"]},
interfaceConfigOverwrite:{SHOW_JITSI_WATERMARK:false,SHOW_PROMOTIONAL_CLOSE_PAGE:false,MOBILE_APP_PROMO:false,SHOW_CHROME_EXTENSION_BANNER:false}});
api.addListener("readyToClose",leave)};document.head.appendChild(s)})();`.replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Routes: the call</title><style nonce="${esc(ctx.nonce)}">${css}</style></head>
<body><div class="bar"><header class="brand">${LOGO}Routes</header><span class="who">Chat · ${esc(whenLabel(when))}</span>
<a class="button leave" id="leave" href="${esc(back)}">Leave the call</a></div>
<div id="call"></div><div class="cover" aria-hidden="true"></div>
<div id="failed" hidden><p>The video call could not load.</p><a class="button" href="https://meet.jit.si/${esc(room)}" target="_blank" rel="noopener">Open it in a new tab</a></div>
<script nonce="${esc(ctx.nonce)}">${script}</script></body></html>`;
}

/** M3: the mentor's short feedback after the call, on its own page. `back` is the booked call's page (M2). */
export function pageFeedback(ctx: Ctx, back: string, given: boolean): string {
  const body = given
    ? `<h1>Thank you</h1><section><p>Thank you for telling us how the chat went.</p></section>`
    : `<h1>How did the chat go?</h1><form method="post" action="${esc(ctx.base)}/feedback"><fieldset>
<p>How was it? (1 = bad, 5 = very good)</p><div class="rate">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" required><span>${n}</span></label>`).join("")}</div>
<label>What do you take away? (one line, optional)<input type="text" name="learned" maxlength="200"></label>
<p>Would you meet again?</p><div class="rate"><label><input type="radio" name="secondTalk" value="yes" required><span>Yes</span></label><label><input type="radio" name="secondTalk" value="no"><span>No</span></label></div>
<p><button type="submit">Send</button></p></fieldset></form>`;
  return layout(ctx, "Routes: after the chat", `${body}<p><a class="button secondary" href="${esc(back)}">Back to the chat</a></p>`);
}

// The accept page's week calendar (pageRequestAsk). Columns are days, rows the half hours from 09:00 to 19:30
// Madrid. Every pickable cell is a label around a visually hidden checkbox, so the form works without JavaScript
// (CSS :checked paints the block); ASK_SCRIPT only adds week paging, drag to paint, the counter and the chips.
const ASK_CSS = `
main:has(#ask){max-width:52rem}
.cal-legend{margin-bottom:0}
.wk{margin:var(--s3) 0 var(--s4)}
.wk-head{display:flex;align-items:center;gap:var(--s2);flex-wrap:wrap;margin-bottom:var(--s2)}
.wk-head h2{flex:1;margin:0;white-space:nowrap;font-size:var(--fs-m);font-weight:600;font-family:var(--font-body)}
.wk-nav button{min-height:36px;margin:0 0 0 var(--s1);padding:0 var(--s3);font-size:var(--fs-s)}
.wk-nav .long{margin-left:.25em}
.wk-nav button:disabled{opacity:.4;cursor:default;filter:none;background:var(--accent-soft)}
.cal-scroll{overflow-x:auto}
.cal{--cell:28px;--gut:3rem;display:grid;grid-auto-flow:column;grid-template-rows:auto repeat(22,var(--cell));min-width:18rem;border-bottom:1px solid var(--line);font-size:var(--fs-xs);user-select:none;-webkit-user-select:none}
${[1, 2, 3, 4, 5, 6, 7].map((n) => `.cal.d${n}{grid-template-columns:var(--gut) repeat(${n},minmax(0,1fr))}`).join("")}
@media (pointer:coarse){.cal{--cell:36px}}
.cal .g{color:var(--muted);text-align:right;padding-right:var(--s2);line-height:1;transform:translateY(-.45em)}
.cal .dh{text-align:center;padding:0 0 var(--s1);border-left:1px solid var(--line);color:var(--muted);line-height:1.2}
.cal .dh .wd{display:block;font-size:var(--fs-xs);text-transform:uppercase;letter-spacing:.04em}
.cal .dh .dn{display:inline-block;min-width:1.9em;padding:2px 0;font-size:var(--fs-m);font-weight:600;color:var(--ink);border-radius:999px}
.cal .dh.t .wd{color:var(--accent-ink)}.cal .dh.t .dn{background:var(--accent);color:var(--on-accent)}
.cal .c{position:relative;display:block;margin:0;border-left:1px solid var(--line);border-top:1px solid var(--line)}
.cal .c{background:var(--surface)}
.cal .c.hh{border-top-style:dashed;border-top-color:#e6efea}
.cal .c.t{background:#effbf5}
.cal .c.off{background:repeating-linear-gradient(135deg,transparent 0 5px,#c9dad2 5px 6px) var(--surface-2)}
.cal .ev{position:absolute;inset:1px 2px;display:flex;align-items:center;justify-content:flex-start;gap:2px;padding-left:4px;border-radius:4px;overflow:hidden;white-space:nowrap;line-height:1.1;font-weight:600}
.cal .ev i{display:none;font-style:normal;font-weight:400}
@media (min-width:52rem){.cal .ev i{display:inline}}
.cal label.slot{cursor:pointer}
.cal label.slot input{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
.cal label.slot .ev{color:transparent}
.cal label.slot:hover .ev{background:var(--accent-soft);color:var(--accent-ink)}
.cal label.slot input:checked+.ev{background:#066756;color:var(--on-accent);border-left:3px solid var(--brand);box-shadow:0 3px 8px rgb(6 103 86 / .22)}
.cal label.slot input:focus-visible+.ev{box-shadow:var(--focus);color:var(--accent-ink)}
.cal label.slot input:checked:focus-visible+.ev{color:var(--on-accent)}
.cal .busy .ev{justify-content:center;padding:0 2px;background:#dde8e3;color:var(--muted);white-space:normal;text-align:center;font-weight:600}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.chips{display:flex;flex-wrap:wrap;gap:var(--s2);margin:var(--s3) 0}
.chips button{min-height:32px;margin:0;padding:0 var(--s3);border-radius:var(--r-pill);font-size:var(--fs-s);background:var(--accent-soft);box-shadow:none;color:var(--accent-ink);border-color:var(--brand)}
.chips button span{margin-left:var(--s2);font-weight:400}
.pickbar{display:flex;align-items:center;gap:var(--s3);flex-wrap:wrap;padding:var(--s3) 0}
.pickbar button{margin:0}.pickbar button:disabled{opacity:.45;cursor:default;filter:none}
.pickbar .count{margin:0;font-weight:600}.pickbar .hint{margin:0;flex-basis:100%}
@media (max-width:40rem){
.pickbar{position:sticky;bottom:0;z-index:2;background:var(--glass);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-top:1px solid var(--line);margin:0 calc(-1 * var(--s4));padding:var(--s3) var(--s4)}
.pickbar .count{flex:1}
}
@media (max-width:30rem){
.cal{--gut:2.1rem;font-size:11px}.cal .g{padding-right:var(--s1)}
.cal .busy .ev{font-size:10px}.cal .ev{padding-left:2px}.wk-nav .long{display:none}
.cal .dh .dn{font-size:var(--fs-s)}
}
`;

const ASK_SCRIPT = String.raw`(function () {
  var form = document.getElementById("ask");
  if (!form) return;
  var max = Number(form.getAttribute("data-max")) || 5;
  var weeks = [].slice.call(form.querySelectorAll(".wk"));
  var boxes = [].slice.call(form.querySelectorAll(".cal input"));
  var count = document.getElementById("count"), limit = document.getElementById("limit"), chips = document.getElementById("chips");
  var accept = form.querySelector('button[name="a"]');
  var timer = 0, mode = null, swallow = false;

  function picked() { return boxes.filter(function (b) { return b.checked; }); }
  function show(i) { weeks.forEach(function (w, j) { w.hidden = j !== i; }); }
  function hint(on) {
    clearTimeout(timer);
    limit.hidden = !on;
    if (on) timer = setTimeout(function () { if (picked().length <= max) limit.hidden = true; }, 4000);
  }
  function update() {
    var p = picked();
    count.textContent = p.length + " of " + max + " times picked";
    accept.disabled = p.length === 0 || p.length > max;
    if (p.length > max) hint(true);
    else if (p.length < max) hint(false);
    chips.textContent = "";
    p.forEach(function (b) {
      var c = document.createElement("button");
      c.type = "button";
      c.textContent = b.getAttribute("data-short");
      var x = document.createElement("span");
      x.textContent = "x";
      x.setAttribute("aria-hidden", "true");
      c.appendChild(x);
      c.setAttribute("aria-label", "Remove " + b.getAttribute("aria-label"));
      c.addEventListener("click", function () { b.checked = false; update(); });
      chips.appendChild(c);
    });
    chips.hidden = !p.length;
  }
  // Turns one cell on or off; refuses a sixth (or whatever max is) with the hint.
  function set(b, on) {
    if (b.checked === on) return false;
    if (on && picked().length >= max) { hint(true); return false; }
    b.checked = on;
    return true;
  }
  function boxOf(el) {
    var l = el && el.closest ? el.closest("label.slot") : null;
    return l ? l.querySelector("input") : null;
  }

  // Keyboard and touch: the native toggle, checked against the cap.
  form.addEventListener("change", function (e) {
    var b = e.target;
    if (b.name !== "slot") return;
    if (b.checked && picked().length > max) { b.checked = false; hint(true); }
    update();
  });
  // Mouse only: press and drag paints (or clears) every cell it passes. Touch keeps tap to toggle and scrolling.
  form.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    var b = boxOf(e.target);
    if (!b) return;
    e.preventDefault();
    mode = !b.checked;
    swallow = true;
    if (set(b, mode)) update();
  });
  form.addEventListener("pointerover", function (e) {
    if (mode === null) return;
    var b = boxOf(e.target);
    if (b && set(b, mode)) update();
  });
  document.addEventListener("pointerup", function () {
    mode = null;
    setTimeout(function () { swallow = false; }, 0);
  });
  // The click that follows a press was already handled: stop the label toggling the box back.
  form.addEventListener("click", function (e) {
    if (swallow && boxOf(e.target)) e.preventDefault();
    swallow = false;
  });
  form.addEventListener("submit", function (e) {
    var n = picked().length;
    if (n === 0 || n > max) { e.preventDefault(); hint(n > max); }
  });

  [].slice.call(form.querySelectorAll(".wk-nav")).forEach(function (n) { n.hidden = false; });
  [].slice.call(form.querySelectorAll("button[data-go]")).forEach(function (b) {
    b.addEventListener("click", function () { show(Number(b.getAttribute("data-go"))); });
  });
  var first = picked()[0];
  var start = first ? weeks.indexOf(first.closest(".wk")) : 0;
  show(start < 0 ? 0 : start);
  count.hidden = false;
  update();
})();`;

/** For tests: the accept page's script, to check that it parses. */
export const askScriptSource = ASK_SCRIPT;

const MONTH = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" });
const monthOf = (date: string) => MONTH.format(new Date(`${date}T12:00:00Z`));
const dayOf = (date: string) => Number(date.slice(8, 10));

/** "13 - 19 December", or "28 December - 3 January" across a month. */
function weekTitle(days: AskDay[]): string {
  const a = days[0].date, b = days[days.length - 1].date;
  if (a === b) return `${dayOf(a)} ${monthOf(a)}`;
  return monthOf(a) === monthOf(b) ? `${dayOf(a)} - ${dayOf(b)} ${monthOf(b)}` : `${dayOf(a)} ${monthOf(a)} - ${dayOf(b)} ${monthOf(b)}`;
}

/** "14:30" for the Madrid wall time of a slot start plus `plus` minutes. */
const hhmm = (iso: string, plus = 0): string => {
  const m = Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)) + plus;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function weekGrid(days: AskDay[], w: number, total: number, busy: Set<number>, picked: Set<number>): string {
  const title = weekTitle(days);
  const rows = days[0].slots.map((s) => s.iso);
  const gutter = `<div aria-hidden="true"></div>${rows.map((iso) => `<div class="g">${iso.slice(14, 16) === "00" ? hhmm(iso) : ""}</div>`).join("")}`;
  const cols = days
    .map((d) => {
      const t = d.today ? " t" : "";
      const head = `<div class="dh${t}"><span class="wd">${esc(d.weekday)}</span> <span class="dn">${dayOf(d.date)}</span></div>`;
      const cells = d.slots
        .map((s) => {
          const cls = `c${s.iso.slice(14, 16) === "30" ? " hh" : ""}${t}`;
          const at = Date.parse(s.iso);
          if (busy.has(at)) return `<div class="${cls} busy"><span class="ev">Routes chat<span class="sr">, ${esc(whenLabel(s.iso))}, already booked</span></span></div>`;
          if (s.state !== "open") return `<div class="${cls} off" aria-hidden="true"></div>`;
          return `<label class="${cls} slot"><input type="checkbox" name="slot" value="${esc(s.iso)}" aria-label="${esc(whenLabel(s.iso))}" data-short="${esc(`${d.weekday} ${dayOf(d.date)}, ${hhmm(s.iso)}`)}"${picked.has(at) ? " checked" : ""}><span class="ev"><b>${hhmm(s.iso)}</b><i> - ${hhmm(s.iso, CALL_MINUTES)}</i></span></label>`;
        })
        .join("");
      return head + cells;
    })
    .join("");
  const nav = `<span class="wk-nav" hidden><button type="button" class="secondary" data-go="${w - 1}" aria-label="Previous week"${w === 0 ? " disabled" : ""}>Previous<span class="long">week</span></button><button type="button" class="secondary" data-go="${w + 1}" aria-label="Next week"${w === total - 1 ? " disabled" : ""}>Next<span class="long">week</span></button></span>`;
  return `<div class="wk" id="wk-${w}"><div class="wk-head"><h2 id="wk-${w}-t">${esc(title)}</h2>${nav}</div>
<div class="cal-scroll"><div class="cal d${days.length}" role="group" aria-labelledby="wk-${w}-t">${gutter}${cols}</div></div></div>`;
}

/**
 * The page a request link opens: it asks, and the buttons post the answer (a link that answered on GET could be "clicked" by a mail scanner).
 * Two forms: accepting also offers the times the mentor can talk, picked on a week calendar (booking.ts askCalendar: two
 * weeks from today, one page each); declining is one button. `busy`: the mentor's Routes chats already booked (times only,
 * never with whom), shown as grey blocks. `picked`: times to show already picked (a re-ask). `max`: the server's cap (MAX_SLOTS).
 */
export function pageRequestAsk(ctx: Ctx, suggested: "accept" | "decline", weeks: AskDay[][], opts: { busy?: string[]; picked?: string[]; max?: number } = {}): string {
  const button = (value: "accept" | "decline", label: string) => `<button type="submit" name="a" value="${value}"${suggested === value ? "" : ' class="secondary"'}>${label}</button>`;
  const max = opts.max ?? 5;
  const busy = new Set((opts.busy ?? []).map((s) => Date.parse(s)));
  const picked = new Set((opts.picked ?? []).map((s) => Date.parse(s)));
  const shown = weeks.filter((w) => w.length);
  return layout(
    ctx,
    "Routes: would you like to talk to this person?",
    `<h1>Someone would like to talk to you</h1><section><p>Someone who is thinking about making the move you made has asked for a chat with you. It is completely fine to say no, and no reason is needed.</p>
<form method="post" action="${esc(ctx.base)}/answer" id="ask" data-max="${max}"><p>If you accept, we will share your name and your email with this person and send you both an email with the time and the link to the chat.</p>
<fieldset><legend class="cal-legend">When suits you? Pick one or more times (Madrid time). Each chat lasts ${CALL_MINUTES} minutes.</legend>
<p class="hint">Up to ${max} times.${busy.size ? " Grey blocks are Routes chats you already have." : ""}</p>
${shown.map((w, i) => weekGrid(w, i, shown.length, busy, picked)).join("\n")}
</fieldset>
<div id="chips" class="chips" aria-label="Times picked" hidden></div>
<div class="pickbar"><p class="count" id="count" aria-live="polite" hidden></p>${button("accept", "Yes, I accept")}<p class="hint" id="limit" role="status" hidden>You can pick up to ${max} times. Remove one to pick another.</p></div></form>
<form method="post" action="${esc(ctx.base)}/answer"><p>${button("decline", "No, thanks")}</p></form></section>`,
    { css: ASK_CSS, js: ASK_SCRIPT },
  );
}

/** What a GET on a stop link shows: one button that POSTs to the same URL. A GET never opts anyone out (mail scanners open every link). */
export const pageOptOutConfirm = (ctx: Ctx): string =>
  layout(
    ctx,
    "Routes: stop receiving messages?",
    `<h1>Don't want to receive more messages from Routes?</h1><section><p>If you confirm, we will not write to you or call you again.</p>
<form method="post" action="${esc(ctx.base)}/optout"><p><button type="submit" class="stop">I don't want to receive more messages</button></p></form></section>`,
    { footer: false },
  );

export function pageMessage(ctx: Ctx, title: string, text: string): string {
  return layout(ctx, `Routes: ${title}`, `<h1>${esc(title)}</h1><section><p>${esc(text)}</p></section>`, { footer: false });
}

// ---------------------------------------------------------------------------------------------
// The browser call: SpeechRecognition (en-GB) for the mentor, speechSynthesis for the agent, a text box as fallback.

const CALL_SCRIPT = String.raw`(function () {
  var cfg = JSON.parse(document.getElementById("cfg").textContent);
  var base = location.pathname.replace(/\/+$/, "");
  var $ = function (id) { return document.getElementById(id); };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var synth = window.speechSynthesis;
  var rec = null, busy = false, finished = false;
  if (!SR) $("mic").hidden = true;
  if (!synth) $("sound").parentNode.hidden = true;

  function el(tag, props, kids) {
    var e = Object.assign(document.createElement(tag), props || {});
    (kids || []).forEach(function (k) { e.appendChild(typeof k === "string" ? document.createTextNode(k) : k); });
    return e;
  }
  function status(t) { $("status").textContent = t || ""; }
  function line(who, t) {
    var p = el("p", { className: who, textContent: (who === "agent" ? "Routes: " : "You: ") + t });
    $("log").appendChild(p);
  }
  function post(path, body) {
    return fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.ok = r.ok; return j; }); })
      .catch(function () { return { ok: false, error: "We could not connect. Please try again." }; });
  }
  function speak(t, then) {
    if (!synth || !$("sound").checked) return then();
    var u = new SpeechSynthesisUtterance(t);
    u.lang = "en-GB";
    u.onend = then; u.onerror = then;
    synth.cancel(); synth.speak(u);
  }
  function listen() {
    if (!SR || finished || busy) return;
    var heard = false;
    try { rec = new SR(); } catch (e) { return; }
    rec.lang = "en-GB"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = function (e) { heard = true; send(e.results[0][0].transcript); };
    rec.onerror = function () { status("I did not hear you. Press Speak or type your answer."); };
    rec.onend = function () { if (!heard && !$("status").textContent) status("Press Speak or type your answer."); };
    status("Listening...");
    try { rec.start(); } catch (e) { status("Type your answer."); }
  }
  function handle(r) {
    busy = false;
    if (!r.ok) { status(r.error || "Something went wrong. Please try again."); return; }
    status("");
    line("agent", r.message);
    if (r.done) { finished = true; speak(r.message, finish); } else speak(r.message, listen);
  }
  function send(t) {
    t = (t || "").trim();
    if (!t || busy || finished) return;
    if (rec) { try { rec.abort(); } catch (e) {} }
    if (synth) synth.cancel();
    busy = true; line("mentor", t); status("...");
    post("/call/turn", { text: t }).then(handle);
  }
  function finish() {
    status("Preparing your profile card...");
    post("/call/finish").then(function (r) {
      if (!r.ok) { status(r.error || "We could not prepare the card."); return; }
      status(""); showCard(r.card, r.fallback);
    });
  }

  function box(legend, kids) { return el("fieldset", {}, [el("legend", { textContent: legend })].concat(kids)); }
  function pick(type, name, value, label, checked) {
    return el("label", {}, [el("input", { type: type, name: name, value: value, checked: !!checked }), " " + label]);
  }
  function showCard(card, fallback) {
    $("say").hidden = true;
    var c = $("card"); c.hidden = false; c.textContent = "";
    c.appendChild(el("h2", { textContent: "This is what we understood" }));
    c.appendChild(el("p", { className: "hint", textContent: fallback ? "We could not prepare the card automatically: check what we already know and fill in what is missing." : "Correct anything that is not right and confirm." }));
    var edu = el("textarea", { rows: 3, value: card.education.join("\n") });
    var city = el("input", { type: "text", maxLength: 100, value: card.city });
    c.appendChild(box("Studies (one per line)", [edu]));
    c.appendChild(box("City", [city]));
    var rows = card.stages.map(function (s) {
      var f = { title: el("input", { type: "text", maxLength: 200, value: s.title, placeholder: "Job title" }),
        kind: el("input", { type: "text", maxLength: 200, value: s.companyKind, placeholder: "Kind of company" }),
        city: el("input", { type: "text", maxLength: 100, value: s.city, placeholder: "City" }),
        from: el("input", { type: "text", maxLength: 7, value: s.from, placeholder: "From YYYY-MM" }),
        to: el("input", { type: "text", maxLength: 7, value: s.to || "", placeholder: "To YYYY-MM" }),
        cur: el("input", { type: "checkbox", checked: s.to === null }) };
      return { f: f, node: el("div", { className: "stage" }, [f.title, f.kind, f.city, f.from, f.to, el("label", {}, [f.cur, " This is my current job"])]) };
    });
    c.appendChild(box("Jobs, oldest first", rows.map(function (r) { return r.node; })));
    var help = cfg.helpTypes.map(function (h) { return pick("checkbox", "help", h.value, h.label, card.helpTypes.indexOf(h.value) >= 0); });
    var topic = el("input", { type: "text", maxLength: 300, value: card.topic });
    c.appendChild(box("1. What can you help with?", help.concat([el("label", {}, ["A topic in one line", topic])])));
    var calls = cfg.calls.map(function (o) { return pick("radio", "calls", String(o.value), o.label, card.callsPerMonth === o.value); });
    c.appendChild(box("2. How many chats a month do you accept?", calls));
    var aud = cfg.audiences.map(function (o) { return pick("checkbox", "aud", o.value, o.label, card.audience.indexOf(o.value) >= 0); });
    c.appendChild(box("3. Whom do you prefer to help?", aud));
    var ok = el("button", { type: "button", textContent: "Confirm" });
    c.appendChild(ok);
    ok.onclick = function () {
      var chosen = calls.filter(function (l) { return l.firstChild.checked; })[0];
      var out = {
        education: edu.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean),
        city: city.value.trim(),
        stages: rows.map(function (r) { return { title: r.f.title.value.trim(), companyKind: r.f.kind.value.trim(), city: r.f.city.value.trim(), from: r.f.from.value.trim(), to: r.f.cur.checked ? null : r.f.to.value.trim() }; }),
        helpTypes: help.filter(function (l) { return l.firstChild.checked; }).map(function (l) { return l.firstChild.value; }),
        topic: topic.value.trim(),
        callsPerMonth: chosen ? Number(chosen.firstChild.value) : null,
        audience: aud.filter(function (l) { return l.firstChild.checked; }).map(function (l) { return l.firstChild.value; })
      };
      ok.disabled = true; status("Saving...");
      post("/call/confirm", { card: out }).then(function (r) {
        if (!r.ok) { ok.disabled = false; status(r.error || "We could not save it."); return; }
        location.href = base + "?m=saved";
      });
    };
  }

  $("start").onclick = function () {
    $("start").disabled = true; busy = true; status("Connecting...");
    post("/call/start").then(function (r) {
      if (!r.ok) { $("start").disabled = false; }
      else { $("start").hidden = true; $("talk").hidden = false; }
      handle(r);
    });
  };
  $("say").onsubmit = function (e) { e.preventDefault(); var t = $("text").value; $("text").value = ""; send(t); };
  $("mic").onclick = function () { if (synth) synth.cancel(); listen(); };
})();`;

/** For tests: the inline script, to check that it parses. */
export const callScriptSource = CALL_SCRIPT;
