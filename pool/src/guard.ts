// Claude must never receive a name, email, phone or company name. Names and company names cannot be
// recognised in free text, so callers never put them in a payload; emails and phone numbers can be,
// so every request goes through assertNoContact as a last line of defence.

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RUN = /\+?\d[\d\s().-]{6,}\d/g;
const ISO_DATE = /\b\d{4}-\d{2}(?:-\d{2})?\b/g;

/** True when the text has an email or a run of 9 or more digits (dates do not count). */
export function looksLikeContact(text: string): boolean {
  if (EMAIL.test(text)) return true;
  const runs = text.replace(ISO_DATE, " ").match(PHONE_RUN) ?? [];
  return runs.some((r) => r.replace(/\D/g, "").length >= 9);
}

function* strings(v: unknown): Generator<string> {
  if (typeof v === "string") yield v;
  else if (Array.isArray(v)) for (const x of v) yield* strings(x);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (yield k), yield* strings(x);
}

/** Throws if any string in the payload looks like an email or a phone number. Never echoes it. */
export function assertNoContact(payload: unknown): void {
  for (const s of strings(payload)) {
    if (looksLikeContact(s)) throw new Error("Refusing to send to Claude: the payload looks like it holds an email or a phone number");
  }
}

/** Replace emails and phone numbers in free text (a mentor's own message) before it goes to Claude. */
export function redactContact(text: string): string {
  return text
    .replace(new RegExp(EMAIL.source, "g"), "[contacto omitido]")
    .replace(PHONE_RUN, (m) => (looksLikeContact(m) ? "[contacto omitido]" : m));
}

const fold = (ch: string) => ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Lower-case, accent-free text, and for each folded character the index it came from. */
function folded(s: string): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const f = fold(s[i]);
    text += f;
    for (let k = 0; k < f.length; k++) at.push(i);
  }
  return { text, at };
}

const JOINER = String.raw`(?:\s*(?:\bat\b|\ben\b|@|[-,|:])\s*)?`;
const DANGLING = /^[\s\-,|:@]+|(?:[\s\-,|:@]|\b(?:at|en|de|para|for)\b)+$/giu;

/**
 * A job title without the employer ("Ingeniero de sistemas en Indra" -> "Ingeniero de sistemas").
 * Case and accents do not matter; only the whole company name matches. "" when nothing is left.
 */
export function scrubCompany(title: string, company: string | null | undefined): string {
  const name = folded(company?.trim() ?? "").text.replace(/\s+/g, " ").trim();
  if (!name) return title;
  const pattern = name.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const { text, at } = folded(title);
  const m = new RegExp(`${JOINER}(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "u").exec(text);
  if (!m) return title;
  const rest = `${title.slice(0, at[m.index])} ${title.slice(at[m.index + m[0].length - 1] + 1)}`;
  return rest.replace(/\s+/g, " ").trim().replace(DANGLING, "").trim();
}
