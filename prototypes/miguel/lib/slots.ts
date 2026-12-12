import type { Window } from "./types";

// Pure scheduling rules: no I/O, unit-tested in tests/slots.test.ts.

export const CALL_MINUTES = 20;
/** Minimum notice before a call, so nobody is booked for "in 25 minutes". */
export const MIN_LEAD_HOURS = 12;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Monday = 0 ... Sunday = 6, in the server's local time zone. */
export const weekday = (d: Date) => (d.getDay() + 6) % 7;

const sameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

export type SlotInput = {
  guideWindows: Window[];
  seekerWindows: Window[];
  booked: Date[]; // the guide's existing calls
  capPerMonth: number;
  from: Date;
  durationMin?: number;
  horizonDays?: number;
};

/** Calls the guide already has in the calendar month of `at`. */
export function callsInMonth(booked: Date[], at: Date): number {
  return booked.filter((b) => sameMonth(b, at)).length;
}

/**
 * Earliest start where a guide window and a seeker window overlap for the whole call,
 * on or after `from` (rounded up to the next 15 minutes), without clashing with the
 * guide's calls and without passing the guide's monthly cap. Null if none in the horizon.
 */
export function findSlot(input: SlotInput): Date | null {
  const duration = input.durationMin ?? CALL_MINUTES;
  const horizon = input.horizonDays ?? 14;
  const quarter = 15 * 60_000;
  const earliest = new Date(Math.ceil(input.from.getTime() / quarter) * quarter);

  for (let d = 0; d <= horizon; d++) {
    const day = new Date(earliest);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + d);
    const wd = weekday(day);

    const candidates: Date[] = [];
    for (const g of input.guideWindows.filter((w) => w.day === wd)) {
      for (const s of input.seekerWindows.filter((w) => w.day === wd)) {
        const start = Math.max(toMinutes(g.start), toMinutes(s.start));
        const end = Math.min(toMinutes(g.end), toMinutes(s.end));
        let t = new Date(day);
        t.setMinutes(start);
        if (t < earliest) t = new Date(earliest);
        const endAt = new Date(day);
        endAt.setMinutes(end);
        // Step past clashing calls inside this overlap.
        for (;;) {
          const finish = new Date(t.getTime() + duration * 60_000);
          if (finish > endAt) break;
          const clash = input.booked.find(
            (b) => b < finish && new Date(b.getTime() + duration * 60_000) > t,
          );
          if (!clash) {
            candidates.push(t);
            break;
          }
          t = new Date(clash.getTime() + duration * 60_000);
        }
      }
    }
    candidates.sort((a, b) => a.getTime() - b.getTime());
    for (const c of candidates) {
      if (callsInMonth(input.booked, c) < input.capPerMonth) return c;
    }
  }
  return null;
}
