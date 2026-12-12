import { describe, expect, it, vi } from "vitest";
import { buildDraft, type DraftDeps } from "../src/draft";
import { BadRequest, loggable } from "../src/errors";
import { emptyIntake, type Intake } from "../src/interview";
import { scoreMentor } from "../src/match";
import { toSeeker } from "../src/interview";
import type { Mentor } from "../src/types";

// Invented fixtures: no kit or Nova data needed to run these.
const st = (title: string, area: string, from: string, to: string | null) => ({ title, area, companyKind: "Empresa", city: "Madrid", from, to });
const mentor: Mentor = {
  id: "A", source: "kit", education: "Grado en ADE", city: "Madrid", canHelpWith: "Pasar de banca a producto",
  story: "Fue gestor en una oficina diez años. Le daba miedo empezar de cero con dos hijos.",
  answersWhen: "Si alguien viene de otra profesión y quiere saber cómo me reciclé, le contesto.",
  stages: [st("Gestor de banca personal", "Finanzas", "2015-01", "2021-06"), st("Analista de riesgos en fintech", "Finanzas", "2021-07", "2023-01"), st("Product owner", "Tecnología", "2023-02", null)],
};
const stored: Intake = { ...emptyIntake(), currentRole: "Gestora de banca personal", sector: "Finanzas", city: "Madrid", motivation: "Quiero crear producto" };
const ask = { seekerId: "g-1", destination: "Tecnología", mentorId: "A" };

function deps(profile: Partial<Intake> = {}, over: Partial<DraftDeps> = {}) {
  const log = vi.fn();
  const claude = vi.fn(async (_payload: unknown) => ({ subject: "De gestora a producto: ¿una charla de 20 minutos?", why: "Te escribo porque hiciste un camino parecido." }));
  const d: DraftDeps = {
    getSeeker: async (id) => ({ id, profile: { ...stored, ...profile }, sessions: [] }),
    mentors: async () => [mentor],
    shownName: async () => "Lucía",
    claude,
    log,
    ...over,
  };
  return { d, claude, log };
}

describe("buildDraft: only what came from the interview and the server", () => {
  it("uses the stored profile, never role or reason text the page sends", async () => {
    const { d, claude } = deps();
    const sent = { ...ask, intake: { ...stored, currentRole: "ROL INVENTADO POR LA PAGINA" }, role: "ROL INVENTADO", reasons: [{ text: "RAZON INVENTADA", field: "stages", value: "x" }] };
    const draft = await buildDraft(sent as typeof ask, d);
    const everything = JSON.stringify([draft, claude.mock.calls]);
    expect(everything).not.toContain("INVENTAD");
    expect(draft.top).toContain("una persona que hoy es gestora de banca personal, en Madrid");
    expect((claude.mock.calls[0][0] as { seeker: { startsAs: string } }).seeker.startsAs).toBe("Gestora de banca personal");
  });

  it("cites the server's own match reasons, at most 3, with their server text", async () => {
    const { d } = deps();
    const draft = await buildDraft(ask, d);
    const want = scoreMentor(toSeeker(stored), mentor, { destination: "Tecnología" })!.reasons.slice(0, 3);
    expect(want.length).toBeGreaterThan(0);
    expect(draft.cited).toEqual(want.map(({ text, field, value }) => ({ text, field, value })));
    expect(draft.cited.length).toBeLessThanOrEqual(3);
  });

  it("an email or phone in the stored role, city or motivation is redacted in the draft and in what Claude gets", async () => {
    const { d, claude } = deps({ currentRole: "Gestora, escríbeme a ana.perez@example.com o al 612 345 678", city: "Madrid (+34 612345678)", motivation: "Llámame al 612 345 678 o a x@y.es: quiero crear producto" });
    const draft = await buildDraft(ask, d);
    const everything = JSON.stringify([draft, claude.mock.calls]);
    for (const secret of ["ana.perez@example.com", "612 345 678", "612345678", "x@y.es"]) expect(everything).not.toContain(secret);
    expect(draft.top).toContain("[contacto omitido]");
  });

  it("role and city are one line of at most 80 characters; the motivation for Claude is at most 300", async () => {
    const { d, claude } = deps({ currentRole: `Gestora\n\n  de   banca ${"x".repeat(200)}`, city: "Madrid\ny   alrededores".padEnd(200, "z"), motivation: "m".repeat(500) });
    const draft = await buildDraft(ask, d);
    const who = /una persona que hoy es (.*), en (.*), que quiere llegar/.exec(draft.top)!;
    expect(who[1].length).toBeLessThanOrEqual(80);
    expect(who[2].length).toBeLessThanOrEqual(80);
    expect(who[0]).not.toMatch(/\s{2,}/); // whitespace collapsed
    expect(who[1]).toBe("gestora de banca " + "x".repeat(80 - "gestora de banca ".length));
    const p = claude.mock.calls[0][0] as { seeker: { startsAs: string; city: string; motivation: string } };
    expect(p.seeker.startsAs.length).toBeLessThanOrEqual(80);
    expect(p.seeker.city.length).toBeLessThanOrEqual(80);
    expect(p.seeker.motivation).toHaveLength(300);
  });

  it("asks to finish the interview when the stored profile has no role, sector and education", async () => {
    const { d, claude } = deps({ currentRole: "", sector: "", education: "" });
    const err = await buildDraft(ask, d).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequest);
    expect((err as Error).message).toBe("finish the interview first");
    expect(claude).not.toHaveBeenCalled();
    // Any one of the three is enough.
    expect(await buildDraft(ask, deps({ currentRole: "", sector: "", education: "Grado en ADE" }).d)).toMatchObject({ by: "claude" });
  });

  it("refuses a mentor that is gone or does not fit the destination", async () => {
    expect((await buildDraft({ ...ask, mentorId: "Z" }, deps().d).catch((e) => e)).message).toBe("this mentor is no longer available");
    expect((await buildDraft({ ...ask, destination: "Sanidad" }, deps().d).catch((e) => e)).message).toBe("this mentor does not match this destination");
  });

  it("without a key, or when Claude fails, the template writes the draft", async () => {
    const none = await buildDraft(ask, deps({}, { claude: null }).d);
    expect(none.by).toBe("template");
    const { d, log } = deps({}, { claude: vi.fn(async () => { throw new Error("api down"); }) });
    const failed = await buildDraft(ask, d);
    expect(failed.by).toBe("template");
    expect(failed.top).toContain("Te escribo a ti porque empezaste como");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("checks subject, top and bottom before signing: Claude's text with an email is rebuilt with the template, and if that still fails it is a 400", async () => {
    const leaky = vi.fn(async () => ({ subject: "Asunto", why: "Escríbeme a ana.perez@example.com" }));
    const draft = await buildDraft(ask, deps({}, { claude: leaky }).d);
    expect(leaky).toHaveBeenCalledTimes(1);
    expect(draft.by).toBe("template");
    expect(JSON.stringify(draft)).not.toContain("ana.perez@example.com");
    expect(draft.top).toContain("Te escribo a ti porque empezaste como");

    // A greeting name with a phone number: the template cannot fix it.
    const err = await buildDraft(ask, deps({}, { shownName: async () => "Lucía 612345678" }).d).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequest);
    expect((err as Error).message).toBe("this draft cannot be sent");
  });
});

describe("loggable", () => {
  it("turns a database error into its code only: no SQL, no message, no values", () => {
    const err = Object.assign(new Error("Duplicate entry 'ana@x.com' for key 'PRIMARY'"), {
      code: "ER_DUP_ENTRY",
      sqlState: "23000",
      sqlMessage: "Duplicate entry 'ana@x.com' for key 'PRIMARY'",
      sql: "INSERT INTO seekers VALUES ('Ana Pérez', 'ana@x.com')",
    });
    const shown = loggable(err) as Error & { code: string };
    const printed = `${shown.message} ${JSON.stringify(shown)} ${shown.stack}`;
    expect(printed).not.toContain("ana@x.com");
    expect(printed).not.toContain("Ana");
    expect(shown.code).toBe("ER_DUP_ENTRY");
    expect(shown.message).toBe("database error ER_DUP_ENTRY");
  });

  it("leaves any other error as it is", () => {
    const err = new Error("demo sign-in is off");
    expect(loggable(err)).toBe(err);
    expect(loggable("plain")).toBe("plain");
    expect(loggable(null)).toBeNull();
  });
});
