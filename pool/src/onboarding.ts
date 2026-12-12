import { get, logEvent, parseJsonArray, type Db } from "./db";
import { chooseStages, completeness, getProfile } from "./completeness";
import { importRows, linkToPerson } from "./import";
import { educationList } from "./mentors";
import { personOptedOut } from "./suppression";
import { AUDIENCES, CALLS_PER_MONTH, HELP_TYPES, type ImportStage } from "./types";

// Level B: the mentor's matching fields are complete; the three onboarding answers are missing or
// unconfirmed. One page, no AI: what we know, plus three controls prefilled where a source has them.

export type BAnswers = { helpTypes: string[]; topic: string; callsPerMonth: number; audience: string[] };

export type BPage = {
  known: { education: string[]; stages: ImportStage[]; city: string | null };
  prefill: { helpTypes: string[]; topic: string; callsPerMonth: number | null; audience: string[] };
  choices: { HELP_TYPES: readonly string[]; CALLS_PER_MONTH: readonly number[]; AUDIENCES: readonly string[] };
};

export async function bPage(db: Db, personId: string): Promise<BPage> {
  const profile = await getProfile(db, personId);
  const stages = (await chooseStages(db, personId))?.stages ?? [];
  return {
    known: {
      education: await educationList(db, personId),
      stages: stages.map((s) => ({
        title: s.title,
        area: s.area ?? undefined,
        sector: s.sector ?? undefined,
        companyKind: s.company_kind ?? undefined,
        city: s.city ?? undefined,
        from: s.from_ym ?? undefined,
        to: s.is_current ? null : (s.to_ym ?? undefined),
      })),
      city: (await get<{ city: string | null }>(db, "SELECT city FROM pool_person WHERE id = ?", personId))?.city ?? null,
    },
    prefill: {
      helpTypes: parseJsonArray(profile?.help_types),
      topic: profile?.topic ?? "",
      callsPerMonth: profile?.calls_per_month ?? null,
      audience: parseJsonArray(profile?.audience),
    },
    choices: { HELP_TYPES, CALLS_PER_MONTH, AUDIENCES },
  };
}

const inList = (xs: string[], allowed: readonly string[]) => xs.every((x) => allowed.includes(x));

/** Throws a clear error when an answer is outside the allowed choices. */
export function validateAnswers(a: BAnswers): void {
  if (!Array.isArray(a.helpTypes) || !inList(a.helpTypes, HELP_TYPES)) throw new Error("helpTypes must be a subset of HELP_TYPES");
  if (typeof a.topic !== "string" || a.topic.length > 300) throw new Error("topic must be a line of text (300 characters at most)");
  if (!a.helpTypes.length && !a.topic.trim()) throw new Error("Give at least one help type or a topic");
  if (!(CALLS_PER_MONTH as readonly number[]).includes(a.callsPerMonth)) throw new Error("callsPerMonth must be one of CALLS_PER_MONTH");
  if (!Array.isArray(a.audience) || !a.audience.length || !inList(a.audience, AUDIENCES)) throw new Error("audience must be a non-empty subset of AUDIENCES");
}

/** The mentor confirms the three answers: they are stored as the mentor's own, with consent. */
export async function confirmB(db: Db, personId: string, answers: BAnswers): Promise<void> {
  validateAnswers(answers);
  if (await personOptedOut(db, personId)) throw new Error("This person has opted out");
  await importRows(db, [
    {
      source: "mentor",
      sourceKey: personId,
      legalBasis: "consent",
      linkTo: await linkToPerson(db, personId),
      mentor: { ...answers, topic: answers.topic.trim(), confirmed: true },
    },
  ]);
  await logEvent(db, "confirmed", { personId, data: { level: (await completeness(db, personId)).level } });
}
