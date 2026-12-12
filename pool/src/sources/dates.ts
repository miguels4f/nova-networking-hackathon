// Dates from sources become 'YYYY-MM'. A bare year is approximated by the edge of the year (start:
// January, end: December); nothing else is guessed.

const ym = (y: number, m: number): string | undefined =>
  y >= 1900 && y <= 2100 && m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, "0")}` : undefined;

export function toYm(v: unknown, edge: "start" | "end" = "start"): string | undefined {
  if (v == null || v === "") return undefined;
  const month = edge === "start" ? 1 : 12;
  if (typeof v === "number") return ym(v, month);
  if (typeof v === "object") {
    const o = v as { year?: unknown; month?: unknown };
    const y = Number(o.year);
    if (!Number.isFinite(y)) return undefined;
    return ym(y, o.month == null ? month : Number(o.month));
  }
  const s = String(v).trim();
  let m = /^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?(?:T.*)?$/.exec(s);
  if (m) return ym(Number(m[1]), Number(m[2]));
  m = /^(?:\d{1,2}[-/])?(\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) return ym(Number(m[2]), Number(m[1]));
  m = /^(\d{4})$/.exec(s);
  if (m) return ym(Number(m[1]), month);
  return undefined;
}
