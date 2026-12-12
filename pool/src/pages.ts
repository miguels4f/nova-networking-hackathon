import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES } from "./types";

// HTML for the mentor pages (web.ts). Plain server-rendered pages in Spanish with inline CSS and one small
// inline script for the browser call. Every value that comes from the store or the request goes through esc().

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
<p>Routes es un agente de IA, no una persona. Ayudamos a quien quiere cambiar de camino profesional a hablar con alguien que ya lo hizo. ${
          ctx.sources.length ? `Tus datos vienen de: ${esc(ctx.sources.join("; "))}. ` : ""
        }Puedes pedirnos que no te escribamos más cuando quieras.</p>
<form method="post" action="${esc(ctx.base)}/optout"><button type="submit" class="stop">No quiero recibir más mensajes</button></form>
</footer>`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style nonce="${esc(ctx.nonce)}">${CSS}</style></head>
<body><main><header class="brand">${LOGO}Routes</header>
${ctx.flash ? `<div class="flash ${ctx.flash.kind}" role="status">${esc(ctx.flash.text)}</div>` : ""}
${body}
${footer}
</main>${opts.script ? `<script nonce="${esc(ctx.nonce)}">${CALL_SCRIPT}</script>` : ""}</body></html>`;
}

const hello = (ctx: Ctx) => `<h1>${ctx.firstName ? `Hola, ${esc(ctx.firstName)}` : "Hola"}</h1>`;

// ---------------------------------------------------------------------------------------------
// Labels

export const AUDIENCE_LABEL: Record<(typeof AUDIENCES)[number], string> = {
  same_university: "Gente de mi misma universidad",
  same_degree: "Gente de mi misma titulación",
  same_origin_sector: "Gente que sale de mi sector",
  same_city: "Gente de mi ciudad",
  same_language: "Gente que habla mi idioma",
  career_changers: "Gente que cambia de carrera",
  students_recent_grads: "Estudiantes y recién graduados",
  anyone: "Cualquiera",
};

const CALLS_LABEL = (n: number) => (n === 0 ? "Pausa: ninguna por ahora" : n === 1 ? "1 al mes" : `${n} al mes`);
const CALL_CHOICES = [1, 2, 3, 5, 0].filter((n) => (CALLS_PER_MONTH as readonly number[]).includes(n));

export const MISSING_LABEL: Record<string, string> = {
  education: "tus estudios",
  current_job: "tu trabajo actual",
  job_dates: "las fechas de tus trabajos",
  city: "la ciudad en la que vives",
};

const madridFmt = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "lunes, 14 de diciembre, 09:00" for an ISO time. */
export const whenLabel = (iso: string): string => madridFmt.format(new Date(iso));

// ---------------------------------------------------------------------------------------------
// Level B and ready

export type Known = { education: string[]; city: string | null; stages: { title: string; companyKind?: string; city?: string; from?: string; to?: string | null }[] };
export type Prefill = { helpTypes: string[]; topic: string; callsPerMonth: number | null; audience: string[] };

function knownBlock(k: Known): string {
  const stages = k.stages
    .map((s) => {
      const span = s.from ? `${s.from} a ${s.to === null ? "hoy" : s.to || "?"}` : "sin fechas";
      return `<li><strong>${esc(s.title)}</strong>${[s.companyKind, s.city].filter(Boolean).map((x) => ` · ${esc(x)}`).join("")} · ${esc(span)}</li>`;
    })
    .join("");
  return `<section><h2>Lo que ya sabemos de ti</h2>
${k.education.length ? `<p>Estudios:</p><ul class="plain">${k.education.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
${k.city ? `<p>Ciudad: ${esc(k.city)}</p>` : ""}
${stages ? `<p>Trabajos:</p><ul class="plain">${stages}</ul>` : ""}</section>`;
}

const checks = (name: string, values: readonly string[], label: (v: string) => string, picked: string[]) =>
  values.map((v) => `<label><input type="checkbox" name="${name}" value="${esc(v)}"${picked.includes(v) ? " checked" : ""}> ${esc(label(v))}</label>`).join("");

const calls = (current: number | null, required: boolean) =>
  CALL_CHOICES.map((n) => `<label class="inline"><input type="radio" name="callsPerMonth" value="${n}"${current === n ? " checked" : ""}${required ? " required" : ""}> ${esc(CALLS_LABEL(n))}</label>`).join("");

export function pageB(ctx: Ctx, known: Known, prefill: Prefill): string {
  return layout(
    ctx,
    "Routes: confirma tu perfil de mentor",
    `${hello(ctx)}
<p>Routes conecta a gente que quiere cambiar de camino con quien ya lo hizo, y te pide una charla solo cuando encaja. Para empezar, confirma lo que sabemos de ti y respóndenos tres preguntas. Son dos minutos.</p>
${knownBlock(known)}
<form method="post" action="${esc(ctx.base)}/confirm">
<fieldset><legend>1. ¿En qué puedes ayudar?</legend>
${checks("helpTypes", HELP_TYPES, (v) => v, prefill.helpTypes)}
<label>Un tema en una línea (opcional si marcas algo arriba)<input type="text" name="topic" maxlength="300" value="${esc(prefill.topic)}"></label>
</fieldset>
<fieldset><legend>2. ¿Cuántas charlas al mes aceptas?</legend>${calls(prefill.callsPerMonth, true)}</fieldset>
<fieldset><legend>3. ¿A quién prefieres ayudar?</legend>${checks("audience", AUDIENCES, (v) => AUDIENCE_LABEL[v as keyof typeof AUDIENCE_LABEL], prefill.audience)}</fieldset>
<button type="submit">Confirmar</button>
</form>`,
  );
}

export function pageReady(ctx: Ctx, current: number | null): string {
  return layout(
    ctx,
    "Routes: gracias",
    `${hello(ctx)}
<section><p>Gracias: tu perfil de mentor está completo. Cuando alguien que hizo tu camino quiera hablar contigo, te escribiremos con una solicitud que podrás aceptar o rechazar.</p>
<p>Ahora aceptas: <strong>${esc(current == null ? "sin límite elegido" : CALLS_LABEL(current))}</strong>.</p></section>
<form method="post" action="${esc(ctx.base)}/calls"><fieldset><legend>¿Quieres cambiarlo o pausar las solicitudes?</legend>${calls(current, true)}
<p><button type="submit" class="secondary">Guardar</button></p></fieldset></form>`,
  );
}

// ---------------------------------------------------------------------------------------------
// Level C

export type Booking = { when: string; channel: string; dueNow: boolean; started: boolean; expired: boolean };

const bookForm = (ctx: Ctx, slots: string[], label: string) =>
  `<form method="post" action="${esc(ctx.base)}/book"><fieldset><legend>${esc(label)}</legend>
${slots.map((s, i) => `<label><input type="radio" name="when" value="${esc(s)}"${i === 0 ? " checked" : ""} required> ${esc(whenLabel(s))}</label>`).join("")}
<label>Tu teléfono (para avisarte; con prefijo +34 o 9 dígitos)<input type="tel" name="phone" required maxlength="30" autocomplete="tel"></label>
<label><input type="checkbox" name="consent" value="yes" required> Acepto que Routes use este teléfono solo para esta llamada que he agendado.</label>
<p><button type="submit">Reservar llamada</button></p></fieldset></form>`;

const callConfig = (): string =>
  JSON.stringify({ helpTypes: HELP_TYPES, calls: CALL_CHOICES.map((n) => ({ value: n, label: CALLS_LABEL(n) })), audiences: AUDIENCES.map((a) => ({ value: a, label: AUDIENCE_LABEL[a] })) }).replace(/</g, "\\u003c");

export function pageC(ctx: Ctx, missing: string[], slots: string[], booking: Booking | null): string {
  const what = missing.map((m) => MISSING_LABEL[m]).filter(Boolean);
  const intro = `${hello(ctx)}
<p>Para poder proponerte a alguien nos falta ${what.length ? `saber ${what.map(esc).join(", ")}` : "un dato"}, y además tus tres respuestas de mentor (en qué ayudas, cuántas charlas al mes y a quién prefieres ayudar). Lo resolvemos en una llamada corta con el agente de Routes, <strong>solo a la hora que tú elijas</strong>: el agente no te llama en ningún otro momento. La llamada es por voz en este navegador, y también puedes escribir.</p>`;
  const live = booking && booking.channel === "web_voice";
  if (!booking || booking.expired) {
    return layout(ctx, "Routes: agenda tu llamada", `${intro}${booking?.expired ? `<p class="hint">La hora que reservaste (${esc(whenLabel(booking.when))}) ya pasó. Elige otra.</p>` : ""}${bookForm(ctx, slots, "Elige cuándo")}`);
  }
  const cfg = live ? `<script type="application/json" id="cfg">${callConfig()}</script>` : "";
  const panel = !live
    ? `<p>Te avisaremos al teléfono que nos diste, a esa hora.</p>`
    : booking.dueNow || booking.started
      ? `<section id="call"><h2>Tu llamada</h2>
<p class="hint">Pulsa el botón y habla con el agente. Si el navegador no te deja usar el micrófono, escribe tus respuestas.</p>
<button type="button" id="start">${booking.started ? "Continuar la llamada" : "Empezar llamada"}</button>
<div id="talk" hidden><div id="log" aria-live="polite"></div>
<form id="say" autocomplete="off"><label>Tu respuesta<input type="text" id="text" maxlength="2000"></label>
<p><button type="submit">Enviar</button> <button type="button" class="secondary" id="mic">Hablar</button> <label class="inline"><input type="checkbox" id="sound" checked> Oír al agente</label></p></form>
<div id="card" hidden></div></div><p id="status" class="hint" role="status"></p></section>`
      : `<p class="hint">Podrás empezar la llamada aquí 10 minutos antes de la hora, en esta misma página.</p>`;
  return layout(
    ctx,
    "Routes: tu llamada",
    `${hello(ctx)}
<section><p>Tienes una llamada reservada: <strong>${esc(whenLabel(booking.when))}</strong> (hora de Madrid).</p>${panel}</section>
${cfg}
${booking.started ? "" : `<details><summary>Cambiar la hora</summary>${bookForm(ctx, slots, "Elige otra hora")}</details>`}
<form method="post" action="${esc(ctx.base)}/cancel"><p><button type="submit" class="secondary">Cancelar la llamada</button></p></form>`,
    { script: !!live && (booking.dueNow || booking.started) },
  );
}

// ---------------------------------------------------------------------------------------------
// Opt-out, requests, errors

export const pageOptedOut = (ctx: Ctx): string =>
  layout(ctx, "Routes: no te escribiremos más", `<h1>Hecho</h1><section><p>No te escribiremos más ni te llamaremos. Si tenías una llamada reservada, está cancelada. Gracias por tu tiempo.</p></section>`, { footer: false });

export function pageRequest(ctx: Ctx, outcome: "accepted" | "declined" | "expired", already: boolean, profileLink: string): string {
  const text =
    outcome === "accepted"
      ? already
        ? "Ya habías aceptado esta solicitud. Gracias."
        : "Gracias por aceptar. Os ponemos en contacto y reservamos la llamada."
      : outcome === "declined"
        ? already
          ? "Ya habías respondido que no a esta solicitud. No hace falta nada más."
          : "Gracias por responder. No pasa nada y no hace falta ningún motivo."
        : "Esta solicitud ya caducó. No tienes que hacer nada.";
  return layout(ctx, "Routes: gracias por tu respuesta", `<h1>${esc(outcome === "expired" ? "Solicitud caducada" : "Gracias")}</h1><section><p>${esc(text)}</p>${outcome === "accepted" ? `<p><a href="${esc(profileLink)}">Revisa o completa tu perfil de mentor</a></p>` : ""}</section>`);
}

export type AcceptedView = {
  already: boolean;
  profileLink: string;
  /** Slots to pick from, when no call is booked yet. */
  slots: string[];
  meeting: { when: string; jitsi: string; calendar: string; feedbackOpen: boolean; feedbackGiven: boolean } | null;
};

const dayLabel = (iso: string) => whenLabel(iso).replace(/, \d{2}:\d{2}$/, "");
const timeLabel = (iso: string) => whenLabel(iso).slice(-5);

/** After "Sí, acepto": pick a slot (M1), then the booked call with its links (M2). The feedback (M3) is its own page (pageFeedback). */
export function pageAccepted(ctx: Ctx, v: AcceptedView): string {
  const intro = v.already ? "Ya habías aceptado esta solicitud. Gracias." : "Gracias por aceptar.";
  let body: string;
  if (!v.meeting) {
    let day = "";
    const buttons = v.slots
      .map((s) => {
        const d = dayLabel(s);
        const head = d !== day ? `<p class="hint">${esc((day = d))}</p>` : "";
        return `${head}<button type="submit" name="when" value="${esc(s)}" class="secondary">${esc(timeLabel(s))}</button> `;
      })
      .join("");
    body = `<h1>Elige una hora</h1><section><p>${esc(intro)} La charla dura 30 minutos, por videollamada. Hora de Madrid.</p>
<form method="post" action="${esc(ctx.base)}/book">${buttons}</form>
<p class="hint">¿Ninguna te va bien? Vuelve a este enlace más tarde: verás horas nuevas.</p></section>`;
  } else {
    const m = v.meeting;
    // Only a button here: the form itself is on its own page (M3), never under the booking.
    const after = m.feedbackGiven
      ? `<p class="hint">Gracias por contarnos qué tal fue la charla.</p>`
      : m.feedbackOpen
        ? `<p><a class="button secondary" href="${esc(ctx.base)}/feedback">Ya hemos hablado</a></p>`
        : `<p class="hint">Después de la charla, vuelve a este enlace para contarnos qué tal. Son tres preguntas.</p>`;
    body = `<h1>Charla reservada</h1><section><p><strong>${esc(whenLabel(m.when))}</strong> (hora de Madrid, 30 minutos)</p>
<p><a class="button" href="${esc(ctx.base)}/llamada">Entrar a la llamada</a><a class="button secondary" href="${esc(m.calendar)}" target="_blank" rel="noopener">Añadir a Google Calendar</a></p>${after}</section>`;
  }
  return layout(ctx, "Routes: gracias por tu respuesta", `${body}<p><a href="${esc(v.profileLink)}">Revisa o completa tu perfil de mentor</a></p>`);
}

/** The Content-Security-Policy of the live call page: the M2 policy plus meet.jit.si for the script and the iframe. */
export const liveCallCsp = (nonce: string): string =>
  `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}' https://meet.jit.si; frame-src https://meet.jit.si; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

/**
 * The live call for the mentor (/mentor/r/<token>/llamada), decision 672: Jitsi embedded with the meet.jit.si
 * IFrame API, no prejoin screen, no extension notice, a plain black box over Jitsi's logo (no Routes mark on it:
 * Mario, 12 Dec), «Salir de la llamada» back to M2 (`back`). Same screen as the seeker's (caminos web-app).
 * `room` is the stored room name (Routes-<16 hex>), checked again here before it goes into the script.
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
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Routes: la charla</title><style nonce="${esc(ctx.nonce)}">${css}</style></head>
<body><div class="bar"><header class="brand">${LOGO}Routes</header><span class="who">Charla · ${esc(whenLabel(when))}</span>
<a class="button leave" id="leave" href="${esc(back)}">Salir de la llamada</a></div>
<div id="call"></div><div class="cover" aria-hidden="true"></div>
<div id="failed" hidden><p>No se ha podido cargar la videollamada.</p><a class="button" href="https://meet.jit.si/${esc(room)}" target="_blank" rel="noopener">Abrirla en otra pestaña</a></div>
<script nonce="${esc(ctx.nonce)}">${script}</script></body></html>`;
}

/** M3: the mentor's short feedback after the call, on its own page. `back` is the booked call's page (M2). */
export function pageFeedback(ctx: Ctx, back: string, given: boolean): string {
  const body = given
    ? `<h1>Gracias</h1><section><p>Gracias por contarnos qué tal fue la charla.</p></section>`
    : `<h1>¿Qué tal fue la charla?</h1><form method="post" action="${esc(ctx.base)}/feedback"><fieldset>
<p>¿Cómo fue? (1 = mal, 5 = muy bien)</p><div class="rate">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" required><span>${n}</span></label>`).join("")}</div>
<label>¿Qué te llevas? (una línea, opcional)<input type="text" name="learned" maxlength="200"></label>
<p>¿Os veríais otra vez?</p><div class="rate"><label><input type="radio" name="secondTalk" value="yes" required><span>Sí</span></label><label><input type="radio" name="secondTalk" value="no"><span>No</span></label></div>
<p><button type="submit">Enviar</button></p></fieldset></form>`;
  return layout(ctx, "Routes: después de la charla", `${body}<p><a class="button secondary" href="${esc(back)}">Volver a la charla</a></p>`);
}

/** The page a request link opens: it asks, and the buttons post the answer (a link that answered on GET could be "clicked" by a mail scanner). */
export function pageRequestAsk(ctx: Ctx, suggested: "accept" | "decline"): string {
  const button = (value: "accept" | "decline", label: string) => `<button type="submit" name="a" value="${value}"${suggested === value ? "" : ' class="secondary"'}>${label}</button>`;
  return layout(
    ctx,
    "Routes: ¿quieres hablar con esta persona?",
    `<h1>Una persona quiere hablar contigo</h1><section><p>Alguien que está pensando en dar el paso que tú diste ha pedido una charla contigo. No pasa nada si dices que no, y no hace falta ningún motivo.</p>
<form method="post" action="${esc(ctx.base)}/answer"><p>${button("accept", "Sí, acepto")} ${button("decline", "No, gracias")}</p></form></section>`,
  );
}

export function pageMessage(ctx: Ctx, title: string, text: string): string {
  return layout(ctx, `Routes: ${title}`, `<h1>${esc(title)}</h1><section><p>${esc(text)}</p></section>`, { footer: false });
}

// ---------------------------------------------------------------------------------------------
// The browser call: SpeechRecognition (es-ES) for the mentor, speechSynthesis for the agent, a text box as fallback.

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
    var p = el("p", { className: who, textContent: (who === "agent" ? "Routes: " : "Tú: ") + t });
    $("log").appendChild(p);
  }
  function post(path, body) {
    return fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.ok = r.ok; return j; }); })
      .catch(function () { return { ok: false, error: "No hemos podido conectar. Inténtalo de nuevo." }; });
  }
  function speak(t, then) {
    if (!synth || !$("sound").checked) return then();
    var u = new SpeechSynthesisUtterance(t);
    u.lang = "es-ES";
    u.onend = then; u.onerror = then;
    synth.cancel(); synth.speak(u);
  }
  function listen() {
    if (!SR || finished || busy) return;
    var heard = false;
    try { rec = new SR(); } catch (e) { return; }
    rec.lang = "es-ES"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = function (e) { heard = true; send(e.results[0][0].transcript); };
    rec.onerror = function () { status("No te he oído. Pulsa «Hablar» o escribe tu respuesta."); };
    rec.onend = function () { if (!heard && !$("status").textContent) status("Pulsa «Hablar» o escribe tu respuesta."); };
    status("Te escucho...");
    try { rec.start(); } catch (e) { status("Escribe tu respuesta."); }
  }
  function handle(r) {
    busy = false;
    if (!r.ok) { status(r.error || "Algo ha fallado. Inténtalo de nuevo."); return; }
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
    status("Preparando tu ficha...");
    post("/call/finish").then(function (r) {
      if (!r.ok) { status(r.error || "No hemos podido preparar la ficha."); return; }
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
    c.appendChild(el("h2", { textContent: "Esto es lo que hemos entendido" }));
    c.appendChild(el("p", { className: "hint", textContent: fallback ? "No hemos podido preparar la ficha automáticamente: revisa lo que ya sabemos y completa lo que falte." : "Corrige lo que no sea cierto y confirma." }));
    var edu = el("textarea", { rows: 3, value: card.education.join("\n") });
    var city = el("input", { type: "text", maxLength: 100, value: card.city });
    c.appendChild(box("Estudios (uno por línea)", [edu]));
    c.appendChild(box("Ciudad", [city]));
    var rows = card.stages.map(function (s) {
      var f = { title: el("input", { type: "text", maxLength: 200, value: s.title, placeholder: "Puesto" }),
        kind: el("input", { type: "text", maxLength: 200, value: s.companyKind, placeholder: "Tipo de empresa" }),
        city: el("input", { type: "text", maxLength: 100, value: s.city, placeholder: "Ciudad" }),
        from: el("input", { type: "text", maxLength: 7, value: s.from, placeholder: "Desde AAAA-MM" }),
        to: el("input", { type: "text", maxLength: 7, value: s.to || "", placeholder: "Hasta AAAA-MM" }),
        cur: el("input", { type: "checkbox", checked: s.to === null }) };
      return { f: f, node: el("div", { className: "stage" }, [f.title, f.kind, f.city, f.from, f.to, el("label", {}, [f.cur, " Es mi trabajo actual"])]) };
    });
    c.appendChild(box("Trabajos, del más antiguo al más reciente", rows.map(function (r) { return r.node; })));
    var help = cfg.helpTypes.map(function (h) { return pick("checkbox", "help", h, h, card.helpTypes.indexOf(h) >= 0); });
    var topic = el("input", { type: "text", maxLength: 300, value: card.topic });
    c.appendChild(box("1. ¿En qué puedes ayudar?", help.concat([el("label", {}, ["Un tema en una línea", topic])])));
    var calls = cfg.calls.map(function (o) { return pick("radio", "calls", String(o.value), o.label, card.callsPerMonth === o.value); });
    c.appendChild(box("2. ¿Cuántas charlas al mes aceptas?", calls));
    var aud = cfg.audiences.map(function (o) { return pick("checkbox", "aud", o.value, o.label, card.audience.indexOf(o.value) >= 0); });
    c.appendChild(box("3. ¿A quién prefieres ayudar?", aud));
    var ok = el("button", { type: "button", textContent: "Confirmar" });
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
      ok.disabled = true; status("Guardando...");
      post("/call/confirm", { card: out }).then(function (r) {
        if (!r.ok) { ok.disabled = false; status(r.error || "No hemos podido guardar."); return; }
        location.href = base + "?m=saved";
      });
    };
  }

  $("start").onclick = function () {
    $("start").disabled = true; busy = true; status("Conectando...");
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
