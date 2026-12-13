// The intro email draft behind /api/draft (docs/IDEA.md, step 4). The draft carries only what came from the interview
// (the seeker's stored file, never what the page sends) and from the server (its own match reasons), cleaned of any email
// or phone number. server.ts stays thin: it signs what this returns. Dependencies are injected so the tests need no server.
import { assertNoContact, redactContact } from "../../pool/src/guard";
import { BadRequest, codeOf } from "./errors";
import { scoreMentor } from "./match";
import { composeIntro, introPayload, templateWhy, type IntroCard, type IntroDraft } from "./intro";
import { toSeeker, type SeekerFile } from "./interview";
import { googlePicture } from "./text";
import type { Mentor } from "./types";

export type DraftDeps = {
  getSeeker: (id: string) => Promise<SeekerFile>;
  mentors: () => Promise<Mentor[]>;
  /** The first name a seeker may see for this mentor, "" when there is none to show. */
  shownName: (mentorId: string) => Promise<string>;
  /** Claude's "why you" paragraph (it throws on any API problem); null without a key. */
  claude: ((payload: unknown) => Promise<{ subject: string; why: string }>) | null;
  log: (line: string) => void;
};

export type Cited = { text: string; field: string; value: string };
export type Draft = IntroDraft & { cited: Cited[] };

const NAME_MAX = 40;
/** The role a draft shows when the profile has none. The subject then never quotes it (roleFallback). */
export const ROLE_FALLBACK = "someone who wants to change jobs";

/** One line, no emails or phone numbers, at most `max` characters. */
/** Like oneLine, but a cut falls on a word and never ends on a dangling "and a": "Aeronautical engineer at Indra, two years…". */
const oneLineWords = (s: unknown, max: number): string => {
  const t = redactContact(String(s ?? "").replace(/\s+/g, " ").trim());
  if (t.length <= max) return t;
  const room = max - 1; // the ellipsis counts
  const cut = t.slice(0, room + 1);
  if (cut.lastIndexOf(" ") < 20) return t.slice(0, max); // one very long word: the plain cut, as before
  const words = cut.slice(0, cut.lastIndexOf(" ")).split(" ");
  while (words.length > 3 && /^(a|an|and|or|the|at|of|in|to|for|with|as|then|before|after|;|,)$/i.test(words[words.length - 1].replace(/[,;]+$/, ""))) words.pop();
  return words.join(" ").replace(/[,;:\s]+$/, "") + "…";
};
const oneLine = (s: unknown, max: number): string => redactContact(String(s ?? "").replace(/\s+/g, " ").trim()).slice(0, max);

export async function buildDraft(a: { seekerId: string; destination: string; bridge?: string | null; mentorId: string }, d: DraftDeps): Promise<Draft> {
  const { profile, contact } = await d.getSeeker(a.seekerId);
  if (!profile.currentRole?.trim() && !profile.sector?.trim() && !profile.education?.trim()) throw new BadRequest("finish the interview first");
  const seeker = toSeeker(profile);
  const mentor = (await d.mentors()).find((m) => m.id === a.mentorId);
  if (!mentor) throw new BadRequest("this mentor is no longer available");
  const match = scoreMentor(seeker, mentor, { destination: a.destination, bridge: a.bridge ?? undefined });
  if (!match) throw new BadRequest("this mentor does not match this destination");

  const role = oneLineWords(profile.currentRole || seeker.origin.title || seeker.origin.area, 80);
  const roleFallback = !role;
  const who = {
    role: role || ROLE_FALLBACK,
    city: oneLine(profile.city, 80) || undefined,
    destination: a.destination,
  };
  // The card the mentor sees: the Google first name and picture kept at sign-in (demo accounts have none), the stored studies.
  // Free text is redacted and capped like the rest; none of this goes to Claude (introPayload picks its own fields from `who`).
  const person = {
    ...who,
    roleFallback,
    firstName: oneLine(contact?.firstName, NAME_MAX) || null,
    picture: googlePicture(contact?.picture),
    studies: oneLine(profile.education, 80) || null,
  };
  const cited = match.reasons.slice(0, 3).map(({ text, field, value }) => ({ text, field, value }));
  const template = templateWhy(match, a.destination, who.role, { firstName: person.firstName, roleFallback });
  const shown = await d.shownName(a.mentorId);

  let why = template;
  let by: IntroDraft["by"] = "template";
  if (d.claude) {
    try {
      const payload = introPayload({ ...who, motivation: redactContact(String(profile.motivation ?? "")).slice(0, 300) }, mentor, match, match.reasons.slice(0, 3));
      assertNoContact(payload); // an email or phone in the mentor's story: no Claude, the template instead
      why = await d.claude(payload);
      // The role is only the stand-in: Claude's subject could quote it, so the template's subject goes instead.
      if (roleFallback) why = { ...why, subject: template.subject };
      by = "claude";
    } catch (err) {
      d.log(`[caminos] intro draft via Claude failed, using the template: ${codeOf(err)}`);
    }
  }
  // Nothing with an email or phone leaves in a draft, whoever wrote it: Claude's text gets one more try as the template.
  // The picture is a checked Google URL, not free text: it stays out of this scan (a long id in it could look like a number).
  const scan = (x: Draft | IntroDraft) => assertNoContact({ to: x.to, subject: x.subject, intro: x.intro, why: x.why, ask: x.ask, seeker: { ...x.seeker, picture: null } });
  let draft = composeIntro(shown, person, why, by);
  try {
    scan(draft);
  } catch {
    draft = composeIntro(shown, person, template, "template");
    try {
      scan(draft);
    } catch {
      throw new BadRequest("this draft cannot be sent");
    }
  }
  return { ...draft, cited };
}

/** What /api/draft signs and /api/request checks: every field the mail shows, in a fixed order. `to` and `by` are not part of the mail. */
export function draftSigParts(seekerId: string, mentorId: string, d: { subject: string; intro: string; why: string; ask: string; seeker: IntroCard; cited: Cited[] }): string[] {
  const s = d.seeker;
  return [
    seekerId, mentorId, d.subject, d.intro, d.why, d.ask,
    JSON.stringify([s.firstName, s.picture, s.line, s.studies, s.destination]),
    JSON.stringify(d.cited.map((c) => [c.text, c.field, c.value])),
  ];
}

export type IntroBody = { mentorId: string; subject: string; intro: string; why: string; ask: string; seeker: IntroCard; cited: Cited[]; sig: string };

/** The /api/request body: types and lengths. Throws BadRequest. (The signature is checked apart: it also proves the server wrote it.) */
export function validateIntroRequest(b: any): IntroBody {
  const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
  const orNull = (v: unknown, max: number) => v === null || text(v, max);
  if (!b || typeof b !== "object") throw new BadRequest("body must be an object");
  if (!text(b.mentorId, 191) || !text(b.subject, 200) || !text(b.intro, 500) || !text(b.why, 5000) || !text(b.ask, 1000) || !text(b.sig, 200))
    throw new BadRequest("mentorId, subject, intro, why, ask and sig are required text");
  const s = b.seeker;
  if (!s || typeof s !== "object" || Array.isArray(s) || !orNull(s.firstName, NAME_MAX) || !orNull(s.studies, 200) || !text(s.line, 200) || !text(s.destination, 200))
    throw new BadRequest("seeker must be { firstName, picture, line, studies, destination }");
  if (s.picture !== null && googlePicture(s.picture) === null) throw new BadRequest("seeker.picture must be null or a Google picture URL");
  const cited = b.cited;
  if (!Array.isArray(cited) || cited.length > 3 || !cited.every((c: any) => c && typeof c === "object" && text(c.text, 1000) && text(c.field, 100) && typeof c.value === "string" && c.value.length <= 3000))
    throw new BadRequest("cited must be up to 3 {text, field, value} reasons");
  return b as IntroBody;
}

/** The longest introduction a person can send in their own words. */
export const INTRO_MESSAGE_MAX = 1200;
/**
 * The person's own introduction, as it may go out: plain text, one paragraph or a few, no links or addresses (it is
 * shown to someone who did not ask for it) and none of the words our own buttons and footers use, so a message
 * cannot pass for a reply link or an unsubscribe. Returns the cleaned text, or an Error message to show.
 */
export function cleanIntroMessage(raw: unknown): { ok: true; text: string } | { ok: false; reason: string } {
  if (typeof raw !== "string") return { ok: false, reason: "write your introduction first" };
  const text = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 20) return { ok: false, reason: "your introduction is too short" };
  if (text.length > INTRO_MESSAGE_MAX) return { ok: false, reason: `your introduction is too long (${INTRO_MESSAGE_MAX} characters at most)` };
  if (/(?:https?:|ftp:|mailto:|www\.)|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|ai|es|eu|co|me|ly|app|dev|link|xyz|info)\b|@|\+?\d[\d ().-]{7,}\d/i.test(text))
    return { ok: false, reason: "leave out links, email addresses and phone numbers: you exchange those once they say yes" };
  if (/yes,? i accept|no,? thanks|unsubscribe|don't want to receive more messages/i.test(text)) return { ok: false, reason: "that wording is reserved for the reply buttons: say it another way" };
  return { ok: true, text };
}

/** What the seeker may change before sending: the subject, the main paragraph and the ask. The first line (who writes, that it is an AI agent)
 *  and the seeker card stay as the server wrote them. The signature covers the original; the edit is checked here instead. Throws BadRequest. */
export type IntroEdit = { subject?: string; why?: string; ask?: string };
export function applyEdit<T extends { subject: string; why: string; ask: string }>(d: T, edit: unknown): T {
  if (edit === undefined || edit === null) return d;
  if (typeof edit !== "object" || Array.isArray(edit)) throw new BadRequest("edit must be an object");
  const e = edit as Record<string, unknown>;
  const out = { ...d };
  const limits = { subject: 200, why: 2000, ask: 1000 } as const;
  for (const k of ["subject", "why", "ask"] as const) {
    if (e[k] === undefined) continue;
    if (typeof e[k] !== "string") throw new BadRequest(`${k} must be text`);
    // eslint-disable-next-line no-control-regex
    let v = (e[k] as string).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
    if (k === "subject") v = v.replace(/\s*[\r\n]+\s*/g, " "); // a subject is one line: no header injection
    if (!v) throw new BadRequest(`${k} cannot be empty`);
    if (v.length > limits[k]) throw new BadRequest(`${k} is too long (at most ${limits[k]} characters)`);
    out[k] = v as T[typeof k];
  }
  try { assertNoContact({ subject: out.subject, why: out.why, ask: out.ask }); } // the same rule as the draft: no email or phone leaves in a message
  catch { throw new BadRequest("remove emails and phone numbers from your message"); }
  // The mail comes from the platform: the seeker's own words never carry a link or a domain (phishing), nor the accept/decline wording of the platform's buttons.
  const edited = [out.subject, out.why, out.ask].join("\n");
  if (/(?:https?:|ftp:|mailto:|www\.)|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|ai|es|eu|co|me|ly|app|dev|link|xyz|info|biz|gl|to|cc|site|online|page)\b/i.test(edited))
    throw new BadRequest("remove links from your message: the mentor gets only the Routes buttons");
  if (/yes,? i accept|no,? thanks|unsubscribe|don't want to receive more messages/i.test(edited))
    throw new BadRequest("please use your own words; the answer buttons are added by Routes");
  return out;
}
