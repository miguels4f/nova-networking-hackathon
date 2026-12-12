import type { Match, Mentor, Reason } from "./types";
import { reasonIsGrounded } from "./match";
import { years } from "./text";

// The intro email the agent writes to a mentor on the seeker's behalf (docs/IDEA.md, step 4):
// it presents itself as an agent and says why it writes and what the two have in common. The seeker
// writes nothing. The page shows the draft and /api/request sends it once the seeker presses "Send".
// Everything here is English; kit data (job titles, sectors) stays as it is, in Spanish.

/** Who is asking, as the mentor sees them in the mail and the seeker sees them in the chat preview. */
export type IntroCard = {
  firstName: string | null; // the seeker's Google first name; null without one (demo accounts)
  picture: string | null; // Google profile picture URL (https, lh3-lh6.googleusercontent.com) or null
  line: string; // "<role> · <city>", whatever is known
  studies: string | null;
  destination: string;
};

export type IntroDraft = {
  to: string; // the mentor's first name a seeker may see, "" when there is none
  subject: string;
  intro: string; // who writes and who wants to talk
  why: string; // why you: the mentor's path against the seeker's
  ask: string; // the 30 minutes and the no-pressure way out
  seeker: IntroCard;
  by: "claude" | "template";
};

export type IntroSeeker = { role: string; city?: string; destination: string };
/** What the draft shows of the seeker. Only IntroSeeker's fields can reach introPayload: a name or picture never goes to Claude.
 *  roleFallback: the role is the generic stand-in (no current role in the profile), so the subject must not quote it. */
export type IntroPerson = IntroSeeker & { firstName?: string | null; picture?: string | null; studies?: string | null; roleFallback?: boolean };

export const SUBJECT_MAX = 200;
/** How long the call is, everywhere (intro, accept page, schedule emails). */
export const CALL_MINUTES = 30;
export const INTRO_LINE = "I'm the Routes agent, an AI assistant that connects people who want to change jobs with people who already made that move.";
export const ASK =
  `Could you spare ${CALL_MINUTES} minutes to help someone start the path you walked? If you accept, I'll put you in touch and you pick the times that suit you. ` +
  `If not, that's completely fine: this person will never receive a rejection.`;

/** What goes to Claude for the "why you" paragraph: no names, only what the intro needs. */
// Of the interview, only the motivation goes: worries and limits (family, money, health) stay out of the email.
export function introPayload(seeker: IntroSeeker & { motivation?: string }, mentor: Mentor, match: Match, reasons: Reason[]) {
  const st = match.story;
  return {
    seeker: { startsAs: seeker.role, city: seeker.city ?? null, destination: seeker.destination, motivation: seeker.motivation || null },
    mentor: {
      startedAs: st.origin.title,
      steps: st.bridges.map((b) => b.title),
      today: `${st.current.title} (${st.current.companyKind})`,
      yearsSinceArrival: years(st.monthsSinceArrival),
      canHelpWith: mentor.canHelpWith ?? "",
      story: mentor.story ?? "",
    },
    // Only the profile facts the reasons cite (grounded server-side), never the free text the page sent.
    sharedFacts: reasons.map((r) => ({ field: r.field, value: r.value })),
  };
}

/** Reasons the page sent back, kept only if they cite a real field of this mentor (max 3). */
export function groundedReasons(mentor: Mentor, sent: unknown, fallback: Reason[]): Reason[] {
  const ok = Array.isArray(sent)
    ? sent.filter((r): r is Reason => !!r && typeof r.text === "string" && typeof r.field === "string" && typeof r.value === "string" && reasonIsGrounded(mentor, r))
    : [];
  return (ok.length ? ok : fallback).slice(0, 3);
}

/** Lowercases the first letter only when the second one is a lowercase letter: "Tecnología" -> "tecnología", "UX designer" stays. */
export function lower(s: string): string {
  const [a, b] = Array.from(s);
  if (!a || !b || b === b.toUpperCase() || b !== b.toLowerCase()) return s;
  return a.toLowerCase() + s.slice(a.length);
}

/**
 * The "why you" paragraph without Claude: built from the mentor's path only. `firstName` is the seeker's (the template is
 * local: it never goes to Claude); without one the seeker is "this person". With roleFallback the subject does not quote the role.
 */
export function templateWhy(
  match: Match, destination: string, seekerRole: string, opts: { firstName?: string | null; roleFallback?: boolean } = {},
): { subject: string; why: string } {
  const st = match.story;
  const who = opts.firstName || "this person";
  const via = st.bridges.length ? `, going through «${st.bridges.map((b) => b.title).join("», «")}»` : "";
  const y = Math.floor(years(st.monthsSinceArrival));
  const start =
    st.originMatch === "role" ? `, where ${who} is today`
      : st.originMatch === "education" ? `, after the same studies as ${who}`
        : `, close to where ${who} is today`;
  return {
    subject: opts.roleFallback
      ? `Your move to ${lower(destination)}: a ${CALL_MINUTES}-minute chat?`
      : `From ${lower(seekerRole)} to ${lower(destination)}: a ${CALL_MINUTES}-minute chat?`,
    why:
      `I'm writing to you because you started as «${st.origin.title}»${start}, and moved into ${destination}${via}. ` +
      `Today you are «${st.current.title}»${y >= 1 ? ` and have been there for more than ${y === 1 ? "a year" : `${y} years`}` : ""}. ` +
      `It's exactly the path ${who} is considering.`,
  };
}

/**
 * The structured draft. The subject names the seeker when there is a first name and a real role; otherwise it is the
 * subject that came with the why (the template's when the role is only the fallback: buildDraft passes that one).
 */
export function composeIntro(to: string, seeker: IntroPerson, why: { subject: string; why: string }, by: IntroDraft["by"]): IntroDraft {
  const name = seeker.firstName || null;
  return {
    to,
    subject: (name && !seeker.roleFallback ? `${name}, from ${lower(seeker.role)} to ${lower(seeker.destination)}: a ${CALL_MINUTES}-minute chat?` : why.subject).slice(0, SUBJECT_MAX),
    intro: `${INTRO_LINE} ${name ? `${name} would like` : "Someone would like"} to talk to you.`,
    why: why.why.trim(),
    ask: ASK,
    seeker: {
      firstName: name,
      picture: seeker.picture || null,
      line: [seeker.role, seeker.city].filter(Boolean).join(" · "),
      studies: seeker.studies || null,
      destination: seeker.destination,
    },
    by,
  };
}

/** The draft as one plain text (greeting, intro, why, ask): what the seeker's file keeps as the email of a request. */
export const introText = (d: Pick<IntroDraft, "to" | "intro" | "why" | "ask">) =>
  [d.to ? `Hello ${d.to},` : "Hello,", d.intro, d.why, d.ask].filter(Boolean).join("\n\n");
