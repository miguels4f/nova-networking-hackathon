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

const CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c2330;background:#f5f6f8}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 3rem}
header.brand{font-weight:700;letter-spacing:.02em;color:#2b5fd9;margin-bottom:1rem}
h1{font-size:1.6rem;margin:.2rem 0 .8rem}h2{font-size:1.15rem;margin:1.4rem 0 .5rem}
section,fieldset{background:#fff;border:1px solid #dde1e8;border-radius:10px;padding:1rem 1.1rem;margin:0 0 1rem}
legend{font-weight:600;padding:0 .3rem}
label{display:block;margin:.3rem 0}label.inline{display:inline-block;margin-right:1rem}
input[type=text],input[type=tel],textarea{width:100%;font:inherit;padding:.5rem;border:1px solid #b8bfcc;border-radius:6px}
button{font:inherit;padding:.55rem 1rem;border-radius:6px;border:1px solid #2b5fd9;background:#2b5fd9;color:#fff;cursor:pointer}
button.secondary{background:#fff;color:#2b5fd9}button.stop{background:#fff;color:#a32020;border-color:#a32020}
.flash{padding:.6rem .8rem;border-radius:6px;margin:0 0 1rem}.flash.ok{background:#e5f4e8;border:1px solid #9fcfaa}.flash.error{background:#fdeaea;border:1px solid #e3a3a3}
.hint{color:#5b6475;font-size:.92rem}ul.plain{padding-left:1.1rem;margin:.3rem 0}
#log p{margin:.35rem 0;padding:.4rem .6rem;border-radius:6px}#log p.agent{background:#eef3ff}#log p.mentor{background:#f1f1f1}
footer{margin-top:2rem;border-top:1px solid #dde1e8;padding-top:1rem;font-size:.9rem;color:#5b6475}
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
<body><main><header class="brand">Routes</header>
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

export function pageB(ctx: Ctx, known: Known, prefill: Prefill): string {
  return layout(
    ctx,
    "Routes: confirm your mentor profile",
    `${hello(ctx)}
<p>Routes connects people who want to change careers with people who already did, and asks you for a chat only when it fits. To start, confirm what we know about you and answer three questions. It takes two minutes.</p>
${knownBlock(known)}
<form method="post" action="${esc(ctx.base)}/confirm">
<fieldset><legend>1. What can you help with?</legend>
${checks("helpTypes", HELP_TYPES, helpLabel, prefill.helpTypes)}
<label>A topic in one line (optional if you tick something above)<input type="text" name="topic" maxlength="300" value="${esc(prefill.topic)}"></label>
</fieldset>
<fieldset><legend>2. How many chats a month do you accept?</legend>${calls(prefill.callsPerMonth, true)}</fieldset>
<fieldset><legend>3. Whom do you prefer to help?</legend>${checks("audience", AUDIENCES, (v) => AUDIENCE_LABEL[v as keyof typeof AUDIENCE_LABEL], prefill.audience)}</fieldset>
<button type="submit">Confirm</button>
</form>`,
  );
}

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

/** The page of a meeting link (/reunion/<token>). A placeholder until the meeting room replaces it. No names or contacts. */
export const pageMeeting = (ctx: Ctx, scheduledFor: string | null): string =>
  layout(
    ctx,
    "Routes: your chat",
    `<h1>Your chat</h1><section><p>${scheduledFor ? `<strong>${esc(whenLabel(scheduledFor))}</strong> (Madrid time)` : "There is no time yet."}</p>
<p>The room opens here at the time of the chat.</p></section>`,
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
