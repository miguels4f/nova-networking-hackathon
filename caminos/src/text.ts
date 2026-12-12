import type { YearMonth } from "./types";

// Small, deterministic text helpers. No model calls here: the hard filter must be explainable.

const STOP = new Set([
  "de", "del", "la", "las", "el", "los", "y", "en", "con", "para", "por", "a", "e", "o", "u",
  // degree levels say nothing about what someone studied
  "grado", "licenciatura", "diplomatura", "master", "doctorado", "curso", "experto", "universitario",
  "universitaria", "superior", "habilitante", "titulo", "estudios",
  "the", "of", "and", "in", "for", "at", "remoto", "remote", "despues", "luego", "media", "jornada", "junior", "senior", "jefe", "jefa",
]);

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Word stems: the first 5 letters, so "gestor" and "gestora", "comercial" and "comerciales" meet. */
export function stems(s: string): Set<string> {
  return new Set(
    normalize(s)
      .split(" ")
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  );
}

/** Share of the shorter text's stems found in the other one, 0..1. */
export function overlap(a: string, b: string): number {
  const sa = stems(a);
  const sb = stems(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let common = 0;
  for (const w of sa) if (sb.has(w)) common++;
  return common / Math.min(sa.size, sb.size);
}

/** Dice similarity of the two stem sets, 0..1: penalises a long title sharing one word. */
export function dice(a: string, b: string): number {
  const sa = stems(a);
  const sb = stems(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let common = 0;
  for (const w of sa) if (sb.has(w)) common++;
  return (2 * common) / (sa.size + sb.size);
}

/** Same job, by title: "Gestora de banca personal" ~ "Gestor comercial de banca personal". */
export const sameRole = (a: string, b: string) => dice(a, b) >= 0.5;

export function monthsBetween(from: YearMonth, to: YearMonth): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

export const NOW: YearMonth = process.env.CAMINOS_NOW ?? new Date().toISOString().slice(0, 7);

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const years = (months: number) => Math.round((months / 12) * 10) / 10;

/**
 * A Google profile picture URL we may store and show: https, one of Google's picture hosts (lh3 to lh6.googleusercontent.com), no credentials,
 * no spaces or markup characters, at most 500 characters. Anything else gives null (the card shows an initial instead).
 */
export function googlePicture(u: unknown): string | null {
  if (typeof u !== "string" || u.length === 0 || u.length > 500 || !/^https:\/\/[^\s"'<>\\]+$/.test(u)) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && /^lh[3-6]\.googleusercontent\.com$/.test(url.hostname) ? u : null;
  } catch {
    return null;
  }
}
