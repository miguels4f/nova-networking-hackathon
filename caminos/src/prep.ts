// The seeker's brief before the call with a mentor: what to tell about yourself and 3 questions.
// prepPayload is what Claude sees (claude.ts writePrep): only the fields the brief needs, no names or
// company names. templatePrep is the brief without an API key, or when the call fails.
import type { Intake } from "./interview";
import type { Mentor } from "./types";

export type PrepText = { about: string; questions: string[] };

export function prepPayload(intake: Partial<Intake>, mentor: Mentor | undefined) {
  return {
    seeker: {
      currentRole: intake.currentRole ?? "",
      education: intake.education ?? "",
      destinationHint: intake.destinationHint ?? "",
      motivation: intake.motivation ?? "",
      worries: intake.worries ?? "",
      constraints: intake.constraints ?? "",
      question: intake.question ?? "",
    },
    mentor: mentor
      ? {
          education: mentor.education,
          canHelpWith: mentor.canHelpWith ?? "",
          stages: mentor.stages.map((s) => ({ title: s.title, area: s.area, companyKind: s.companyKind, from: s.from, to: s.to ?? "hoy" })),
        }
      : null,
  };
}

const sentence = (s: string) => {
  const t = s.trim().replace(/[.\s]+$/, "");
  return t ? `${t[0].toUpperCase()}${t.slice(1)}.` : "";
};

export function templatePrep(intake: Partial<Intake>, mentor: Mentor | undefined): PrepText {
  const now = mentor?.stages.at(-1)?.title;
  const before = mentor && mentor.stages.length > 1 ? mentor.stages.at(-2)!.title : undefined;
  const goal = intake.destinationHint?.trim() || now;
  const about = [
    intake.currentRole?.trim() ? sentence(`Hoy: ${intake.currentRole}`) : "",
    goal ? sentence(`Quieres llegar a ${goal}`) : "",
    intake.motivation?.trim() ? sentence(`Por qué: ${intake.motivation}`) : "",
    intake.worries?.trim() ? sentence(`Lo que te frena: ${intake.worries}`) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const questions = [
    intake.question?.trim() || (before && now ? `¿Cómo pasaste de ${before} a ${now}?` : "¿Cómo diste el paso a tu puesto actual?"),
    now ? `¿Qué haces en una semana normal como ${now}?` : "¿Qué haces en una semana normal?",
    "Si estuvieras donde estoy yo, ¿qué harías en los próximos 3 meses?",
  ];
  return { about: about || "Cuenta en dos frases de dónde vienes y adónde quieres llegar.", questions };
}
