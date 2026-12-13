import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  IMAT_DEGREE, SCRIPT, emptyIntake, loadSeeker, mergeProfile, recordTurn, saveSeeker, scriptTurn, sectorsIn, toSeeker, type Turn,
} from "../src/interview";

const sectors = ["Finanzas y seguros", "Hostelería, turismo y ocio", "Salud", "Tecnología"];

function runScript(answers: string[], prior = emptyIntake()) {
  const h: Turn[] = [];
  let r = scriptTurn(h, sectors, prior);
  const asked = [r.reply];
  for (const a of answers) {
    if (r.done) break;
    h.push({ role: "agent", text: r.reply }, { role: "seeker", text: a });
    r = scriptTurn(h, sectors, prior);
    asked.push(r.reply);
  }
  return { r, asked };
}

describe("fixed-script interview (used when Claude is unavailable)", () => {
  const answers = ["Soy gestora de banca personal", "La presión comercial", "Me aburro y no aprendo", "Filología inglesa", "Málaga",
    "Tratar con gente", "Empezar de cero a los 40", "Nada de hostelería", "No mudarme", "Tecnología", "¿Cómo diste el salto?"];

  it("asks every question once, then ends with a filled profile", () => {
    const { r } = runScript(answers);
    expect(answers).toHaveLength(SCRIPT.length);
    expect(r.done).toBe(true);
    expect(r.intake.sector).toBe("Finanzas y seguros");
    expect(r.intake.motivation).toBe("Me aburro y no aprendo");
    expect(r.intake.avoidSectors).toEqual(["Hostelería, turismo y ocio"]);
    expect(r.intake.question).toBe("¿Cómo diste el salto?");
    const s = toSeeker(r.intake);
    expect(s.origin).toEqual({ title: "gestora de banca personal", area: "Finanzas y seguros", education: "Filología inglesa" });
  });

  it("on a second session, only asks what is still missing and keeps the rest", () => {
    const prior = { ...runScript(answers).r.intake, question: "", worries: "" };
    const { r, asked } = runScript(["Me da miedo cobrar menos", "¿Qué harías distinto?"], prior);
    expect(asked[0]).toMatch(/^Hi again/);
    expect(r.done).toBe(true);
    expect(r.intake.worries).toBe("Me da miedo cobrar menos");
    expect(r.intake.city).toBe("Málaga");
  });

  it("with nothing missing, still asks what changed and keeps the answer", () => {
    const full = runScript(answers).r.intake;
    const { r, asked } = runScript(["Ahora me tira más la formación"], full);
    expect(asked[0]).toMatch(/What has changed/);
    expect(r.done).toBe(true);
    expect(r.intake.insights).toContain("Ahora me tira más la formación");
  });

  it("ends at once when the person wants to stop", () => {
    expect(scriptTurn([], sectors, emptyIntake(), true).done).toBe(true);
  });

  it("maps spoken words to the pool's sectors only", () => {
    expect(sectorsIn("soy enfermera en un hospital", sectors)).toEqual(["Salud"]);
    expect(sectorsIn("trabajo en una fábrica", sectors)).toEqual([]);
  });
});

describe("profile across sessions", () => {
  it("newer answers win, empty ones keep the old value, insights add up", () => {
    const a = { ...emptyIntake(), city: "Málaga", likes: "gente", avoidSectors: ["Salud"], insights: ["valora aprender"] };
    const b = { ...emptyIntake(), likes: "enseñar", avoidSectors: ["Tecnología"], insights: ["valora aprender", "le ilusiona formar"] };
    expect(mergeProfile(a, b)).toMatchObject({
      city: "Málaga", likes: "enseñar", avoidSectors: ["Tecnología"], insights: ["valora aprender", "le ilusiona formar"],
    });
    expect(mergeProfile(a, emptyIntake()).avoidSectors).toEqual(["Salud"]);
  });

  it("stores sessions per seeker and rejects ids that could escape the folder", () => {
    process.env.INTERVIEW_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "caminos-"));
    const id = "seeker-0001";
    let f = loadSeeker(id);
    expect(f.sessions).toHaveLength(0);
    const p = { ...emptyIntake(), city: "Málaga" };
    f = recordTurn(f, "session-0001", [{ role: "agent", text: "Hola" }], p, false, emptyIntake());
    f = recordTurn(f, "session-0001", [{ role: "agent", text: "Hola" }, { role: "seeker", text: "x" }], p, true, emptyIntake());
    saveSeeker(f);
    const back = loadSeeker(id);
    expect(back.sessions).toHaveLength(1);
    expect(back.sessions[0].turns).toHaveLength(2);
    expect(back.profile.city).toBe("Málaga");
    expect(() => loadSeeker("../../etc/passwd")).toThrow();
  });
});

describe("one agent, two windows", () => {
  it("keeps side-panel questions in the seeker's file and lists them for the prompts", async () => {
    const { recordAside, asidesText, emptyIntake } = await import("../src/interview");
    let f: import("../src/interview").SeekerFile = { id: "abcdefgh", profile: emptyIntake(), sessions: [] };
    f = recordAside(f, "session-1", "¿Qué es un BDR?", "Es el primer puesto de ventas…");
    expect(f.asides).toHaveLength(1);
    expect(asidesText(f)).toContain("«¿Qué es un BDR?»");
    for (let i = 0; i < 40; i++) f = recordAside(f, "session-1", `q${i}`, "a");
    expect(f.asides).toHaveLength(30);
  });
});

describe("intro requests", () => {
  it("keeps one request per mentor and caps open requests", async () => {
    const { recordRequest, emptyIntake, MAX_REQUESTS } = await import("../src/interview");
    const r = (mentorId: string, question = "q") => ({ mentorId, firstName: "A", destination: "D", question, subject: "s", email: "e" });
    let f = { id: "demo-12345678", profile: emptyIntake(), sessions: [] } as any;
    f = recordRequest(f, r("R001", "first"));
    f = recordRequest(f, r("R001", "second"));
    expect(f.requests.map((x: any) => x.question)).toEqual(["second"]);
    for (let i = 2; i <= MAX_REQUESTS; i++) f = recordRequest(f, r(`R00${i}`));
    expect(f.requests).toHaveLength(MAX_REQUESTS);
    expect(() => recordRequest(f, r("R999"))).toThrow(RangeError);
    expect(recordRequest(f, r("R001", "again")).requests).toHaveLength(MAX_REQUESTS);
  });
});

describe("the profile the agent needs before anything else opens", () => {
  it("lists what is still missing and asks for the first of it", async () => {
    const { missingFields, askForMissing, REQUIRED } = await import("../src/interview");
    const i = emptyIntake();
    expect(missingFields(i)).toEqual(REQUIRED);
    expect(askForMissing(i)).toMatch(/^tell me a bit about yourself/);
    for (const k of REQUIRED) (i[k] as string) = "x";
    expect(missingFields(i)).toEqual([]);
    expect(askForMissing(i)).toBeNull();
  });
});

describe("nobody gets stuck on a field the agent cannot fill", () => {
  it("lets a field through as (no answer) after the gate asked for it twice", async () => {
    const { settleAskedTwice, questionFor, REQUIRED } = await import("../src/interview");
    const i = emptyIntake();
    for (const k of REQUIRED) (i[k] as string) = "x";
    i.constraints = "";
    const q = questionFor("constraints")!;
    const once: Turn[] = [{ role: "agent", text: "One more thing. " + q }, { role: "seeker", text: "I don't know" }];
    expect(settleAskedTwice(i, once).constraints).toBe("");
    expect(settleAskedTwice(i, [...once, ...once]).constraints).toBe("(no answer)");
  });
  it("opens the routes after MAX_ANSWERS answers, whatever is still missing", async () => {
    const { settleAskedTwice, missingFields, MAX_ANSWERS } = await import("../src/interview");
    const i = emptyIntake();
    i.currentRole = "teacher";
    const talk = (n: number): Turn[] => Array.from({ length: n }, () => [{ role: "agent", text: "Tell me more." }, { role: "seeker", text: "Sure." }] as Turn[]).flat();
    expect(missingFields(settleAskedTwice(i, talk(MAX_ANSWERS - 1))).length).toBeGreaterThan(0);
    expect(missingFields(settleAskedTwice(i, talk(MAX_ANSWERS)))).toEqual([]);
    expect(settleAskedTwice(i, talk(MAX_ANSWERS)).currentRole).toBe("teacher");
  });
  it("a voice call that ended after a whole interview opens the routes; one hung up early stays unfinished", async () => {
    const { settleAskedTwice, missingFields, ENDED_CALL_ANSWERS } = await import("../src/interview");
    const i = { ...emptyIntake(), currentRole: "aerospace engineer" }; // "nothing worries me", "no limits": fields left empty
    const talk = (n: number): Turn[] => Array.from({ length: n }, () => [{ role: "agent", text: "And?" }, { role: "seeker", text: "Well" }] as Turn[]).flat();
    expect(missingFields(settleAskedTwice(i, talk(ENDED_CALL_ANSWERS), true))).toEqual([]);
    expect(settleAskedTwice(i, talk(ENDED_CALL_ANSWERS), true).currentRole).toBe("aerospace engineer");
    expect(missingFields(settleAskedTwice(i, talk(ENDED_CALL_ANSWERS - 1), true)).length).toBeGreaterThan(0); // hung up early
    expect(missingFields(settleAskedTwice(i, talk(ENDED_CALL_ANSWERS))).length).toBeGreaterThan(0); // the call is still on
  });
});

describe("toSeeker: a student starts from their studies", () => {
  it.each([
    "Estudiante", "estudiante de iMAT", "ESTUDIANTE DE ingeniería", "student", "Student of maths", "I'm a student of iMAT", "soy estudiante de iMAT",
    // Sat 22:40 on the live app, these gave an empty or 1-path screen: the interview may phrase a student any of these ways.
    "Final-year iMAT student", "iMAT student at Comillas", "PhD student", "4º de iMAT en Comillas", "4o de iMAT", "cuarto de iMAT",
    "final year of iMAT", "Alumno de iMAT", "alumna de ingeniería", "estudiante en ICAI", "estudiante universitario",
  ])(
    "a current role of %j gives no title and no area: the origin is education only",
    (currentRole) => {
      const s = toSeeker({ ...emptyIntake(), currentRole, sector: "Tecnología", education: "Grado en ADE" });
      expect(s.origin).toEqual({ title: undefined, area: undefined, education: "Grado en ADE" });
    },
  );
  it("a role that only mentions students keeps its title", () => {
    expect(toSeeker({ ...emptyIntake(), currentRole: "Student counsellor", sector: "Educación" }).origin).toMatchObject({ title: "Student counsellor", area: "Educación" });
    expect(toSeeker({ ...emptyIntake(), currentRole: "Profesora de estudiantes" }).origin.title).toBe("Profesora de estudiantes");
    for (const job of ["Primer ingeniero de la startup", "Antiguo alumno de Comillas, ingeniero en Indra", "Student success manager"])
      expect(toSeeker({ ...emptyIntake(), currentRole: job }).origin.title).toBe(job);
  });
  it("expands an education that names iMAT (any case) to the kit's degree name before matching", () => {
    for (const education of ["iMAT", "imat en Comillas", "Grado en IMAT", "iMAT (2º curso)"])
      expect(toSeeker({ ...emptyIntake(), education }).origin.education).toBe("Grado en Ingeniería Matemática e Inteligencia Artificial (iMAT)");
    expect(IMAT_DEGREE).toBe("Grado en Ingeniería Matemática e Inteligencia Artificial (iMAT)");
    expect(toSeeker({ ...emptyIntake(), education: "Grado en Matemáticas" }).origin.education).toBe("Grado en Matemáticas");
    expect(toSeeker({ ...emptyIntake(), education: "Primate studies" }).origin.education).toBe("Primate studies"); // not the word iMAT
  });
  it("Sunday's demo seeker: an iMAT student is matched on studies only", () => {
    const s = toSeeker({ ...emptyIntake(), currentRole: "Estudiante de iMAT", sector: "Ciencia e investigación", education: "iMAT", destinationHint: "AI Research Engineer" });
    expect(s.origin).toEqual({ title: undefined, area: undefined, education: IMAT_DEGREE });
  });
});

describe("the agent wraps up once the profile is complete", () => {
  it("keeps the reflection, drops the extra question", async () => {
    const { wrapUp } = await import("../src/interview");
    expect(wrapUp("It sounds like you want more people in your work. What would a good day look like?")).toBe(
      "It sounds like you want more people in your work. That's all I need. Let me look for people who started where you are.",
    );
    expect(wrapUp("What would a good day look like?")).toBe("That's all I need. Let me look for people who started where you are.");
  });
});

describe("toSeeker: the employer is not part of the job", () => {
  it('drops a trailing " at Company" or "@ Company" from the role, keeps Spanish " en ..."', () => {
    expect(toSeeker({ currentRole: "Consultant at Indra" }).origin.title).toBe("Consultant");
    expect(toSeeker({ currentRole: "I work as a consultant at Indra" }).origin.title).toBe("consultant");
    expect(toSeeker({ currentRole: "Data analyst @ BBVA" }).origin.title).toBe("Data analyst");
    expect(toSeeker({ currentRole: "Ingeniero en telecomunicaciones" }).origin.title).toBe("Ingeniero en telecomunicaciones");
    expect(toSeeker({ currentRole: "Consultant" }).origin.title).toBe("Consultant");
  });
});
