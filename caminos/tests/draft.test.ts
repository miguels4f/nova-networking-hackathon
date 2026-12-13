import { describe, expect, it, vi } from "vitest";
import { buildDraft, draftSigParts, validateIntroRequest, type DraftDeps } from "../src/draft";
import { checkDraft, signDraft } from "../src/auth";
import { introEmail } from "../src/mailText";
import { BadRequest, loggable } from "../src/errors";
import { emptyIntake, type Intake } from "../src/interview";
import { scoreMentor } from "../src/match";
import { toSeeker } from "../src/interview";
import type { Mentor } from "../src/types";
import type { SeekerFile } from "../src/interview";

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

const PIC = "https://lh3.googleusercontent.com/a/ACg8ocJ_x=s96-c";

function deps(profile: Partial<Intake> = {}, over: Partial<DraftDeps> = {}, contact?: SeekerFile["contact"]) {
  const log = vi.fn();
  const claude = vi.fn(async (_payload: unknown) => ({ subject: "From bank advisor to product: a 30-minute chat?", why: "I'm writing to you because you made a similar move." }));
  const d: DraftDeps = {
    getSeeker: async (id) => ({ id, profile: { ...stored, ...profile }, sessions: [], ...(contact ? { contact } : {}) }),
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
    expect(draft.seeker.line).toBe("Gestora de banca personal · Madrid");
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
    expect(draft.seeker.line).toContain("[contact removed]");
  });

  it("role and city are one line of at most 80 characters; the motivation for Claude is at most 300", async () => {
    const { d, claude } = deps({ currentRole: `Gestora\n\n  de   banca ${"x".repeat(200)}`, city: "Madrid\ny   alrededores".padEnd(200, "z"), motivation: "m".repeat(500) });
    const draft = await buildDraft(ask, d);
    const [role, city] = draft.seeker.line.split(" · ");
    expect(role.length).toBeLessThanOrEqual(80);
    expect(city.length).toBeLessThanOrEqual(80);
    expect(draft.seeker.line).not.toMatch(/\s{2,}/); // whitespace collapsed
    expect(role).toBe("Gestora de banca " + "x".repeat(80 - "gestora de banca ".length));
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
    expect(failed.why).toContain("I'm writing to you because you started as");
    expect(log.mock.calls[0][0]).not.toContain("api down"); // a code, never the error text
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("checks every text part before signing: Claude's text with an email is rebuilt with the template, and if that still fails it is a 400", async () => {
    const leaky = vi.fn(async () => ({ subject: "Subject", why: "Write to me at ana.perez@example.com" }));
    const draft = await buildDraft(ask, deps({}, { claude: leaky }).d);
    expect(leaky).toHaveBeenCalledTimes(1);
    expect(draft.by).toBe("template");
    expect(JSON.stringify(draft)).not.toContain("ana.perez@example.com");
    expect(draft.why).toContain("I'm writing to you because you started as");

    // A greeting name with a phone number: the template cannot fix it.
    const err = await buildDraft(ask, deps({}, { shownName: async () => "Lucía 612345678" }).d).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequest);
    expect((err as Error).message).toBe("this draft cannot be sent");
  });
});

describe("buildDraft: a profile without a role", () => {
  const noRole = { currentRole: "", sector: "", education: "Grado en ADE" };
  it("uses the template's subject, never the stand-in role, whoever wrote the why", async () => {
    const contact = { email: "ana.perez@example.com", firstName: "Ana", picture: PIC };
    for (const over of [{ claude: null }, {}] as Partial<DraftDeps>[]) {
      const draft = await buildDraft(ask, deps(noRole, over, contact).d);
      expect(draft.subject).toBe("Your move to tecnología: a 30-minute chat?");
      expect(draft.seeker.line).toBe("someone who wants to change jobs · Madrid");
    }
  });
});

describe("buildDraft: the seeker card (name and Google picture)", () => {
  const contact = { email: "ana.perez@example.com", firstName: "Ana", picture: PIC };

  it("shows the stored first name, picture, line, studies and destination, in the structured shape", async () => {
    const draft = await buildDraft(ask, deps({ education: "Grado en ADE" }, {}, contact).d);
    expect(draft.seeker).toEqual({ firstName: "Ana", picture: PIC, line: "Gestora de banca personal · Madrid", studies: "Grado en ADE", destination: "Tecnología" });
    expect(draft.intro).toBe("I'm Routes, an AI assistant that connects people who want to change jobs with people who already made that move. Ana would like to talk to you.");
    expect(draft.subject).toBe("Ana, from gestora de banca personal to tecnología: a 30-minute chat?");
    const template = await buildDraft(ask, deps({ education: "Grado en ADE" }, { claude: null }, contact).d);
    expect(template.why).toContain("where Ana is today"); // the template names the seeker; it never goes to Claude
    expect(Object.keys(draft).sort()).toEqual(["ask", "by", "cited", "intro", "seeker", "subject", "to", "why"]);
    expect(JSON.stringify(draft)).not.toContain("ana.perez@example.com"); // the address never goes in the draft
  });

  it("a demo account (no contact) has no name and no picture; studies are null when none is stored", async () => {
    const draft = await buildDraft(ask, deps({ education: "" }).d);
    expect(draft.seeker).toMatchObject({ firstName: null, picture: null, studies: null });
    expect(draft.intro).toMatch(/ Someone would like to talk to you\.$/);
  });

  it("redacts an email or phone in the name and keeps it to one line of at most 40 characters", async () => {
    const leaky = await buildDraft(ask, deps({}, {}, { ...contact, firstName: "Ana ana.perez@example.com 612345678" }).d);
    expect(JSON.stringify(leaky)).not.toMatch(/ana\.perez@example|612345678/);
    expect(leaky.seeker.firstName).toContain("[contact removed]");
    const long = await buildDraft(ask, deps({}, {}, { ...contact, firstName: `Ana\n\n  ${"b".repeat(100)}` }).d);
    expect(long.seeker.firstName!.length).toBeLessThanOrEqual(40);
    expect(long.seeker.firstName).not.toMatch(/\s{2,}|\n/);
    expect(long.subject.length).toBeLessThanOrEqual(200);
  });

  it("drops a stored picture that is not a Google one (e.g. one stored before the rule)", async () => {
    for (const bad of ["https://evil.example.com/a.png", "http://lh3.googleusercontent.com/a", "https://googleusercontent.com/a", `https://lh3.googleusercontent.com/${"a".repeat(500)}`]) {
      expect((await buildDraft(ask, deps({}, {}, { ...contact, picture: bad }).d)).seeker.picture).toBeNull();
    }
  });

  it("sends Claude no name and no picture", async () => {
    const { d, claude } = deps({ education: "Grado en ADE" }, {}, { ...contact, firstName: "Marisol" });
    await buildDraft(ask, d);
    const sent = JSON.stringify(claude.mock.calls);
    expect(sent).not.toContain("Marisol");
    expect(sent).not.toContain("googleusercontent");
    expect(sent).not.toContain("ana.perez");
  });

  it("the signature covers every field the mail shows: changing the name, picture or any text breaks it", async () => {
    const draft = await buildDraft(ask, deps({ education: "Grado en ADE" }, {}, contact).d);
    const sig = signDraft(draftSigParts("g-1", "A", draft));
    expect(checkDraft(draftSigParts("g-1", "A", draft), sig)).toBe(true);
    const changes = [
      { seeker: { ...draft.seeker, firstName: "Otra" } },
      { seeker: { ...draft.seeker, picture: "https://lh3.googleusercontent.com/a/other" } },
      { seeker: { ...draft.seeker, picture: null } },
      { seeker: { ...draft.seeker, line: "x" } },
      { seeker: { ...draft.seeker, studies: "x" } },
      { seeker: { ...draft.seeker, destination: "x" } },
      { subject: "x" }, { intro: "x" }, { why: "x" }, { ask: "x" }, { cited: draft.cited.slice(1) },
    ];
    for (const c of changes) expect(checkDraft(draftSigParts("g-1", "A", { ...draft, ...c }), sig)).toBe(false);
    expect(checkDraft(draftSigParts("g-2", "A", draft), sig)).toBe(false);
    expect(checkDraft(draftSigParts("g-1", "B", draft), sig)).toBe(false);
  });
});

describe("validateIntroRequest: /api/request body", () => {
  const body = async () => {
    const d = await buildDraft(ask, deps({ education: "Grado en ADE" }, {}, { email: "a@b.es", firstName: "Ana", picture: PIC }).d);
    return { mentorId: "A", subject: d.subject, intro: d.intro, why: d.why, ask: d.ask, seeker: d.seeker, cited: d.cited, sig: "s" };
  };
  const refused = (b: unknown) => { try { validateIntroRequest(b); return null; } catch (e) { return e; } };

  it("accepts what /api/draft returns, with or without a name, picture and studies", async () => {
    const b = await body();
    expect(refused(b)).toBeNull();
    expect(refused({ ...b, seeker: { ...b.seeker, firstName: null, picture: null, studies: null } })).toBeNull();
  });

  it("refuses a picture that is not a Google one, with a 400", async () => {
    const b = await body();
    for (const bad of ["https://evil.example.com/a.png", "javascript:alert(1)", "http://lh3.googleusercontent.com/a", "https://lh3.googleusercontent.com/a\"onerror=\"x", 7, ""]) {
      const e = refused({ ...b, seeker: { ...b.seeker, picture: bad } });
      expect(e).toBeInstanceOf(BadRequest);
      expect((e as Error).message).toContain("picture");
    }
  });

  it("refuses wrong types and lengths", async () => {
    const b = await body();
    const bad: unknown[] = [
      { ...b, top: undefined, intro: undefined }, { ...b, subject: "x".repeat(201) }, { ...b, why: "" }, { ...b, ask: 5 }, { ...b, seeker: null }, { ...b, seeker: "Ana" },
      { ...b, seeker: { ...b.seeker, firstName: "x".repeat(41) } }, { ...b, seeker: { ...b.seeker, firstName: 5 } }, { ...b, seeker: { ...b.seeker, line: undefined } },
      { ...b, seeker: { ...b.seeker, studies: "x".repeat(201) } }, { ...b, cited: "no" }, { ...b, cited: Array(4).fill(b.cited[0]) }, null,
    ];
    for (const x of bad) expect(refused(x)).toBeInstanceOf(BadRequest);
  });

  it("a mail rendered from a draft never carries a picture that is not Google's, whatever the input", async () => {
    const b = await body();
    const e = introEmail({ mentorFirstName: "Lucía", subject: b.subject, intro: b.intro, why: b.why, ask: b.ask, seeker: { ...b.seeker, picture: "https://evil.example.com/a.png" }, cited: b.cited, acceptUrl: "https://x.test/a", declineUrl: "https://x.test/d", onboardingUrl: null, contactOrigin: "o", stopUrl: "https://x.test/s" });
    expect(e.html).not.toContain("evil.example.com");
    expect(e.html).not.toContain("<img");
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

describe("the person's own introduction (cleanIntroMessage)", () => {
  it("lets plain words through, tidied, and refuses links, addresses, phones and our buttons' wording", async () => {
    const { cleanIntroMessage, INTRO_MESSAGE_MAX } = await import("../src/draft");
    const ok = cleanIntroMessage("  Hi, I'm Ana.   I work in a bank and want to move into tech.\n\n\n\nI'd love to hear how you did it.  ");
    expect(ok).toEqual({ ok: true, text: "Hi, I'm Ana. I work in a bank and want to move into tech.\n\nI'd love to hear how you did it." });
    for (const bad of [
      "Hi, I'm Ana, see my page at https://ana.example and tell me what you think.",
      "Hi, I'm Ana, my site is ana-site.com and I would love your view on it.",
      "Hi, I'm Ana, write to me at ana@example and we can talk about it.",
      "Hi, I'm Ana, call me on +34 600 123 456 whenever it suits you best.",
      "Hi, I'm Ana. Yes, I accept whatever time works for you, truly.",
      "too short",
      "x".repeat(INTRO_MESSAGE_MAX + 1),
      42,
    ])
      expect(cleanIntroMessage(bad).ok).toBe(false);
  });
});
