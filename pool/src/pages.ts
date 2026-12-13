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

/** The Routes mark (main 720ada2): small gold ring (where you are), dotted route, larger ring (where you want to be). */
const LOGO = `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-linecap="round" aria-hidden="true"><circle cx="7.5" cy="24.5" r="4.4" stroke="var(--brand)" stroke-width="3.2"/><path d="M11.6 22.2C16 20.6 12.4 15 18.2 13.4" stroke="currentColor" stroke-width="2.3" stroke-dasharray="0.01 3.1"/><circle cx="23.5" cy="9.5" r="6.6" stroke="currentColor" stroke-width="3.2"/></svg>`;

// Style A "Limpio" (decision 670): the same tokens as caminos/web-app/src/styles.css; white page, thin lines
// instead of boxes, serif titles, one blue accent, spacing 4-32. The opt-out is a quiet grey button (red is
// only for risk) and stays visible.
const CSS = `
:root{color-scheme:light;--bg:#fff;--surface:#fff;--surface-2:#f3f4f7;--ink:#141b2d;--muted:#5a6273;--line:#e8eaef;--line-strong:#cdd2db;
--accent:#003594;--on-accent:#fff;--accent-ink:#003594;--accent-soft:#eef3fc;--brand:#ffb81c;--on-brand:#141b2d;
--ok-bg:#e6f4ea;--ok-ink:#1e6b34;--risk-bg:#fdecea;--risk-ink:#a4123f;--on-risk:#fff;--call-bg:#000;
--font-body:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;--font-head:Georgia,"New York","Times New Roman",serif;
--fs-xs:12px;--fs-s:14px;--fs-m:16px;--fs-l:20px;--fs-xl:28px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;
--r-btn:10px;--tap:44px;--focus:0 0 0 3px #00359455}
*{box-sizing:border-box}
body{margin:0;font:var(--fs-m)/1.5 var(--font-body);color:var(--ink);background:var(--bg)}
main{max-width:40rem;margin:0 auto;padding:var(--s5) var(--s4) var(--s6)}
:focus-visible{outline:none;box-shadow:var(--focus)}
header.brand{display:flex;align-items:center;gap:var(--s2);font:400 var(--fs-l)/1 var(--font-head);color:var(--ink);margin-bottom:var(--s5)}
header.brand svg{display:block;flex:none;color:var(--accent)}
h1{font:400 var(--fs-xl)/1.15 var(--font-head);letter-spacing:-.01em;margin:0 0 var(--s4)}h2{font:400 var(--fs-l)/1.2 var(--font-head);margin:var(--s5) 0 var(--s2)}
section,fieldset{border:0;border-top:1px solid var(--line);padding:var(--s4) 0;margin:0}
section>p:first-child,fieldset>p:first-of-type{margin-top:0}
legend{font-weight:600;padding:var(--s4) 0 0;float:left;width:100%}legend+*{clear:both}
label{display:block;margin:var(--s2) 0}label.inline{display:inline-block;margin-right:var(--s4)}
input[type=text],input[type=tel],textarea{width:100%;font:inherit;min-height:var(--tap);padding:0 var(--s4);border:1px solid var(--line-strong);border-radius:var(--r-btn);background:var(--surface)}
button,a.button{font:inherit;font-weight:600;min-height:var(--tap);padding:0 var(--s4);margin:0 var(--s2) var(--s2) 0;border-radius:var(--r-btn);border:1px solid var(--accent);background:var(--accent);color:var(--on-accent);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
button.secondary,a.button.secondary{background:var(--surface);color:var(--accent-ink);border-color:var(--line-strong)}
button:hover,a.button:hover{filter:brightness(1.1)}button.secondary:hover,a.button.secondary:hover{filter:none;background:var(--accent-soft)}
button.stop{background:transparent;border:0;padding:0;min-height:var(--tap);color:var(--muted);font-weight:400;text-decoration:underline}
button.stop:hover{filter:none;color:var(--ink)}
a{color:var(--accent-ink)}
.flash{padding:var(--s3) var(--s4);border-radius:var(--r-btn);margin:0 0 var(--s4)}.flash.ok{background:var(--ok-bg);color:var(--ok-ink)}.flash.error{background:var(--risk-bg);color:var(--risk-ink)}
.hint{color:var(--muted);font-size:var(--fs-s)}ul.plain{padding-left:var(--s5);margin:var(--s1) 0}
.rate{display:flex;gap:var(--s2);margin:var(--s2) 0}.rate label{flex:1;position:relative;margin:0}
.rate input{position:absolute;opacity:0;pointer-events:none}
.rate span{display:flex;align-items:center;justify-content:center;min-height:var(--tap);border:1px solid var(--line-strong);border-radius:var(--r-btn);font-weight:600;cursor:pointer}
.rate input:checked+span{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}.rate input:focus-visible+span{box-shadow:var(--focus)}
#log p{margin:var(--s2) 0;padding:var(--s2) var(--s3);border-radius:var(--r-btn)}#log p.agent{background:var(--accent-soft)}#log p.mentor{background:var(--surface-2)}
footer{margin-top:var(--s6);border-top:1px solid var(--line);padding-top:var(--s4);font-size:var(--fs-s);color:var(--muted)}
[hidden]{display:none!important}
`;

function layout(ctx: Ctx, title: string, body: string, opts: { script?: boolean; footer?: boolean } = {}): string {
  const footer =
    opts.footer === false
      ? ""
      : `<footer>
<p>Routes is an AI agent, not a person. We help people who want to change careers talk to someone who already did. ${
          ctx.sources.length ? `Your data comes from: ${esc(ctx.sources.join("; "))}. ` : ""
        }You can ask us to stop writing to you at any time.</p>
<form method="post" action="${esc(ctx.base)}/optout"><button type="submit" class="stop">I don't want to receive more messages</button></form>
</footer>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style nonce="${esc(ctx.nonce)}">${CSS}</style></head>
<body><main><header class="brand">${LOGO}Routes</header>
${ctx.flash ? `<div class="flash ${ctx.flash.kind}" role="status">${esc(ctx.flash.text)}</div>` : ""}
${body}
${footer}
</main>${opts.script ? `<script nonce="${esc(ctx.nonce)}">${CALL_SCRIPT}</script>` : ""}</body></html>`;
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
<p>Before we can suggest you to someone we still need ${what.length ? `to know ${what.map(esc).join(", ")}` : "one detail"}, plus your three mentor answers (what you help with, how many chats a month and whom you prefer to help). We sort it out in a short call with the Routes agent, <strong>only at the time you choose</strong>: the agent never calls you at any other time. The call is by voice in this browser, and you can also type.</p>`;
  const live = booking && booking.channel === "web_voice";
  if (!booking || booking.expired) {
    return layout(ctx, "Routes: book your call", `${intro}${booking?.expired ? `<p class="hint">The time you booked (${esc(whenLabel(booking.when))}) has already passed. Choose another one.</p>` : ""}${bookForm(ctx, slots, "Choose when")}`);
  }
  const cfg = live ? `<script type="application/json" id="cfg">${callConfig()}</script>` : "";
  const panel = !live
    ? `<p>We will call the phone you gave us at that time.</p>`
    : booking.dueNow || booking.started
      ? `<section id="call"><h2>Your call</h2>
<p class="hint">Press the button and talk to the agent. If the browser does not let you use the microphone, type your answers.</p>
<button type="button" id="start">${booking.started ? "Continue the call" : "Start the call"}</button>
<div id="talk" hidden><div id="log" aria-live="polite"></div>
<form id="say" autocomplete="off"><label>Your answer<input type="text" id="text" maxlength="2000"></label>
<p><button type="submit">Send</button> <button type="button" class="secondary" id="mic">Speak</button> <label class="inline"><input type="checkbox" id="sound" checked> Hear the agent</label></p></form>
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
.bar{position:fixed;top:0;left:0;right:0;height:56px;display:flex;align-items:center;gap:var(--s3);padding:0 var(--s4);background:var(--bg);border-bottom:1px solid var(--line);z-index:3}
.bar header.brand{margin:0}.bar .who{flex:1;min-width:0;font-size:var(--fs-s);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar a.leave{margin:0;background:var(--risk-ink);border-color:var(--risk-ink);color:var(--on-risk)}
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

/**
 * The page a request link opens: it asks, and the buttons post the answer (a link that answered on GET could be "clicked" by a mail scanner).
 * Two forms: accepting also offers the slots the mentor can talk (checkboxes), declining is one button.
 */
export function pageRequestAsk(ctx: Ctx, suggested: "accept" | "decline", slots: string[]): string {
  const button = (value: "accept" | "decline", label: string) => `<button type="submit" name="a" value="${value}"${suggested === value ? "" : ' class="secondary"'}>${label}</button>`;
  return layout(
    ctx,
    "Routes: would you like to talk to this person?",
    `<h1>Someone would like to talk to you</h1><section><p>Someone who is thinking about making the move you made has asked for a chat with you. It is completely fine to say no, and no reason is needed.</p>
<form method="post" action="${esc(ctx.base)}/answer"><p>If you accept, we will share your name and your email with this person and send you both an email with the time and the link to the chat.</p>
<fieldset><legend>When suits you? Tick one or more times (Madrid time). The chat lasts ${CALL_MINUTES} minutes.</legend>
${slots.map((s) => `<label><input type="checkbox" name="slot" value="${esc(s)}"> ${esc(whenLabel(s))}</label>`).join("")}
</fieldset>
<p>${button("accept", "Yes, I accept")}</p></form>
<form method="post" action="${esc(ctx.base)}/answer"><p>${button("decline", "No, thanks")}</p></form></section>`,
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
