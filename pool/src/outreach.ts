import { all, get, type Db } from "./db";
import { completeness } from "./completeness";
import { isSuppressed, personOptedOut } from "./suppression";

// What the emails (the teammate who sends them) need to know about a mentor: where to write, how to greet, and the
// line that says where we got the address (docs/IDEA.md, Reglas: the first message says who we are and where the contact came from).

const KIT_LABEL = "la encuesta de ejemplo de Nova (datos sintéticos)";

/** Where the data about this person came from, in words, for the footer of the pages. */
export async function dataSources(db: Db, personId: string): Promise<string[]> {
  const out = new Set<string>();
  for (const { source } of await all<{ source: string }>(db, "SELECT source FROM pool_source_record WHERE person_id = ?", personId)) {
    if (source === "kit") out.add(KIT_LABEL);
    else if (source === "nova") out.add("perfiles profesionales de Nova");
    else if (source === "mentor") out.add("tus propias respuestas");
    else if (source.startsWith("community:")) {
      const c = await get<{ name: string }>(db, "SELECT name FROM pool_community WHERE id = ?", source.slice("community:".length));
      out.add(c ? `la comunidad ${c.name}` : "una comunidad de antiguos alumnos");
    }
  }
  return [...out];
}

export const personFirstName = async (db: Db, personId: string): Promise<string | null> =>
  ((await get<{ name: string | null }>(db, "SELECT name FROM pool_person WHERE id = ?", personId))?.name ?? "").trim().split(/\s+/)[0] || null;

export type MentorContact = {
  /** The first of the person's emails that is not suppressed (oldest first), or null. */
  email: string | null;
  firstName: string | null;
  /** Source ids of the person's records: kit, nova, mentor, community:<slug>. */
  sources: string[];
  /** Nova is one of the sources: the first email carries the Art. 14 notice (legitimate interest). */
  novaSource: boolean;
  optedOut: boolean;
  /** Not at level 'ready': the first mail also takes the mentor to the short onboarding. */
  firstTime: boolean;
  /** A Spanish sentence for the first email: how we got this address. */
  contactOrigin: string;
};

const FALLBACK_ORIGIN = "Tenemos tu email de una comunidad de antiguos alumnos.";

/** The sentence for the source of the chosen email, using the legal basis of that source's record for this person. */
async function originOf(db: Db, personId: string, source: string): Promise<string> {
  if (source === "mentor") return "Tenemos tu email porque nos lo diste tú en Routes.";
  if (source === "kit") return "Tenemos este email de la encuesta de ejemplo de Nova (datos sintéticos).";
  if (source === "nova") return "Tenemos tu contacto por tu perfil profesional en Nova.";
  if (source.startsWith("community:")) {
    const community = await get<{ name: string }>(db, "SELECT name FROM pool_community WHERE id = ?", source.slice("community:".length));
    const record = await get<{ legal_basis: string }>(db, "SELECT legal_basis FROM pool_source_record WHERE person_id = ? AND source = ? LIMIT 1", personId, source);
    if (community && record?.legal_basis === "consent") return `Tenemos tu email porque nos lo diste para participar en Routes (${community.name}).`;
    if (community) return `Tenemos tu email porque formas parte de ${community.name}, que lo compartió con Routes.`;
  }
  return FALLBACK_ORIGIN;
}

export async function mentorContact(db: Db, personId: string): Promise<MentorContact> {
  let email: { value: string; source: string } | null = null;
  for (const c of await all<{ value: string; source: string }>(db, "SELECT value, source FROM pool_contact WHERE person_id = ? AND kind = 'email' ORDER BY seq", personId)) {
    if (!(await isSuppressed(db, c.value))) {
      email = c;
      break;
    }
  }
  const sources = (await all<{ source: string }>(db, "SELECT DISTINCT source FROM pool_source_record WHERE person_id = ? ORDER BY source", personId)).map((r) => r.source);
  return {
    email: email?.value ?? null,
    firstName: await personFirstName(db, personId),
    sources,
    novaSource: sources.includes("nova"),
    optedOut: await personOptedOut(db, personId),
    firstTime: (await completeness(db, personId)).level !== "ready",
    contactOrigin: email ? await originOf(db, personId, email.source) : FALLBACK_ORIGIN,
  };
}
