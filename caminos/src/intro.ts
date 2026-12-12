import type { Match, Mentor, Reason } from "./types";
import { reasonIsGrounded } from "./match";
import { years } from "./text";

// The intro email the agent writes to a mentor on the seeker's behalf (docs/IDEA.md, step 4):
// it presents itself as an agent and says why it writes and what the two have in common. The seeker
// writes nothing. The page shows the draft and /api/request sends it once the seeker presses "Enviar".

/** Who is asking, as the mentor sees them in the mail and the seeker sees them in the chat preview. */
export type IntroCard = {
  firstName: string | null; // the seeker's Google first name; null without one (demo accounts)
  picture: string | null; // Google profile picture URL (https, *.googleusercontent.com) or null
  line: string; // "<role> · <city>", whatever is known
  studies: string | null;
  destination: string;
};

export type IntroDraft = {
  to: string; // mentor's first name (invented, from the synthetic kit)
  subject: string;
  intro: string; // one sentence: who writes and who wants to talk
  why: string; // why you: the mentor's path against the seeker's
  ask: string; // the 20 minutes and the no-pressure way out
  seeker: IntroCard;
  by: "claude" | "template";
};

export type IntroSeeker = { role: string; city?: string; destination: string };
/** What the draft shows of the seeker. Only IntroSeeker's fields can reach introPayload: a name or picture never goes to Claude. */
export type IntroPerson = IntroSeeker & { firstName?: string | null; picture?: string | null; studies?: string | null };

export const SUBJECT_MAX = 200;
const ASK = "¿Le dedicas 20 minutos? Si aceptas, os pongo en contacto y buscamos un hueco; si no, no pasa nada y no recibirá ningún rechazo.";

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

/** The "why you" paragraph without Claude: built from the mentor's path only. */
export function templateWhy(match: Match, destination: string, seekerRole: string): { subject: string; why: string } {
  const st = match.story;
  const via = st.bridges.length ? `, pasando por «${st.bridges.map((b) => b.title).join("», «")}»` : "";
  const y = Math.floor(years(st.monthsSinceArrival));
  const same = st.originMatch === "role" ? "que es donde está hoy esta persona" : "un trabajo parecido al que tiene hoy esta persona";
  return {
    subject: `De ${lower(seekerRole)} a ${lower(destination)}: ¿una charla de 20 minutos?`,
    why:
      `Te escribo a ti porque empezaste como «${st.origin.title}», ${same}, ` +
      `y llegaste a ${destination}${via}. Hoy eres «${st.current.title}»${y >= 1 ? ` y llevas más de ${y === 1 ? "un año" : `${y} años`} allí` : ""}. ` +
      `Es justo el camino que se está planteando.`,
  };
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function composeIntro(to: string, seeker: IntroPerson, why: { subject: string; why: string }, by: IntroDraft["by"]): IntroDraft {
  const name = seeker.firstName || null;
  return {
    to,
    subject: (name ? `${name}, de ${lower(seeker.role)} a ${lower(seeker.destination)}: ¿20 minutos?` : why.subject).slice(0, SUBJECT_MAX),
    intro: `Soy el agente de Routes, un asistente con IA. ${name ? `${name} quiere` : "Una persona quiere"} hablar contigo.`,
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
