import { chatTurn, askJson, hasKey, type ChatMessage } from "./claude";
import { redactContact, scrubCompany } from "./guard";
import { all, clock, get, logEvent, now, parseJsonArray, run, tx, type Db } from "./db";
import { chooseStages, completeness } from "./completeness";
import { importRows, linkToPerson } from "./import";
import { educationEntries } from "./mentors";
import { personOptedOut } from "./suppression";
import { normalizeStore } from "./normalize";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES, type CallChannel, type Channel, type DraftCard, type ImportStage, type MissingField } from "./types";

// Level C: a short conversation with the agent (text or voice), asking ONLY for what is missing
// (the mentor-facing matching gaps and the three onboarding answers). Then Claude turns the
// transcript into a card, and the mentor confirms it. Without a key the agent asks a fixed Spanish
// question per missing item; extraction needs a key. Claude never sees a name, email, phone or
// company name: it gets titles, areas, dates, degrees, the city and the mentor's own words with
// contact data redacted.

const ASKED: MissingField[] = ["education", "current_job", "job_dates", "city", "help", "calls_per_month", "audience"];

type Turn = { role: "agent" | "mentor"; text: string };
type EnrichmentRow = { id: number; person_id: string; channel: Channel; status: string; missing: string; transcript: string; scheduled_for: string | null };

const ITEM_TEXT: Record<string, string> = {
  education: "estudios (titulación)",
  current_job: "trabajo actual (puesto y tipo de empresa)",
  job_dates: "mes y año de inicio y de fin de cada trabajo",
  city: "ciudad en la que vive",
  help: "en qué puede ayudar (tipos de ayuda y un tema en una línea)",
  calls_per_month: "cuántas llamadas al mes quiere hacer (0, 1, 2, 3 o 5; 0 pausa)",
  audience: "a quién prefiere ayudar",
};

const FIXED_QUESTION: Record<string, string> = {
  education: "¿Qué estudiaste? Dime la titulación y, si quieres, la universidad.",
  current_job: "¿Cuál es tu trabajo actual? Dime el puesto, qué tipo de empresa es (no hace falta el nombre) y desde qué mes y año.",
  job_dates: "Para cada trabajo que has tenido, ¿en qué mes y año empezaste y terminaste? Sin nombres de empresa, solo puesto y fechas.",
  city: "¿En qué ciudad vives?",
  help: `¿En qué puedes ayudar? Elige entre: ${HELP_TYPES.join("; ")}. Y en una línea, ¿sobre qué podrías aconsejar?`,
  calls_per_month: "¿Cuántas llamadas al mes te vienen bien: 0 (en pausa), 1, 2, 3 o 5?",
  audience: "¿A quién prefieres ayudar? Por ejemplo: gente de tu misma universidad, tu mismo grado, tu mismo sector de origen, tu ciudad, tu idioma, gente que cambia de carrera, estudiantes y recién graduados, o cualquiera.",
};

const FIXED_INTRO =
  "Hola, soy un agente de IA de la plataforma. Te escribo porque hay personas que están hoy donde tú estuviste y querrían conocer tu camino. Solo te pregunto lo que me falta, una cosa cada vez. Puedes parar cuando quieras o pedir que no te escribamos más.";
const FIXED_CLOSING = "Gracias, con esto tengo lo que necesitaba. Ahora te enseño una ficha con lo que me has contado, para que la confirmes o la corrijas.";

const SYSTEM = `Eres un agente de IA de una plataforma que pone en contacto a personas que quieren cambiar de carrera con mentores que ya hicieron ese camino. Hablas con un mentor (en español, por texto o por voz) para completar su ficha. Te presentas como agente de IA, no como persona, en la primera frase.

Por qué escribes: hay personas que están hoy donde el mentor estuvo un día y quieren saber cómo fue su camino. Dilo con tus palabras, de forma breve y cálida.

Qué preguntas: SOLO los puntos que faltan, que verás en el primer mensaje, y nada más. Un punto por turno, con una pregunta corta. Para cada trabajo pide el mes y el año de inicio y de fin. No pidas nombres de empresa: basta con qué tipo de empresa es; si te dice un nombre, no lo repitas. No pidas teléfono, correo ni ningún dato que no esté en la lista de lo que falta.
- Para "en qué puede ayudar": los tipos de ayuda posibles son ${HELP_TYPES.join("; ")}, y un tema en una línea.
- Para las llamadas al mes: 0 (en pausa), 1, 2, 3 o 5.
- Para a quién prefiere ayudar: ${AUDIENCES.join(", ")}.

Una sola vez, al principio, recuérdale que puede parar o pedir que no le escribamos más en cualquier momento.

Estilo: frases cortas, español cercano, sin listas ni emojis, como mucho tres frases por turno (se puede leer en voz alta).

Cuando tengas todo lo que faltaba, cierra con un resumen breve de lo que has entendido, pídele que lo confirme y termina el mensaje con el texto literal [FIN].`;

const END = "[FIN]";

/** A booked call may start at most this long before its time. */
export const CALL_EARLY_MS = 10 * 60_000;

/** ... and at most this long after it: a call is never made hours or days late. */
export const CALL_LATE_MS = 30 * 60_000;

/** The rule: no call without a booked time. Throws 'not_booked', 'too_early' or 'too_late'. */
export function checkCallTime(scheduledFor: string | null, at: Date): void {
  const t = scheduledFor ? Date.parse(scheduledFor) : NaN;
  if (Number.isNaN(t)) throw new Error("not_booked");
  if (t - at.getTime() > CALL_EARLY_MS) throw new Error("too_early");
  if (at.getTime() - t > CALL_LATE_MS) throw new Error("too_late");
}

/** The channels that are a call: they need a booked time. */
export const isCallChannel = (c: Channel): c is CallChannel => c === "phone" || c === "web_voice";

export async function loadEnrichment(db: Db, id: number): Promise<EnrichmentRow> {
  const e = await get<EnrichmentRow>(db, "SELECT id, person_id, channel, status, missing, transcript, scheduled_for FROM pool_enrichment WHERE id = ?", id);
  if (!e) throw new Error(`Unknown enrichment ${id}`);
  return e;
}

/** Insert an open enrichment with what is missing now; `booking` makes it a booked call (booking.ts). No event. */
export async function createEnrichment(db: Db, personId: string, channel: Channel, booking?: { scheduledFor: string; bookedAt: string }): Promise<{ id: number; missing: MissingField[] }> {
  const missing = (await completeness(db, personId)).missing.filter((m) => ASKED.includes(m));
  const { insertId } = await run(
    db,
    "INSERT INTO pool_enrichment (person_id, channel, status, missing, started_at, scheduled_for, booked_at) VALUES (?, ?, 'open', ?, ?, ?, ?)",
    personId,
    channel,
    JSON.stringify(missing),
    now(),
    booking?.scheduledFor ?? null,
    booking?.bookedAt ?? null,
  );
  return { id: insertId, missing };
}

/** The browser text flow: starts at once. A call (phone, web_voice) needs a booked time and goes through booking.ts instead. */
export async function startEnrichment(db: Db, personId: string, channel: Exclude<Channel, CallChannel>): Promise<number> {
  if (isCallChannel(channel)) throw new Error("not_booked");
  if (await personOptedOut(db, personId)) throw new Error("This person has opted out");
  return tx(db, async (db) => {
    const { id, missing } = await createEnrichment(db, personId, channel);
    await logEvent(db, "enrichment_started", { personId, data: { enrichmentId: id, missing, channel } });
    return id;
  });
}

/** What we already know, as Claude may see it: titles (without the employer), areas, company kinds, cities, dates, degrees. */
async function known(db: Db, personId: string) {
  return {
    education: (await educationEntries(db, personId)).map((e) => e.name),
    city: (await get<{ city: string | null }>(db, "SELECT city FROM pool_person WHERE id = ?", personId))?.city ?? "",
    stages: ((await chooseStages(db, personId))?.stages ?? []).map((s) => ({
      title: scrubCompany(s.title, s.company),
      area: s.area ?? "",
      companyKind: s.company_kind ?? "",
      city: s.city ?? "",
      from: s.from_ym ?? "",
      to: s.is_current ? "actual" : (s.to_ym ?? ""),
    })),
  };
}

const toMessages = async (db: Db, e: EnrichmentRow, turns: Turn[]): Promise<ChatMessage[]> => {
  const missing = parseJsonArray(e.missing).map((m) => ITEM_TEXT[m] ?? m);
  const opening = `Lo que ya sabemos del mentor: ${JSON.stringify(await known(db, e.person_id))}\nLo que falta por preguntar: ${missing.join("; ") || "nada"}\n(El mentor acaba de abrir la conversación.)`;
  return [
    { role: "user", content: opening },
    ...turns.map((t): ChatMessage => ({ role: t.role === "agent" ? "assistant" : "user", content: t.role === "mentor" ? redactContact(t.text) : t.text })),
  ];
};

/** The fixed script: an intro with the first question, then one question per missing item. */
function fixedReply(missing: string[], agentTurns: number): { message: string; done: boolean } {
  if (agentTurns >= missing.length) return { message: FIXED_CLOSING, done: true };
  const q = FIXED_QUESTION[missing[agentTurns]] ?? `Cuéntame: ${missing[agentTurns]}.`;
  return { message: agentTurns === 0 ? `${FIXED_INTRO} ${q}` : q, done: false };
}

/**
 * Add the mentor's text (if any) and return the agent's next message. A call (phone or
 * web_voice, or any enrichment with a booked time) cannot start without a booked time, before it or
 * long after it: with an empty transcript this throws 'not_booked', 'too_early' or 'too_late'. `at` is for tests.
 */
export function enrichTurn(db: Db, enrichmentId: number, mentorText?: string, at: Date = clock()): Promise<{ message: string; done: boolean }> {
  // A turn reads the transcript, waits for Claude and writes the whole transcript back, so two at once (a double
  // submit, speech recognition and the text box together) would overwrite each other. Turns of one conversation
  // run one after another; the app is one process, so a queue here is enough.
  const next = (turnQueue.get(enrichmentId) ?? Promise.resolve()).then(() => runTurn(db, enrichmentId, mentorText, at));
  const tail = next.then(() => undefined, () => undefined);
  turnQueue.set(enrichmentId, tail);
  void tail.then(() => turnQueue.get(enrichmentId) === tail && turnQueue.delete(enrichmentId));
  return next;
}

const turnQueue = new Map<number, Promise<void>>();

async function runTurn(db: Db, enrichmentId: number, mentorText: string | undefined, at: Date): Promise<{ message: string; done: boolean }> {
  const e = await loadEnrichment(db, enrichmentId);
  if (e.status !== "open") throw new Error("This conversation is closed");
  const turns = JSON.parse(e.transcript) as Turn[];
  if ((e.scheduled_for || isCallChannel(e.channel)) && !turns.length) checkCallTime(e.scheduled_for, at);
  if (!mentorText?.trim() && turns.length && turns[turns.length - 1].role === "agent") {
    return { message: turns[turns.length - 1].text, done: turns[turns.length - 1].text === FIXED_CLOSING };
  }
  if (mentorText?.trim()) turns.push({ role: "mentor", text: mentorText.trim() });

  let reply: { message: string; done: boolean } | undefined;
  if (hasKey()) {
    try {
      const text = await chatTurn(SYSTEM, await toMessages(db, e, turns), db);
      reply = { message: text.replace(END, "").trim(), done: text.includes(END) };
    } catch {
      reply = undefined; // any API problem: keep the conversation going with the fixed script
    }
  }
  reply ??= fixedReply(parseJsonArray(e.missing), turns.filter((t) => t.role === "agent").length);
  turns.push({ role: "agent", text: reply.message });
  await run(db, "UPDATE pool_enrichment SET transcript = ? WHERE id = ?", JSON.stringify(turns), enrichmentId);
  return reply;
}

const EXTRACT_SYSTEM = `Lees la conversación entre un agente y un mentor y rellenas su ficha. Parte de lo que ya sabemos y cámbialo solo con lo que el mentor dijo en la conversación.
- education: titulaciones, una por elemento, sin universidad.
- stages: todos sus trabajos, del más antiguo al más reciente; title tal como lo dijo; companyKind: qué tipo de empresa es, nunca su nombre; city; from y to en formato YYYY-MM; to = null en el trabajo actual.
- city: la ciudad donde vive.
- helpTypes: solo de la lista permitida. topic: una línea. callsPerMonth: 0, 1, 2, 3 o 5. audience: solo de la lista permitida.
Si el mentor no dijo algo y no lo sabíamos, deja "" (texto), [] (lista) o null (número). No inventes nada.`;

export const cardSchema = {
  type: "object",
  properties: {
    education: { type: "array", items: { type: "string" } },
    stages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          companyKind: { type: "string" },
          city: { type: "string" },
          from: { type: "string" },
          to: { type: ["string", "null"] },
        },
        required: ["title", "companyKind", "city", "from", "to"],
        additionalProperties: false,
      },
    },
    city: { type: "string" },
    helpTypes: { type: "array", items: { type: "string", enum: [...HELP_TYPES] } },
    topic: { type: "string" },
    callsPerMonth: { anyOf: [{ type: "integer", enum: [...CALLS_PER_MONTH] }, { type: "null" }] }, // the API rejects one enum over a type list
    audience: { type: "array", items: { type: "string", enum: [...AUDIENCES] } },
  },
  required: ["education", "stages", "city", "helpTypes", "topic", "callsPerMonth", "audience"],
  additionalProperties: false,
};

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const strings = (xs: unknown): string[] => (Array.isArray(xs) ? xs.map((x) => String(x).trim()).filter(Boolean) : []);

/** Keep only what the card may hold: allowed choices, valid months. Anything else becomes a gap. */
function cleanCard(c: DraftCard): DraftCard {
  return {
    education: strings(c.education),
    stages: (c.stages ?? [])
      .filter((s) => s.title?.trim())
      .map((s) => ({
        title: s.title.trim(),
        companyKind: (s.companyKind ?? "").trim(),
        city: (s.city ?? "").trim(),
        from: YM.test(s.from ?? "") ? s.from : "",
        to: s.to === null ? null : YM.test(s.to ?? "") ? s.to : "",
      })),
    city: (c.city ?? "").trim(),
    helpTypes: strings(c.helpTypes).filter((h) => (HELP_TYPES as readonly string[]).includes(h)),
    topic: (c.topic ?? "").trim(),
    callsPerMonth: (CALLS_PER_MONTH as readonly number[]).includes(c.callsPerMonth as number) ? c.callsPerMonth : null,
    audience: strings(c.audience).filter((a) => (AUDIENCES as readonly string[]).includes(a)),
  };
}

/** The conversation as a draft card for the mentor to confirm. Needs a key. */
export async function finishEnrichment(db: Db, enrichmentId: number): Promise<DraftCard> {
  if (!hasKey()) throw new Error("Turning the conversation into a card needs ANTHROPIC_API_KEY");
  const e = await loadEnrichment(db, enrichmentId);
  const turns = (JSON.parse(e.transcript) as Turn[]).map((t) => ({ role: t.role, text: t.role === "mentor" ? redactContact(t.text) : t.text }));
  const card = await askJson<DraftCard>("talk", EXTRACT_SYSTEM, { known: await known(db, e.person_id), missing: parseJsonArray(e.missing), transcript: turns }, cardSchema, db);
  return cleanCard(card);
}

/** Area, sector, company kind and city the pool already knows for a job title, so a confirmed card needs no new call and loses nothing. */
async function knownTags(db: Db, personId: string, title: string): Promise<{ area?: string; sector?: string; companyKind?: string; city?: string }> {
  const rows = (await all<{ area: string | null; sector: string | null; company_kind: string | null; city: string | null; title: string; company: string | null }>(
    db,
    "SELECT title, company, area, sector, company_kind, city FROM pool_stage WHERE person_id = ? ORDER BY area IS NULL, sector IS NULL",
    personId,
  )).filter((r) => [r.title, scrubCompany(r.title, r.company)].some((t) => t.toLowerCase() === title.toLowerCase()));
  const first = (pick: (r: (typeof rows)[number]) => string | null) => rows.map(pick).find(Boolean) ?? undefined;
  return { area: first((r) => r.area), sector: first((r) => r.sector), companyKind: first((r) => r.company_kind), city: first((r) => r.city) };
}

/** The mentor confirmed (or edited) the card: it becomes their own answers, with consent. */
export async function confirmEnrichment(db: Db, enrichmentId: number, card: DraftCard): Promise<void> {
  const e = await loadEnrichment(db, enrichmentId);
  if (e.status !== "open") throw new Error("This conversation is closed");
  if (await personOptedOut(db, e.person_id)) throw new Error("This person has opted out");
  const c = cleanCard(card);
  const stages: ImportStage[] = [];
  for (const s of c.stages) {
    const k = await knownTags(db, e.person_id, s.title);
    stages.push({
      title: s.title,
      area: k.area,
      sector: k.sector,
      companyKind: s.companyKind || k.companyKind,
      city: s.city || k.city,
      from: s.from || undefined,
      to: s.to === null ? null : s.to || undefined,
    });
  }
  const link = await linkToPerson(db, e.person_id);
  // An empty answer clears the old one only when the agent asked for it; otherwise the old one stays.
  const asked = parseJsonArray(e.missing);
  const answered = <T extends string | string[]>(item: MissingField, value: T): T | undefined => (asked.includes(item) || value.length ? value : undefined);
  await tx(db, async (db) => {
    await importRows(db, [
      {
        source: "mentor",
        sourceKey: e.person_id,
        legalBasis: "consent",
        linkTo: link,
        city: c.city || undefined,
        education: c.education.map((degree) => ({ degree })),
        stages,
        mentor: {
          helpTypes: answered("help", c.helpTypes),
          topic: answered("help", c.topic),
          callsPerMonth: c.callsPerMonth ?? undefined,
          audience: answered("audience", c.audience),
          confirmed: true,
        },
      },
    ]);
    await run(db, "UPDATE pool_enrichment SET status = 'done', finished_at = ? WHERE id = ?", now(), enrichmentId);
    await logEvent(db, "enriched", { personId: e.person_id, data: { enrichmentId, missing: parseJsonArray(e.missing) } });
  });
  // New jobs have no area yet, so the person would be "ready" but invisible to matching until the next
  // ingest. Tag just this person now. A failure here never undoes the confirmation.
  try {
    await normalizeStore(db, { useClaude: hasKey(), personId: e.person_id });
  } catch {
    /* the next ingest fills it */
  }
}
