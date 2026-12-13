import { chatTurn, askJson, hasKey, type ChatMessage } from "./claude";
import { redactContact, scrubCompany } from "./guard";
import { all, clock, get, logEvent, now, parseJsonArray, run, tx, type Db } from "./db";
import { chooseStages, completeness } from "./completeness";
import { importRows, linkToPerson } from "./import";
import { educationEntries } from "./mentors";
import { personOptedOut } from "./suppression";
import { normalizeStore } from "./normalize";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES, helpLabel, type CallChannel, type Channel, type DraftCard, type ImportStage, type MissingField } from "./types";

// Level C: a short conversation with the agent (text or voice), asking ONLY for what is missing
// (the mentor-facing matching gaps and the three onboarding answers). Then Claude turns the
// transcript into a card, and the mentor confirms it. Without a key the agent asks a fixed English
// question per missing item; extraction needs a key. Claude never sees a name, email, phone or
// company name: it gets titles, areas, dates, degrees, the city and the mentor's own words with
// contact data redacted.

const ASKED: MissingField[] = ["education", "current_job", "job_dates", "city", "help", "calls_per_month", "audience"];

type Turn = { role: "agent" | "mentor"; text: string };
type EnrichmentRow = { id: number; person_id: string; channel: Channel; status: string; missing: string; transcript: string; scheduled_for: string | null };

const ITEM_TEXT: Record<string, string> = {
  education: "studies (degree)",
  current_job: "current job (job title and kind of company)",
  job_dates: "start and end month and year of each job",
  city: "the city they live in",
  help: "what they can help with (kinds of help and a topic in one line)",
  calls_per_month: "how many calls a month they want (0, 1, 2, 3 or 5; 0 pauses)",
  audience: "whom they prefer to help",
};

const HELP_CHOICES = HELP_TYPES.map(helpLabel).join("; ");
const AUDIENCE_WORDS = "people from your university, with your degree, from your original sector, in your city, who speak your language, people changing careers, students and recent graduates, or anyone";

const FIXED_QUESTION: Record<string, string> = {
  education: "What did you study? Tell me the degree and, if you like, the university.",
  current_job: "What is your current job? Tell me the job title, what kind of company it is (no need for its name) and since which month and year.",
  job_dates: "For each job you have had, in which month and year did you start and finish? No company names, just the job title and the dates.",
  city: "Which city do you live in?",
  help: `What can you help with? Choose from: ${HELP_CHOICES}. And in one line, what could you give advice on?`,
  calls_per_month: "How many calls a month suit you: 0 (paused), 1, 2, 3 or 5?",
  audience: `Whom do you prefer to help? For example: ${AUDIENCE_WORDS}.`,
};

const FIXED_INTRO =
  "Hello, I'm an AI assistant from the platform. I'm writing because there are people who are today where you once were and would like to know your path. I only ask what I'm missing, one thing at a time. You can stop whenever you want or ask us not to write to you again.";
const FIXED_CLOSING = "Thank you, that's what I needed. Now I'll show you a card with what you told me, so you can confirm or correct it.";

const SYSTEM = `You are an AI assistant of a platform that connects people who want to change careers with mentors who already made that move. You are talking to a mentor (in English, by text or by voice) to complete their profile. In your first sentence you introduce yourself as an AI assistant, not a person (never as an agent).

Why you are writing: there are people who are today where the mentor once was and want to know how their path went. Say it in your own words, briefly and warmly.

What you ask: ONLY the missing items, which you will see in the first message, and nothing else. One item per turn, with a short question. For each job ask for the start and end month and year. Do not ask for company names: the kind of company is enough; if they say a name, do not repeat it. Do not ask for a phone number, an email or anything that is not in the list of what is missing.
- For "what they can help with": the possible kinds of help are ${HELP_CHOICES}, plus a topic in one line.
- For calls a month: 0 (paused), 1, 2, 3 or 5.
- For whom they prefer to help: ${AUDIENCE_WORDS}.

Once, at the start, remind them that they can stop or ask us not to write to them again at any moment.

Style: short sentences, plain friendly English, no lists or emojis, at most three sentences per turn (it may be read aloud). Some of what we know (job titles, sectors) is in Spanish: you may say it as it is.

When you have everything that was missing, close with a short summary of what you understood, ask them to confirm it and end the message with the literal text [END].`;

const END = "[END]";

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
      to: s.is_current ? "current" : (s.to_ym ?? ""),
    })),
  };
}

const toMessages = async (db: Db, e: EnrichmentRow, turns: Turn[]): Promise<ChatMessage[]> => {
  const missing = parseJsonArray(e.missing).map((m) => ITEM_TEXT[m] ?? m);
  const opening = `What we already know about the mentor: ${JSON.stringify(await known(db, e.person_id))}\nWhat is still to ask: ${missing.join("; ") || "nothing"}\n(The mentor has just opened the conversation.)`;
  return [
    { role: "user", content: opening },
    ...turns.map((t): ChatMessage => ({ role: t.role === "agent" ? "assistant" : "user", content: t.role === "mentor" ? redactContact(t.text) : t.text })),
  ];
};

/** The fixed script: an intro with the first question, then one question per missing item. */
function fixedReply(missing: string[], agentTurns: number): { message: string; done: boolean } {
  if (agentTurns >= missing.length) return { message: FIXED_CLOSING, done: true };
  const q = FIXED_QUESTION[missing[agentTurns]] ?? `Tell me: ${missing[agentTurns]}.`;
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

const EXTRACT_SYSTEM = `You read the conversation between an AI assistant and a mentor and fill in their profile card. Start from what we already know and change it only with what the mentor said in the conversation.
- education: degrees, one per item, without the university.
- stages: all their jobs, oldest first; title as they said it; companyKind: what kind of company it is, never its name; city; from and to as YYYY-MM; to = null for the current job.
- city: the city where they live.
- helpTypes: only values from the allowed list, which are in Spanish; their meanings: ${HELP_TYPES.map((h) => `"${h}" = ${helpLabel(h)}`).join("; ")}. topic: one line. callsPerMonth: 0, 1, 2, 3 or 5. audience: only values from the allowed list.
If the mentor did not say something and we did not know it, leave "" (text), [] (list) or null (number). Invent nothing.`;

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
