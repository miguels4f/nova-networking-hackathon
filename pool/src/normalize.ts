import { askJson, hasKey } from "./claude";
import { all, logEvent, run, tx, type Db } from "./db";
import { looksLikeContact, scrubCompany } from "./guard";
import { AREAS, SECTORS, SENIORITY, asSeniority } from "./types";

// Normalisation: one cheap model call per 50 distinct strings, never per person. Fills what the
// source did not say: stage area (only when missing or not one of the kit's 15; a valid kit area
// is never overridden), sector, role family, seniority (only where it is NULL: a source value is
// never overridden), and canonical degree, field and university. Without
// Claude nothing is written and the export falls back to the raw values.

const BATCH = 50;

/** The model's way to say the title gives no clue; it is stored as NULL, never as a level. */
const UNKNOWN_SENIORITY = "Desconocido";

const isArea = (a: string | null) => !!a && (AREAS as readonly string[]).includes(a);

const STAGE_SYSTEM = `Clasificas puestos de trabajo de una base de mentores. Recibes una lista de puestos, cada uno con su título, una descripción del tipo de empresa y, a veces, el área ya conocida. Para cada uno devuelves:
- area: una de las áreas permitidas (si ya viene un área, devuélvela tal cual);
- sector: la etiqueta de sector más fina de las permitidas (por ejemplo Aeroespacial, Defensa, Motorsport, Consultoría estratégica, Consultoría tecnológica); "Otro" si ninguna encaja;
- roleFamily: la familia de rol en 2 a 4 palabras en español, sin nombres propios ("ingeniería de aerodinámica", "consultoría de estrategia", "ingeniería de software");
- seniority: el nivel del puesto, uno de ${SENIORITY.join(", ")}, deducido del título ("Becario" y "Analista junior" son Junior; "Jefe de proyecto" es Mánager; "Director de operaciones" es Director/a). Si el título no da pistas, Desconocido (no es un nivel: significa que no lo sabes).
Usa solo lo que dicen el título y la descripción. No inventes. Devuelve cada id una vez.`;

const stageSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          area: { type: "string", enum: [...AREAS] },
          sector: { type: "string", enum: [...SECTORS] },
          roleFamily: { type: "string" },
          seniority: { type: "string", enum: [...SENIORITY, UNKNOWN_SENIORITY] },
        },
        required: ["id", "area", "sector", "roleFamily", "seniority"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

const EDU_SYSTEM = `Normalizas titulaciones universitarias. Recibes textos tal como los escribió una persona (con siglas, alias o erratas). Para cada uno devuelves:
- degree: el nombre oficial y completo en español. Alias como "iMAT" significan "Grado en Ingeniería Matemática e Inteligencia Artificial"; "ITI" o "Tecnologías Industriales" son "Grado en Ingeniería en Tecnologías Industriales".
- field: el campo amplio ("Ingeniería industrial", "Matemáticas e IA", "Arquitectura", "Derecho"...).
- university: la universidad solo si el propio texto la nombra; si no, "".
No inventes nada que el texto no permita deducir. Devuelve cada id una vez.`;

const eduSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "integer" }, degree: { type: "string" }, field: { type: "string" }, university: { type: "string" } },
        required: ["id", "degree", "field", "university"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

type StageAnswer = { id: number; area: string; sector: string; roleFamily: string; seniority?: string };
type EduAnswer = { id: number; degree: string; field: string; university: string };

const chunks = <T>(xs: T[]): T[][] => Array.from({ length: Math.ceil(xs.length / BATCH) }, (_, i) => xs.slice(i * BATCH, (i + 1) * BATCH));

type StageKey = { title: string; company: string | null; company_kind: string | null; area: string | null };
type StageTodo = StageKey & { person_id: string; source: string; ord: number; sector: string | null; role_family: string | null; seniority: string | null };

/** The title as Claude may see it: without the employer the source wrote into it. */
const titleOf = (s: StageKey) => scrubCompany(s.title, s.company);

async function normalizeStages(db: Db, personId?: string): Promise<{ filled: number; failed: number; skipped: number }> {
  const cols = "SELECT person_id, source, ord, title, company, company_kind, area, sector, role_family, seniority FROM pool_stage";
  const todo = personId ? await all<StageTodo>(db, `${cols} WHERE person_id = ?`, personId) : await all<StageTodo>(db, cols);
  const allNeeds = todo.filter((s) => !isArea(s.area) || !s.sector || !s.role_family || !s.seniority);
  // One title with an email or a phone number in it would fail its whole batch, every ingest.
  const needs = allNeeds.filter((s) => !looksLikeContact(titleOf(s)) && !looksLikeContact(s.company_kind ?? ""));
  const skipped = allNeeds.length - needs.length;
  const keyOf = (s: StageKey) => JSON.stringify([titleOf(s), s.company_kind ?? "", isArea(s.area) ? s.area : ""]);
  const distinct = [...new Map(needs.map((s) => [keyOf(s), s])).values()];
  let filled = 0;
  let failed = 0;
  for (const batch of chunks(distinct)) {
    const items = batch.map((s, id) => ({ id, title: titleOf(s), companyKind: s.company_kind ?? "", ...(isArea(s.area) ? { area: s.area } : {}) }));
    let answers: StageAnswer[];
    try {
      answers = (await askJson<{ items: StageAnswer[] }>("bulk", STAGE_SYSTEM, { items }, stageSchema, db)).items;
    } catch {
      failed += batch.length;
      continue;
    }
    const byKey = new Map(answers.map((a) => [keyOf(batch[a.id] ?? { title: "", company: null, company_kind: null, area: null }), a]));
    await tx(db, async (db) => {
      for (const s of needs) {
        const a = byKey.get(keyOf(s));
        if (!a) continue;
        await run(
          db,
          "UPDATE pool_stage SET area = ?, sector = ?, role_family = ?, seniority = ? WHERE person_id = ? AND source = ? AND ord = ?",
          isArea(s.area) ? s.area : a.area,
          s.sector ?? a.sector,
          s.role_family ?? a.roleFamily,
          // Unknown is stored as Desconocido (never exported) so the stage is not sent again on every ingest.
          s.seniority ?? asSeniority(a.seniority) ?? UNKNOWN_SENIORITY,
          s.person_id,
          s.source,
          s.ord,
        );
        filled++;
      }
    });
  }
  return { filled, failed, skipped };
}

async function normalizeDegrees(db: Db, personId?: string): Promise<{ filled: number; failed: number; skipped: number }> {
  const q = "SELECT DISTINCT degree_raw FROM pool_education WHERE degree IS NULL";
  const raw = personId ? await all<{ degree_raw: string }>(db, `${q} AND person_id = ?`, personId) : await all<{ degree_raw: string }>(db, q);
  const todo = raw.filter((e) => !looksLikeContact(e.degree_raw));
  const skipped = raw.length - todo.length;
  let filled = 0;
  let failed = 0;
  for (const batch of chunks(todo)) {
    const items = batch.map((e, id) => ({ id, text: e.degree_raw }));
    let answers: EduAnswer[];
    try {
      answers = (await askJson<{ items: EduAnswer[] }>("bulk", EDU_SYSTEM, { items }, eduSchema, db)).items;
    } catch {
      failed += batch.length;
      continue;
    }
    await tx(db, async (db) => {
      for (const a of answers) {
        const raw = batch[a.id]?.degree_raw;
        if (!raw || !a.degree.trim()) continue;
        await run(
          db,
          "UPDATE pool_education SET degree = ?, field = ?, university = COALESCE(university, ?) WHERE degree_raw = ? AND degree IS NULL",
          a.degree.trim(),
          a.field.trim() || null,
          a.university.trim() || null,
          raw,
        );
        filled++;
      }
    });
  }
  return { filled, failed, skipped };
}

export type NormalizeResult = { stages: number; degrees: number; failed: number; skipped: number };

/** Fill the derived tags. `personId` limits it to one person (after a mentor confirms their card). */
export async function normalizeStore(db: Db, opts: { useClaude: boolean; personId?: string }): Promise<NormalizeResult> {
  if (!opts.useClaude) return { stages: 0, degrees: 0, failed: 0, skipped: 0 };
  const s = await normalizeStages(db, opts.personId);
  const d = await normalizeDegrees(db, opts.personId);
  const result = { stages: s.filled, degrees: d.filled, failed: s.failed + d.failed, skipped: s.skipped + d.skipped };
  await logEvent(db, "normalised", { data: result });
  return result;
}

/** The seeker's degree in the same canonical form ("iMAT" meets "Ingeniería Matemática e IA"). Pass `db` to cache the answer. */
export async function normalizeEducation(text: string, db?: Db): Promise<string> {
  if (!hasKey()) return text;
  try {
    const out = await askJson<{ items: EduAnswer[] }>("bulk", EDU_SYSTEM, { items: [{ id: 0, text }] }, eduSchema, db);
    return out.items[0]?.degree?.trim() || text;
  } catch {
    return text;
  }
}
