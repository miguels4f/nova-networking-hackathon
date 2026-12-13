import { all, clock, get, logEvent, parseJsonArray, run, tx, type Db } from "./db";
import { completeness } from "./completeness";
import { CALL_LATE_MS, checkCallTime, createEnrichment, enrichTurn, loadEnrichment } from "./enrich";
import { importRows, linkToPerson, normCallPhone } from "./import";
import { personOptedOut } from "./suppression";
import type { CallChannel } from "./types";

// Level C completion calls. The rule (docs/IDEA.md): the agent only calls a mentor at the time the
// mentor booked. The mentor gives the phone number when booking (a legal basis of 'consent'); list
// phones are never imported for calls. The channel is open ('phone' or 'web_voice'): this module
// only decides WHEN a call may start; the dialer (browser page or phone provider) does the calling.
// An event never holds the phone number.

const MIN = 60_000;
const SLOT_MS = 30 * MIN;
const DUE_WINDOW_MS = 5 * MIN;
const DAY_MS = 24 * 60 * MIN;
const HORIZON_MS = 60 * DAY_MS; // a call cannot be booked further ahead than this
const ZONE = "Europe/Madrid";
const CHANNELS: readonly string[] = ["phone", "web_voice"] satisfies CallChannel[];

const madrid = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  weekday: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "longOffset",
});

/** A UTC instant as Madrid wall-clock parts and the ISO 8601 string with the Madrid offset. */
function inMadrid(t: number): { weekday: string; minutes: number; iso: string } {
  const p = Object.fromEntries(madrid.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const offset = /GMT([+-]\d{2}):?(\d{2})?/.exec(p.timeZoneName ?? "");
  const tz = offset ? `${offset[1]}:${offset[2] ?? "00"}` : "+00:00";
  return { weekday: p.weekday, minutes: Number(p.hour) * 60 + Number(p.minute), iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00${tz}` };
}

/**
 * Weekend calls are off by default. The demo day is a Sunday: POOL_CALL_WEEKENDS=1 (or the option)
 * lets proposeSlots offer, and bookCompletionCall accept, Saturday and Sunday inside 09:00 to 20:00.
 */
const weekendsAllowed = (opt?: boolean): boolean => opt ?? process.env.POOL_CALL_WEEKENDS === "1";

/** Inside the calling window: 09:00 (included) to 20:00 (excluded) Madrid, weekdays unless weekends are allowed. */
function inWindow(t: number, weekends: boolean): boolean {
  const m = inMadrid(t);
  return (weekends || (m.weekday !== "Sat" && m.weekday !== "Sun")) && m.minutes >= 9 * 60 && m.minutes < 20 * 60;
}

/**
 * The next n half-hour slots after `from`, weekdays 09:00 to 20:00 Europe/Madrid (the last slot
 * starts at 19:30), as ISO 8601 strings with the Madrid offset. Madrid's offsets are whole hours, so
 * the UTC half-hour grid is the Madrid one. `opts.weekends` (default: POOL_CALL_WEEKENDS=1) adds Saturday and Sunday.
 */
export function proposeSlots(from: Date = clock(), n = 6, opts: { weekends?: boolean } = {}): string[] {
  const weekends = weekendsAllowed(opts.weekends);
  const slots: string[] = [];
  let t = (Math.floor(from.getTime() / SLOT_MS) + 1) * SLOT_MS;
  for (let guard = 0; slots.length < n && guard < 48 * 60; guard++, t += SLOT_MS) {
    if (inWindow(t, weekends)) slots.push(inMadrid(t).iso);
  }
  return slots;
}

const ISO_WITH_OFFSET = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** The instant of an ISO 8601 string with an offset, or NaN for anything impossible (30 Feb, 24:00, 25:00). */
function parseWhen(when: string): number {
  const m = ISO_WITH_OFFSET.exec(when);
  if (!m) return NaN;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((x) => Number(x ?? 0));
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return NaN;
  return Date.parse(when);
}

/**
 * One slot a mentor offers (requests.ts, acceptRequest): the Madrid ISO of the instant, as proposeSlots writes it.
 * Throws an Error whose message is bad_time (not a real ISO 8601 time with an offset), time_in_past, too_far (more than
 * `horizonDays` ahead, default 14), outside_window (09:00 to 20:00 Madrid, weekdays unless POOL_CALL_WEEKENDS=1 or
 * `weekends`) or off_grid (not on the half hour).
 */
export function checkSlot(when: string, opts: { now?: Date; weekends?: boolean; horizonDays?: number } = {}): string {
  const at = (opts.now ?? clock()).getTime();
  const t = parseWhen(when);
  if (Number.isNaN(t)) throw new Error("bad_time");
  if (t <= at) throw new Error("time_in_past");
  if (t - at > (opts.horizonDays ?? 14) * DAY_MS) throw new Error("too_far");
  if (!inWindow(t, weekendsAllowed(opts.weekends))) throw new Error("outside_window");
  if (t % SLOT_MS !== 0) throw new Error("off_grid");
  return inMadrid(t).iso;
}

/** One half-hour cell of the accept page's calendar. `open`: checkSlot accepts it now; otherwise why not. */
export type AskSlot = { iso: string; state: "open" | "past" | "too_far" | "outside_window" };
/** One day column: `date` is the Madrid date (YYYY-MM-DD), `weekday` the short English name (Mon). */
export type AskDay = { date: string; weekday: string; today: boolean; slots: AskSlot[] };

/** How many days the accept page shows, starting today (product owner, 13 Dec): two pages of 7. */
export const ASK_DAYS = 14;

/**
 * The accept page's calendar (pages.ts pageRequestAsk): ASK_DAYS days starting today (Madrid), rolling, split into
 * pages of 7 calendar days; Saturday and Sunday are left out unless weekends are allowed (POOL_CALL_WEEKENDS=1 or
 * `opts.weekends`), so a page has 5 or 7 columns. Each day has the 22 half-hour slots from 09:00 to 19:30 Madrid, and
 * each slot says whether checkSlot accepts it at `from` (the value is the same Madrid ISO proposeSlots writes).
 */
export function askCalendar(from: Date = clock(), opts: { weekends?: boolean } = {}): AskDay[][] {
  const weekends = weekendsAllowed(opts.weekends);
  const today = inMadrid(from.getTime()).iso.slice(0, 10);
  const [y, m, d] = today.split("-").map(Number);
  const weeks: AskDay[][] = [];
  for (let i = 0; i < ASK_DAYS; i++) {
    const noon = Date.UTC(y, m - 1, d + i, 12);
    // Madrid's offset at noon is the one from 09:00 to 20:00 (the clocks change at night).
    const offset = (inMadrid(noon).minutes - 12 * 60) * MIN;
    const date = inMadrid(noon).iso.slice(0, 10);
    const weekday = inMadrid(noon).weekday;
    if (i % 7 === 0) weeks.push([]);
    if (!weekends && (weekday === "Sat" || weekday === "Sun")) continue;
    const slots: AskSlot[] = [];
    for (let s = 9 * 60; s < 20 * 60; s += 30) {
      const t = Date.UTC(y, m - 1, d + i) + s * MIN - offset;
      const iso = inMadrid(t).iso;
      let state: AskSlot["state"] = "open";
      try {
        checkSlot(iso, { now: from, weekends });
      } catch (err) {
        const code = (err as Error).message;
        state = code === "time_in_past" ? "past" : code === "too_far" ? "too_far" : "outside_window";
      }
      slots.push({ iso, state });
    }
    weeks[weeks.length - 1].push({ date, weekday, today: date === today, slots });
  }
  return weeks;
}

type Booking = { when: string; phone: string; channel: CallChannel; now?: Date; weekends?: boolean };

/**
 * The mentor books a completion call. Only a person at level C who has not opted out. `when` is ISO
 * 8601 with an offset, in the future, within 60 days and inside the calling window (09:00 to 20:00
 * Madrid, weekdays; see POOL_CALL_WEEKENDS). It is stored as the Madrid ISO of the instant, in whole
 * minutes. The phone (see normCallPhone) is stored as a 'mentor' contact with consent: a phone a list
 * already gave for this person becomes that contact. One open booking per person: booking again moves it.
 */
export async function bookCompletionCall(db: Db, personId: string, b: Booking): Promise<{ enrichmentId: number; scheduledFor: string; rebooked: boolean }> {
  const at = b.now ?? clock();
  if (await personOptedOut(db, personId)) throw new Error("opted_out");
  if ((await completeness(db, personId)).level !== "C") throw new Error("not_level_c");
  if (!CHANNELS.includes(b.channel)) throw new Error("bad_channel");
  const parsed = parseWhen(b.when);
  if (Number.isNaN(parsed)) throw new Error("bad_time");
  const t = Math.floor(parsed / MIN) * MIN;
  if (t <= at.getTime()) throw new Error("time_in_past");
  if (t - at.getTime() > HORIZON_MS) throw new Error("too_far");
  if (!inWindow(t, weekendsAllowed(b.weekends))) throw new Error("outside_window");
  const scheduledFor = inMadrid(t).iso;
  const phone = normCallPhone(b.phone);
  if (!phone) throw new Error("bad_phone");
  const owner = (await get<{ person_id: string }>(db, "SELECT person_id FROM pool_contact WHERE kind = 'phone' AND value = ?", phone))?.person_id;
  if (owner && owner !== personId) throw new Error("phone_in_use");

  return tx(db, async (db) => {
    const open = await get<{ id: number; transcript: string }>(db, "SELECT id, transcript FROM pool_enrichment WHERE person_id = ? AND status = 'open' AND scheduled_for IS NOT NULL", personId);
    if (open && parseJsonArray(open.transcript).length) throw new Error("already_started");

    // The phone the mentor gives now replaces the one they gave before.
    await run(db, "DELETE FROM pool_contact WHERE person_id = ? AND kind = 'phone' AND source = 'mentor'", personId);
    // raw: the phone is in contact only, not copied into the source record.
    await importRows(db, [{ source: "mentor", sourceKey: personId, legalBasis: "consent", linkTo: await linkToPerson(db, personId), phones: [phone], raw: { via: "booking" } }]);
    // The contact insert keeps a phone the same person already had from a list: now the mentor gave it, with consent.
    await run(db, "UPDATE pool_contact SET source = 'mentor' WHERE person_id = ? AND kind = 'phone' AND value = ?", personId, phone);

    const bookedAt = at.toISOString();
    if (open) {
      await run(db, "UPDATE pool_enrichment SET scheduled_for = ?, booked_at = ?, channel = ? WHERE id = ?", scheduledFor, bookedAt, b.channel, open.id);
      await logEvent(db, "call_rebooked", { personId, data: { enrichmentId: open.id, scheduledFor } });
      return { enrichmentId: open.id, scheduledFor, rebooked: true };
    }
    const { id } = await createEnrichment(db, personId, b.channel, { scheduledFor, bookedAt });
    await logEvent(db, "call_booked", { personId, data: { enrichmentId: id, scheduledFor } });
    return { enrichmentId: id, scheduledFor, rebooked: false };
  });
}

export type DueCall = {
  enrichmentId: number;
  personId: string;
  channel: CallChannel;
  scheduledFor: string;
  /** Only for channel 'phone': the dialer needs it. Never print it. */
  phone?: string;
};

type BookedRow = { id: number; person_id: string; channel: CallChannel; scheduled_for: string };

/**
 * Open bookings with no conversation yet, soonest first. Left out: bookings more than 30 minutes
 * past their time (expired: nobody calls late, the mentor rebooks) and mentors who opted out.
 */
async function pendingBookings(db: Db, at: Date): Promise<BookedRow[]> {
  const open = (
    await all<BookedRow & { transcript: string }>(
      db,
      "SELECT id, person_id, channel, scheduled_for, transcript FROM pool_enrichment WHERE status = 'open' AND scheduled_for IS NOT NULL",
    )
  )
    .filter((r) => !parseJsonArray(r.transcript).length)
    .filter((r) => Date.parse(r.scheduled_for) >= at.getTime() - CALL_LATE_MS);
  const rows: BookedRow[] = [];
  for (const r of open) if (!(await personOptedOut(db, r.person_id))) rows.push(r);
  return rows.sort((a, b) => Date.parse(a.scheduled_for) - Date.parse(b.scheduled_for));
}

/** What the dialer should start now: booked for the next 5 minutes or up to 30 minutes ago, no transcript yet, not opted out. */
export async function dueCalls(db: Db, at: Date = clock()): Promise<DueCall[]> {
  const calls: DueCall[] = [];
  for (const r of (await pendingBookings(db, at)).filter((r) => Date.parse(r.scheduled_for) <= at.getTime() + DUE_WINDOW_MS)) {
    const phone =
      r.channel === "phone"
        ? (await get<{ value: string }>(db, "SELECT value FROM pool_contact WHERE person_id = ? AND kind = 'phone' AND source = 'mentor' ORDER BY seq DESC LIMIT 1", r.person_id))?.value
        : undefined;
    calls.push({ enrichmentId: r.id, personId: r.person_id, channel: r.channel, scheduledFor: r.scheduled_for, ...(phone ? { phone } : {}) });
  }
  return calls;
}

/** Counts for `status`: open bookings (not yet called) and how many are due now. */
export async function callCounts(db: Db, at: Date = clock()): Promise<{ booked: number; due: number }> {
  return { booked: (await pendingBookings(db, at)).length, due: (await dueCalls(db, at)).length };
}

/**
 * Start a booked call: the agent's opening message, before any mentor text. Throws 'not_booked' when
 * the enrichment has no booked time, 'too_early' more than 10 minutes before it and 'too_late' more than 30 minutes after it.
 */
export async function startCall(db: Db, enrichmentId: number, at: Date = clock()): Promise<{ message: string; done: boolean }> {
  const e = await loadEnrichment(db, enrichmentId);
  checkCallTime(e.scheduled_for, at);
  if (await personOptedOut(db, e.person_id)) throw new Error("opted_out");
  return enrichTurn(db, enrichmentId, undefined, at);
}

/** The mentor (or the dialer) cancels a booked call that will not happen. */
export async function cancelCall(db: Db, enrichmentId: number): Promise<void> {
  const e = await loadEnrichment(db, enrichmentId);
  if (e.status === "abandoned") return;
  if (e.status !== "open") throw new Error("This conversation is closed");
  await tx(db, async (db) => {
    await run(db, "UPDATE pool_enrichment SET status = 'abandoned', finished_at = ? WHERE id = ?", clock().toISOString(), enrichmentId);
    await logEvent(db, "call_cancelled", { personId: e.person_id, data: { enrichmentId } });
  });
}
