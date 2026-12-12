import crypto from "node:crypto";
import type http from "node:http";
import { forgetMentors, sharedDb } from "./appApi";
import { bookCompletionCall, cancelCall, proposeSlots, startCall } from "./booking";
import { chooseStages, completeness } from "./completeness";
import { all, clock, get, getSecret, type Db } from "./db";
import { CALL_EARLY_MS, CALL_LATE_MS, checkCallTime, confirmEnrichment, enrichTurn, finishEnrichment } from "./enrich";
import { makeToken, readToken } from "./links";
import { bPage, confirmB } from "./onboarding";
import { educationEntries } from "./mentors";
import * as pages from "./pages";
import { bookMeeting, feedbackOpen, getMeeting, meetingLinks, readFeedback, recordFeedback } from "./meetings";
import { setRequestStatus } from "./requests";
import { optOut, personOptedOut } from "./suppression";
import { CALLS_PER_MONTH, type DraftCard } from "./types";

// The mentor pages: everything under /mentor/. Signed links (links.ts), no accounts. handleMentor returns
// false for any other URL, so the app's own router can call it first:
//   GET  /mentor/<token>                 the mentor's page, by state: opted out, level B, level C, booked, ready
//   POST /mentor/<token>/confirm         B: the three answers (confirmB)
//   POST /mentor/<token>/calls           ready: change calls per month, 0 pauses
//   POST /mentor/<token>/book            C: book a completion call (bookCompletionCall)
//   POST /mentor/<token>/cancel          cancel the booked call
//   POST /mentor/<token>/optout          opt out (origin stop_link)
//   POST /mentor/<token>/call/start      the browser call: the agent's first line (startCall)
//   POST /mentor/<token>/call/turn       { text } -> the agent's next line (enrichTurn)
//   POST /mentor/<token>/call/finish     -> the draft card (finishEnrichment, or the known data without a key)
//   POST /mentor/<token>/call/confirm    { card } -> saved (confirmEnrichment)
//   GET  /mentor/r/<token>?a=accept|decline   the question page (changes nothing: mail scanners open links)
//   POST /mentor/r/<token>/answer        { a: accept|decline } -> answer a request (setRequestStatus)
//   POST /mentor/r/<token>/book          { when } -> book the call of an accepted request (bookMeeting), back to the page
//   GET  /mentor/r/<token>/llamada       the live call inside Routes (Jitsi embedded), from «Entrar a la llamada» (decision 672)
//   GET  /mentor/r/<token>/feedback      the after-call feedback page (M3), from the "Ya hemos hablado" button
//   POST /mentor/r/<token>/feedback      { rating, learned, secondTalk } -> the mentor's feedback after the call (recordFeedback)
//   POST /mentor/r/<token>/optout        opt out from a request email

const PREFIX = "/mentor/";
const MAX_BODY = 64 * 1024;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type Req = http.IncomingMessage;
type Res = http.ServerResponse;
type Flash = { kind: "ok" | "error"; text: string };

// Fixed messages, chosen by a short code in the redirect: the page never echoes the query string.
const FLASH: Record<string, Flash> = {
  saved: { kind: "ok", text: "Listo, hemos guardado tus respuestas. Gracias." },
  booked: { kind: "ok", text: "Llamada reservada." },
  cancelled: { kind: "ok", text: "Hemos cancelado tu llamada." },
  invalid: { kind: "error", text: "Revisa tus respuestas: marca al menos una forma de ayudar o escribe un tema, elige cuántas charlas al mes y a quién prefieres ayudar." },
  bad_phone: { kind: "error", text: "El teléfono no parece válido. Escríbelo con prefijo (+34) o con sus 9 dígitos." },
  bad_slot: { kind: "error", text: "Esa hora ya no está disponible. Elige otra." },
  phone_in_use: { kind: "error", text: "Ese teléfono no se puede usar. Prueba con otro." },
  consent: { kind: "error", text: "Necesitamos que aceptes que usemos tu teléfono para la llamada que agendas." },
  unavailable: { kind: "error", text: "Eso no está disponible ahora." },
  feedback_invalid: { kind: "error", text: "Elige una nota del 1 al 5 y si os veríais otra vez. Lo que te llevas cabe en una línea." },
};

// ---------------------------------------------------------------------------------------------
// Responses

/** `csp`: a page's own policy (only the live call page, which loads Jitsi); default: nonce scripts and styles only. */
const html = (res: Res, status: number, body: string, nonce: string, csp?: string): void => {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer", // the token is in the URL
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex",
    "content-security-policy": csp ?? `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  });
  res.end(body);
};

const json = (res: Res, status: number, data: unknown): void => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(data));
};

const redirect = (res: Res, to: string): void => {
  res.writeHead(303, { location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  res.end();
};

const newNonce = () => crypto.randomBytes(16).toString("base64");

function plainPage(res: Res, status: number, title: string, text: string): void {
  const nonce = newNonce();
  html(res, status, pages.pageMessage({ nonce, base: "", sources: [], firstName: null }, title, text), nonce);
}

// ---------------------------------------------------------------------------------------------
// Requests

async function readRaw(req: Req): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    size += buf.length;
    if (size > MAX_BODY) throw new HttpError(413, "body too large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

type Body = Record<string, unknown>;

/** A form (application/x-www-form-urlencoded) or a JSON object. Repeated form fields become arrays. */
async function readBody(req: Req): Promise<Body> {
  const raw = await readRaw(req);
  if (String(req.headers["content-type"] ?? "").includes("application/json")) {
    let v: unknown;
    try {
      v = raw ? JSON.parse(raw) : {};
    } catch {
      throw new HttpError(400, "body is not JSON");
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "body must be a JSON object");
    return v as Body;
  }
  const out: Body = Object.create(null);
  for (const [k, v] of new URLSearchParams(raw)) out[k] = k in out ? [...([] as string[]).concat(out[k] as string | string[]), v] : v;
  return out;
}

const str = (v: unknown, max: number): string => (typeof v === "string" && v.length <= max ? v : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

// ---------------------------------------------------------------------------------------------
// The person's data

const KIT_LABEL = "la encuesta de ejemplo de Nova (datos sintéticos)";

/** Where the data about this person came from, in words, for the footer. */
async function dataSources(db: Db, personId: string): Promise<string[]> {
  const out = new Set<string>();
  for (const { source } of await all<{ source: string }>(db, "SELECT source FROM pool_source_record WHERE person_id = ?", personId)) {
    if (source === "kit") out.add(KIT_LABEL);
    else if (source === "nova") out.add("perfiles profesionales de Nova");
    else if (source === "mentor") out.add("tus propias respuestas");
    else if (source.startsWith("community:")) {
      const c = await get<{ name: string }>(db, "SELECT name FROM pool_community WHERE id = ?", source.slice("community:".length));
      out.add(c ? `la comunidad ${c.name}` : "una comunidad de antiguos alumnos");
    }
  }
  return [...out];
}

const firstName = async (db: Db, personId: string): Promise<string | null> =>
  ((await get<{ name: string | null }>(db, "SELECT name FROM pool_person WHERE id = ?", personId))?.name ?? "").trim().split(/\s+/)[0] || null;

type BookedRow = { id: number; channel: string; scheduled_for: string; transcript: string };

const openBooking = (db: Db, personId: string) =>
  get<BookedRow>(db, "SELECT id, channel, scheduled_for, transcript FROM pool_enrichment WHERE person_id = ? AND status = 'open' AND scheduled_for IS NOT NULL ORDER BY id DESC LIMIT 1", personId);

const hasTurns = (transcript: string): boolean => {
  try {
    return (JSON.parse(transcript) as unknown[]).length > 0;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------------------------
// The mentor's page

async function showPerson(res: Res, db: Db, token: string, personId: string, flashCode: string | null): Promise<void> {
  const nonce = newNonce();
  const ctx: pages.Ctx = {
    nonce,
    base: `${PREFIX}${token}`,
    sources: await dataSources(db, personId),
    firstName: await firstName(db, personId),
    flash: flashCode ? FLASH[flashCode] : undefined,
  };
  if (await personOptedOut(db, personId)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
  const c = await completeness(db, personId);
  if (c.level === "C") {
    const b = await openBooking(db, personId);
    let booking: pages.Booking | null = null;
    if (b) {
      const started = hasTurns(b.transcript);
      let dueNow = false;
      let expired = false;
      try {
        checkCallTime(b.scheduled_for, clock());
        dueNow = true;
      } catch (err) {
        expired = !started && (err as Error).message === "too_late";
      }
      booking = { when: b.scheduled_for, channel: b.channel, dueNow, started, expired };
    }
    return html(res, 200, pages.pageC(ctx, c.missing, proposeSlots(clock(), 6), booking), nonce);
  }
  const page = await bPage(db, personId);
  if (c.level === "ready") return html(res, 200, pages.pageReady(ctx, page.prefill.callsPerMonth), nonce);
  return html(res, 200, pages.pageB(ctx, page.known, page.prefill), nonce);
}

const CALL_ERRORS: Record<string, [number, string]> = {
  not_booked: [409, "No tienes ninguna llamada reservada."],
  too_early: [409, `Todavía no es la hora de tu llamada. Puedes empezar ${CALL_EARLY_MS / 60_000} minutos antes.`],
  too_late: [409, `La hora de tu llamada ya pasó (hasta ${CALL_LATE_MS / 60_000} minutos después). Reserva otra.`],
  opted_out: [403, "Nos pediste que no te escribiéramos más."],
};

async function personPost(req: Req, res: Res, db: Db, token: string, personId: string, action: string): Promise<void> {
  const to = (code: string) => redirect(res, `${PREFIX}${token}${code ? `?m=${code}` : ""}`);

  if (action === "optout") {
    await optOut(db, { personId }, "stop_link");
    forgetMentors();
    return to("");
  }
  if (await personOptedOut(db, personId)) {
    if (action.startsWith("call/")) return json(res, 403, { error: CALL_ERRORS.opted_out[1], code: "opted_out" });
    return to("");
  }

  if (action === "confirm" || action === "calls") {
    const level = (await completeness(db, personId)).level;
    if (level === "C") return to("unavailable");
    const body = await readBody(req);
    const prev = (await bPage(db, personId)).prefill;
    const answers =
      action === "confirm"
        ? { helpTypes: list(body.helpTypes), topic: str(body.topic, 300), callsPerMonth: Number(str(body.callsPerMonth, 2) || NaN), audience: list(body.audience) }
        : { helpTypes: prev.helpTypes, topic: prev.topic, callsPerMonth: Number(str(body.callsPerMonth, 2) || NaN), audience: prev.audience };
    try {
      await confirmB(db, personId, answers);
    } catch {
      return to("invalid");
    }
    forgetMentors();
    return to("saved");
  }

  if (action === "book") {
    const body = await readBody(req);
    if (str(body.consent, 10) !== "yes") return to("consent");
    try {
      await bookCompletionCall(db, personId, { when: str(body.when, 40), phone: str(body.phone, 30), channel: "web_voice" });
    } catch (err) {
      const code = (err as Error).message;
      return to(code === "bad_phone" ? "bad_phone" : code === "phone_in_use" ? "phone_in_use" : ["bad_time", "time_in_past", "too_far", "outside_window"].includes(code) ? "bad_slot" : "unavailable");
    }
    return to("booked");
  }

  if (action === "cancel") {
    const b = await openBooking(db, personId);
    if (b) await cancelCall(db, b.id);
    return to("cancelled");
  }

  if (action.startsWith("call/")) return callApi(req, res, db, personId, action.slice("call/".length));
  throw new HttpError(404, "not found");
}

// ---------------------------------------------------------------------------------------------
// The browser call

/** What the pool already knows, as a card to edit: the way out when Claude cannot make one. */
async function knownCard(db: Db, personId: string): Promise<DraftCard> {
  const page = await bPage(db, personId);
  return {
    education: (await educationEntries(db, personId)).map((e) => e.name),
    stages: ((await chooseStages(db, personId))?.stages ?? []).map((s) => ({ title: s.title, companyKind: s.company_kind ?? "", city: s.city ?? "", from: s.from_ym ?? "", to: s.is_current ? null : (s.to_ym ?? "") })),
    city: page.known.city ?? "",
    helpTypes: page.prefill.helpTypes,
    topic: page.prefill.topic,
    callsPerMonth: page.prefill.callsPerMonth,
    audience: page.prefill.audience,
  };
}

const isStrings = (v: unknown, n: number, max: number): v is string[] => Array.isArray(v) && v.length <= n && v.every((x) => typeof x === "string" && x.length <= max);

/** The card the mentor confirmed, checked field by field (anything else is a 400, never a crash inside the pool). */
function readCard(v: unknown): DraftCard {
  const bad = () => new HttpError(400, "card is not valid");
  const c = v as Partial<DraftCard> | null;
  if (!c || typeof c !== "object") throw bad();
  if (!isStrings(c.education, 10, 200) || !isStrings(c.helpTypes, 10, 100) || !isStrings(c.audience, 10, 100)) throw bad();
  if (typeof c.city !== "string" || c.city.length > 100 || typeof c.topic !== "string" || c.topic.length > 300) throw bad();
  if (c.callsPerMonth !== null && !(CALLS_PER_MONTH as readonly unknown[]).includes(c.callsPerMonth)) throw bad();
  if (!Array.isArray(c.stages) || c.stages.length > 15) throw bad();
  for (const s of c.stages) {
    if (!s || typeof s !== "object" || ![s.title, s.companyKind, s.city, s.from].every((x) => typeof x === "string" && x.length <= 200) || !(s.to === null || (typeof s.to === "string" && s.to.length <= 7))) throw bad();
  }
  return c as DraftCard;
}

async function callApi(req: Req, res: Res, db: Db, personId: string, action: string): Promise<void> {
  const fail = (code: string) => {
    const [status, error] = CALL_ERRORS[code] ?? [500, "Algo ha fallado."];
    return json(res, status, { error, code });
  };
  const e = await openBooking(db, personId);
  if (!e || e.channel !== "web_voice") return fail("not_booked");
  const body = await readBody(req);
  try {
    if (action === "start") {
      // The first line is the booked call's check (startCall); a call already begun just continues.
      return json(res, 200, hasTurns(e.transcript) ? await enrichTurn(db, e.id) : await startCall(db, e.id));
    }
    if (action === "turn") {
      const text = str(body.text, 2000).trim();
      if (!text) throw new HttpError(400, "text is required");
      return json(res, 200, await enrichTurn(db, e.id, text));
    }
    if (action === "finish") {
      try {
        return json(res, 200, { card: await finishEnrichment(db, e.id), fallback: false });
      } catch {
        return json(res, 200, { card: await knownCard(db, personId), fallback: true }); // no key, or the API failed
      }
    }
    if (action === "confirm") {
      await confirmEnrichment(db, e.id, readCard(body.card));
      forgetMentors();
      return json(res, 200, { ok: true, level: (await completeness(db, personId)).level });
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const code = (err as Error).message;
    if (code in CALL_ERRORS) return fail(code);
    throw err;
  }
  throw new HttpError(404, "not found");
}

// ---------------------------------------------------------------------------------------------
// Answering a request

async function requestRoute(req: Req, res: Res, db: Db, url: URL, secret: string, segs: string[]): Promise<void> {
  const t = readToken(secret, segs[1] ?? "");
  const row = t?.kind === "r" ? await get<{ mentor_id: string; status: string }>(db, "SELECT mentor_id, status FROM pool_request WHERE id = ?", t.id) : undefined;
  if (!t || !row) throw new HttpError(404, "not found");
  const base = `${PREFIX}r/${segs[1]}`;
  const nonce = newNonce();
  const ctx: pages.Ctx = { nonce, base, sources: await dataSources(db, row.mentor_id), firstName: null };

  if (segs.length === 3 && segs[2] === "optout") {
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    await optOut(db, { personId: row.mentor_id }, "stop_link");
    forgetMentors();
    return html(res, 200, pages.pageOptedOut(ctx), nonce);
  }
  const profile = `${PREFIX}${makeToken(secret, "m", row.mentor_id)}`;
  const answered = row.status === "accepted" || row.status === "declined";
  const outcome = (): "accepted" | "declined" | "expired" => (answered ? (row.status as "accepted" | "declined") : "expired");
  const toPage = (code: string) => redirect(res, `${base}?a=accept${code ? `&m=${code}` : ""}`);
  const toFeedback = (code: string) => redirect(res, `${base}/feedback${code ? `?m=${code}` : ""}`);

  // M3, the mentor's feedback after the call, is its own page: GET shows the form (or the thanks), POST saves it.
  if (segs.length === 3 && segs[2] === "feedback" && req.method === "GET") {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    const m = row.status === "accepted" ? await getMeeting(db, t.id) : null;
    if (!m) return toPage(row.status === "accepted" ? "" : "unavailable");
    if (!m.mentorFeedback && !feedbackOpen(m)) return toPage("");
    const code = url.searchParams.get("m");
    if (code === "feedback_invalid") ctx.flash = FLASH[code];
    return html(res, 200, pages.pageFeedback(ctx, `${base}?a=accept`, !!m.mentorFeedback), nonce);
  }

  // The live call inside Routes (decision 672): Jitsi embedded, only for a booked call of this request.
  if (segs.length === 3 && segs[2] === "llamada" && req.method === "GET") {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    const m = row.status === "accepted" ? await getMeeting(db, t.id) : null;
    if (!m) return toPage(row.status === "accepted" ? "" : "unavailable");
    return html(res, 200, pages.pageLiveCall(ctx, m.room, m.scheduledFor, `${base}?a=accept`), nonce, pages.liveCallCsp(nonce));
  }

  // After accepting: book the call (M1 -> M2) and save the mentor's feedback after it (M3).
  if (segs.length === 3 && (segs[2] === "book" || segs[2] === "feedback")) {
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    if (row.status !== "accepted") return toPage("unavailable");
    const body = await readBody(req);
    try {
      if (segs[2] === "book") await bookMeeting(db, t.id, str(body.when, 40));
      else await recordFeedback(db, t.id, "mentor", readFeedback(body));
    } catch (err) {
      const code = (err as Error).message;
      if (code === "bad_feedback") return toFeedback("feedback_invalid");
      if (code === "already_given") return toFeedback("");
      if (code === "already_booked") return toPage("");
      return toPage(segs[2] === "book" ? "bad_slot" : "unavailable");
    }
    return segs[2] === "book" ? toPage("booked") : toFeedback("");
  }
  const showAccepted = async (already: boolean): Promise<void> => {
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    const m = await getMeeting(db, t.id);
    const code = url.searchParams.get("m");
    // No banner for "booked": the page title "Charla reservada" already says it (Mario's review, M2).
    if (code && code !== "booked" && Object.hasOwn(FLASH, code)) ctx.flash = FLASH[code];
    const view: pages.AcceptedView = {
      already,
      profileLink: profile,
      slots: m ? [] : proposeSlots(clock(), 6),
      meeting: m && { when: m.scheduledFor, ...meetingLinks(m), feedbackOpen: feedbackOpen(m), feedbackGiven: !!m.mentorFeedback },
    };
    return html(res, 200, pages.pageAccepted(ctx, view), nonce);
  };

  // Opening a link only asks. Mail scanners and previewers fetch every GET link before the person clicks, so
  // the answer is a POST (a button), never a GET: otherwise a scanner could accept for the mentor.
  if (segs.length === 2) {
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    const a = url.searchParams.get("a");
    if (a !== "accept" && a !== "decline") throw new HttpError(400, "bad link");
    if (row.status === "accepted") return showAccepted(true);
    if (row.status !== "sent") return html(res, 200, pages.pageRequest(ctx, outcome(), answered, profile), nonce);
    if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
    return html(res, 200, pages.pageRequestAsk(ctx, a), nonce);
  }
  if (segs.length !== 3 || segs[2] !== "answer") throw new HttpError(404, "not found");
  if (req.method !== "POST") throw new HttpError(405, "method not allowed");
  const a = String((await readBody(req)).a ?? "");
  if (a !== "accept" && a !== "decline") throw new HttpError(400, "bad answer");
  // Only a pending request changes; a second answer never flips one already given.
  if (row.status === "accepted") return showAccepted(true);
  if (row.status !== "sent") return html(res, 200, pages.pageRequest(ctx, outcome(), answered, profile), nonce);
  // Someone who opted out answers nothing (no contact after "no more messages"): the request stays open and expires.
  if (await personOptedOut(db, row.mentor_id)) return html(res, 200, pages.pageOptedOut(ctx), nonce);
  await setRequestStatus(db, t.id, a === "accept" ? "accepted" : "declined");
  if (a === "accept") return showAccepted(false);
  return html(res, 200, pages.pageRequest(ctx, "declined", false, profile), nonce);
}

// ---------------------------------------------------------------------------------------------

async function route(req: Req, res: Res, db: Db, url: URL): Promise<void> {
  const segs = url.pathname.slice(PREFIX.length).split("/");
  if (segs[segs.length - 1] === "") segs.pop();
  const secret = await getSecret(db);
  if (segs[0] === "r") return requestRoute(req, res, db, url, secret, segs);

  const t = readToken(secret, segs[0] ?? "");
  const personId = t?.kind === "m" ? t.id : undefined;
  if (!personId || !(await get(db, "SELECT 1 AS x FROM pool_person WHERE id = ?", personId))) throw new HttpError(404, "not found");

  if (segs.length === 1) {
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    const m = url.searchParams.get("m");
    return showPerson(res, db, segs[0], personId, m && Object.hasOwn(FLASH, m) ? m : null);
  }
  if (req.method !== "POST") throw new HttpError(405, "method not allowed");
  return personPost(req, res, db, segs[0], personId, segs.slice(1).join("/"));
}

/**
 * Handle any URL under /mentor/ and return true; return false for anything else (the caller goes on).
 * `db` is for tests: by default the pool's shared connection (DATABASE_URL).
 */
export async function handleMentor(req: Req, res: Res, db?: Db): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return false;
  }
  if (!url.pathname.startsWith(PREFIX)) return false;
  // No database configured (caminos on the kit only): the mentor pages do not exist, the app answers its own 404.
  if (!db && !process.env.DATABASE_URL) return false;
  try {
    await route(req, res, db ?? (await sharedDb()), url);
  } catch (err) {
    if (res.headersSent) return true;
    const isJson = url.pathname.includes("/call/");
    if (err instanceof HttpError) {
      if (isJson) json(res, err.status, { error: err.status === 404 ? "No encontrado." : "Petición no válida." });
      else if (err.status === 404) plainPage(res, 404, "Enlace no válido", "Este enlace no es válido o está incompleto. Usa el enlace del mensaje que recibiste.");
      else plainPage(res, err.status, err.status === 405 ? "No disponible" : "Petición no válida", "No hemos podido atender esta petición.");
    } else {
      // No names, emails or phones in logs: only what kind of failure it was.
      console.error(`[mentor] ${(err as { code?: string }).code ?? (err as Error).name}${process.env.POOL_DEBUG === "1" ? `: ${(err as Error).message}` : ""}`);
      if (isJson) json(res, 500, { error: "Algo ha fallado. Inténtalo de nuevo." });
      else plainPage(res, 500, "Algo ha fallado", "Inténtalo de nuevo en unos minutos.");
    }
  }
  return true;
}
