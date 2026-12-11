import type { Window } from "./types";

export const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export const BLOCKS = [
  { label: "Mañana", start: "10:00", end: "12:00" },
  { label: "Mediodía", start: "13:00", end: "15:00" },
  { label: "Tarde", start: "15:00", end: "17:00" },
  { label: "Noche", start: "19:00", end: "21:00" },
];

const fmt = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

export const when = (iso: string | Date) => fmt.format(new Date(iso));

export const windowLabel = (w: Window) => `${DAYS[w.day]} ${w.start}–${w.end}`;

/** Checkbox values are "day|start|end". */
export function parseWindows(values: FormDataEntryValue[]): Window[] {
  const hhmm = /^\d\d:\d\d$/;
  return values.flatMap((v) => {
    const [d, start, end] = String(v).split("|");
    const day = Number(d);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !hhmm.test(start) || !hhmm.test(end)) return [];
    return [{ day, start, end }];
  });
}
