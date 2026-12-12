import type { Match, Mentor, Reason } from "./types";
import { reasonIsGrounded } from "./match";
import { years } from "./text";

// The intro email the agent writes to a mentor on the seeker's behalf (docs/IDEA.md, step 4):
// it presents itself as an agent, says why it writes and what the two have in common, and carries
// the seeker's question exactly as they wrote it. In this MVP nothing is sent: the page shows a draft.

export type IntroDraft = {
  to: string; // mentor's first name (invented, from the synthetic kit)
  subject: string;
  top: string; // greeting, who we are, why you
  question: string; // the seeker's own words, never rewritten; "" if they have none yet
  bottom: string; // the ask and the no-pressure way out
  by: "claude" | "template";
};

export type IntroSeeker = { role: string; city?: string; destination: string };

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

/** The whole email as one text, the seeker's question in the middle exactly as written. */
export const introText = (d: IntroDraft) => [d.top, d.question, d.bottom].filter(Boolean).join("\n\n");

export function composeIntro(to: string, seeker: IntroSeeker, why: { subject: string; why: string }, question: string, by: IntroDraft["by"]): IntroDraft {
  const who = `una persona que hoy es ${lower(seeker.role)}${seeker.city ? `, en ${seeker.city}` : ""}`;
  return {
    to,
    subject: why.subject,
    top:
      `Hola, ${to}:\n\n` +
      `Soy el agente de Routes, un asistente con IA que pone en contacto a quien quiere cambiar de trabajo con quien ya hizo ese camino. ` +
      `Te escribo en nombre de ${who}, que quiere llegar a ${lower(seeker.destination)}.\n\n` +
      why.why.trim(),
    question: question.trim(),
    bottom:
      `¿Te apetece una charla de 20 minutos? Si aceptas, os pongo en contacto y buscamos un hueco que te venga bien. ` +
      `Si ahora no puedes, no pasa nada: esta persona no recibe ningún rechazo y no te volveré a escribir por esta solicitud.\n\n` +
      `Un saludo,\nEl agente de Routes`,
    by,
  };
}
