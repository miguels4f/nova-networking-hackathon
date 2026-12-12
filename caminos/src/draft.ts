// The intro email draft behind /api/draft (docs/IDEA.md, step 4). The draft carries only what came from the interview
// (the seeker's stored file, never what the page sends) and from the server (its own match reasons), cleaned of any email
// or phone number. server.ts stays thin: it signs what this returns. Dependencies are injected so the tests need no server.
import { assertNoContact, redactContact } from "../../pool/src/guard";
import { BadRequest } from "./errors";
import { scoreMentor } from "./match";
import { composeIntro, introPayload, templateWhy, type IntroDraft } from "./intro";
import { toSeeker, type SeekerFile } from "./interview";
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

export type Draft = IntroDraft & { cited: { text: string; field: string; value: string }[] };

/** One line, no emails or phone numbers, at most `max` characters. */
const oneLine = (s: unknown, max: number): string => redactContact(String(s ?? "").replace(/\s+/g, " ").trim()).slice(0, max);

export async function buildDraft(a: { seekerId: string; destination: string; bridge?: string | null; mentorId: string }, d: DraftDeps): Promise<Draft> {
  const profile = (await d.getSeeker(a.seekerId)).profile;
  if (!profile.currentRole?.trim() && !profile.sector?.trim() && !profile.education?.trim()) throw new BadRequest("finish the interview first");
  const seeker = toSeeker(profile);
  const mentor = (await d.mentors()).find((m) => m.id === a.mentorId);
  if (!mentor) throw new BadRequest("this mentor is no longer available");
  const match = scoreMentor(seeker, mentor, { destination: a.destination, bridge: a.bridge ?? undefined });
  if (!match) throw new BadRequest("this mentor does not match this destination");

  const who = {
    role: oneLine(profile.currentRole || seeker.origin.title || seeker.origin.area, 80) || "alguien que quiere cambiar",
    city: oneLine(profile.city, 80) || undefined,
    destination: a.destination,
  };
  const cited = match.reasons.slice(0, 3).map(({ text, field, value }) => ({ text, field, value }));
  const template = templateWhy(match, a.destination, who.role);
  const shown = await d.shownName(a.mentorId);

  let why = template;
  let by: IntroDraft["by"] = "template";
  if (d.claude) {
    try {
      const payload = introPayload({ ...who, motivation: redactContact(String(profile.motivation ?? "")).slice(0, 300) }, mentor, match, match.reasons.slice(0, 3));
      assertNoContact(payload); // an email or phone in the mentor's story: no Claude, the template instead
      why = await d.claude(payload);
      by = "claude";
    } catch (err) {
      d.log(`[caminos] intro draft via Claude failed, using the template: ${(err as Error).message}`);
    }
  }
  // Nothing with an email or phone leaves in a draft, whoever wrote it: Claude's text gets one more try as the template.
  let draft = composeIntro(shown, who, why, by);
  try {
    assertNoContact({ subject: draft.subject, top: draft.top, bottom: draft.bottom });
  } catch {
    draft = composeIntro(shown, who, template, "template");
    try {
      assertNoContact({ subject: draft.subject, top: draft.top, bottom: draft.bottom });
    } catch {
      throw new BadRequest("this draft cannot be sent");
    }
  }
  return { ...draft, cited };
}
