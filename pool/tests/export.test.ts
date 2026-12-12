import { describe, expect, it } from "vitest";
import { importRows } from "../src/import";
import { all, get, run, type Db } from "../src/db";
import { educationList, mentorCaps, mentorCard, poolMentors } from "../src/mentors";
import { completeness } from "../src/completeness";
import { RequestRefused, recordRequest, setRequestStatus } from "../src/requests";
import { optOut, personOptedOut } from "../src/suppression";
import { memdb, mentorRow, onboard, dbDescribe } from "./helpers";

const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;

dbDescribe("poolMentors", () => {
  it("maps stages oldest first with YYYY-MM dates and to null only for the current job", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", {
        stages: [
          { title: "Second", area: "Tecnología", sector: "Software y producto", companyKind: "Startup", from: "2020-05", to: null },
          { title: "First", area: "Finanzas y seguros", from: "2015-09-01", to: "2020-05-31" },
        ],
        mentor: { topic: "Datos", helpTypes: ["Preparar entrevistas"], inboundPerMonth: "6-20" },
      }),
    ]);
    const [m] = await poolMentors(db);
    expect(m.stages.map((s) => s.title)).toEqual(["First", "Second"]);
    expect(m.stages[0]).toMatchObject({ from: "2015-09", to: "2020-05", companyKind: "", city: "Madrid" });
    expect(m.stages[0]).not.toHaveProperty("sector");
    expect(m.stages[1]).toMatchObject({ from: "2020-05", to: null, sector: "Software y producto", companyKind: "Startup" });
    expect(m).toMatchObject({ id: await idOf(db, "Person A"), source: "alumni", city: "Madrid", canHelpWith: "Datos. Preparar entrevistas", inboundPerMonth: "6-20", optedOut: false });
    expect(m.education).toBe("Grado en Ingenieria Industrial (Universidad Ejemplo)");
    expect(JSON.stringify(m)).not.toContain("Person A");
    expect(JSON.stringify(m)).not.toContain("@");
  });

  it("joins degrees with + and uses the canonical name when normalised", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { education: [{ degree: "iMAT", university: "Uni" }, { degree: "Máster en Datos" }] })]);
    await run(db, "UPDATE pool_education SET degree = 'Grado en Ingeniería Matemática e Inteligencia Artificial' WHERE degree_raw = 'iMAT'");
    expect((await poolMentors(db))[0].education).toBe("Grado en Ingeniería Matemática e Inteligencia Artificial (Uni) + Máster en Datos");
  });

  it("source follows the origin: kit, nova, or alumni for any community", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("K", { source: "kit" }), mentorRow("N", { source: "nova" }), mentorRow("C")]);
    const bySource = Object.fromEntries((await poolMentors(db)).map((m) => [m.id, m.source]));
    expect(Object.values(bySource).sort()).toEqual(["alumni", "kit", "nova"]);
  });

  it("an employer named in a stage title never leaves the pool (it is exported to caminos, which sends titles to Claude)", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", {
        stages: [
          { title: "Analista en Banco Secreto", area: "Finanzas y seguros", company: "Banco Secreto", from: "2018-09", to: "2021-02" },
          { title: "Consultor @ Acme Corp", area: "Derecho y consultoría", company: "Acme Corp", from: "2021-03", to: null },
        ],
      }),
    ]);
    const [m] = await poolMentors(db);
    expect(m.stages.map((s) => s.title)).toEqual(["Analista", "Consultor"]);
    expect(JSON.stringify(m)).not.toMatch(/Secreto|Acme/);
  });

  it("reads each table once: the queries do not grow with the number of mentors", async () => {
    const db = await memdb();
    let n = 0;
    const counted = { ...db, all: (...a: Parameters<Db["all"]>) => (n++, db.all(...a)), get: (...a: Parameters<Db["get"]>) => (n++, db.get(...a)), run: (...a: Parameters<Db["run"]>) => (n++, db.run(...a)) } as Db;
    const queries = async () => ((n = 0), await poolMentors(counted), n);
    await importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("C")]);
    const few = await queries();
    await importRows(db, Array.from({ length: 40 }, (_, i) => mentorRow(`M${i}`, { emails: [`m${i}@example.com`] })));
    const many = await queries();
    expect(many).toBe(few);
    expect(many).toBeLessThanOrEqual(15);
    expect(await poolMentors(db)).toHaveLength(43);
  });

  it("the bulk export gives every person what the per-person functions give", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A"),
      mentorRow("B", { source: "kit", education: [{ degree: "Grado en Física", university: "Uni B" }, { degree: "Máster en Datos" }] }),
      mentorRow("C", { emails: ["c1@example.com", "c2@example.com"] }),
      mentorRow("D", { stages: undefined, current: { title: "Consultor", area: "Tecnología" } }), // level C: not exported
    ]);
    const b = await onboard(db, "Person B", { callsPerMonth: 3 });
    await onboard(db, "Person C", { callsPerMonth: 0 });
    await optOut(db, { email: "c2@example.com" }, "stop_link"); // the person is found through their second address
    const req = (id: string, mentor: string, status: string, at: string) =>
      run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES (?, 's', ?, ?, ?)", id, mentor, status, at);
    await req("e1", b, "sent", "2026-12-10");
    await req("e2", b, "declined", "2026-12-11");
    await req("e3", await idOf(db, "Person A"), "sent", "2026-12-11");
    const out = await poolMentors(db);
    expect(out.map((m) => m.id).sort()).toEqual([await idOf(db, "Person A"), b, await idOf(db, "Person C")].sort());
    for (const m of out) {
      expect({ requestsThisMonth: m.requestsThisMonth, capPerMonth: m.capPerMonth }).toEqual(await mentorCaps(db, m.id));
      expect(m.education).toBe((await educationList(db, m.id)).join(" + "));
      expect(m.optedOut).toBe(await personOptedOut(db, m.id));
      expect((await completeness(db, m.id)).matchable).toBe(true);
    }
    expect(out.find((m) => m.id === b)).toMatchObject({ requestsThisMonth: 2, capPerMonth: 6, source: "kit" });
    expect(out.find((m) => m.id !== b && m.optedOut)).toBeTruthy();
  });

  it("level C people are not exported", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B", { stages: undefined, current: { title: "Consultor", area: "Tecnología" } })]);
    expect((await poolMentors(db)).map((m) => m.id)).toEqual([await idOf(db, "Person A")]);
  });

  it("marks opted-out people", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    await optOut(db, { email: "a@example.com" }, "stop_link");
    expect((await poolMentors(db))[0].optedOut).toBe(true);
  });

  it("not onboarded: cap 1 and open requests; onboarded: 2 x calls and requests in the last 30 days", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("P")]);
    const a = await idOf(db, "Person A");
    const b = await onboard(db, "Person B");
    const p = await onboard(db, "Person P", { callsPerMonth: 0 });
    const req = (id: string, mentor: string, status: string, at: string) =>
      run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES (?, 's', ?, ?, ?)", id, mentor, status, at);
    await req("r1", a, "declined", "2026-12-01");
    await req("r2", b, "sent", "2026-12-10");
    await req("r3", b, "accepted", "2026-11-20");
    await req("r4", b, "declined", "2026-10-01"); // older than 30 days
    const byId = Object.fromEntries((await poolMentors(db)).map((m) => [m.id, m]));
    expect(byId[a]).toMatchObject({ requestsThisMonth: 0, capPerMonth: 1 }); // a past declined request is not open
    expect(byId[b]).toMatchObject({ requestsThisMonth: 2, capPerMonth: 4 });
    expect(byId[p]).toMatchObject({ capPerMonth: 0 });
  });

  it("an unanswered request expires after 30 days for a mentor who is not onboarded", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const a = await idOf(db, "Person A");
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES ('old', 's', ?, 'sent', '2026-10-01')", a);
    expect((await poolMentors(db))[0]).toMatchObject({ requestsThisMonth: 0, capPerMonth: 1 });
    expect(await recordRequest(db, { seekerId: "s2", mentorId: a })).toBeTruthy();
    await expect(recordRequest(db, { seekerId: "s3", mentorId: a })).rejects.toThrow(/at_cap/);
  });

  it("mentorCard gives name and contacts for the UI only", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { phones: ["600111222"] })], [{ id: "test", kind: "other", name: "Test", provides: "mentors" }]);
    expect(await mentorCard(db, await idOf(db, "Person A"))).toMatchObject({ name: "Person A", emails: ["a@example.com"], phones: ["+34600111222"], city: "Madrid", communities: ["test"] });
  });
});

dbDescribe("requests", () => {
  it("refuses opted-out mentors and mentors at cap, and logs events", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B")]);
    const a = await idOf(db, "Person A");
    const b = await idOf(db, "Person B");
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: a, message: "hola", cited: [{ field: "city", value: "Madrid" }] });
    await expect(recordRequest(db, { seekerId: "s2", mentorId: a })).rejects.toThrow(RequestRefused); // not onboarded: cap 1
    await setRequestStatus(db, r1, "declined");
    expect(await recordRequest(db, { seekerId: "s2", mentorId: a })).toBeTruthy(); // the first is answered
    await optOut(db, { personId: b }, "manual");
    await expect(recordRequest(db, { seekerId: "s1", mentorId: b })).rejects.toThrow(/opted_out/);
    await expect(recordRequest(db, { seekerId: "s1", mentorId: "nope" })).rejects.toThrow(/unknown_mentor/);
    expect((await all<{ type: string }>(db, "SELECT type FROM pool_event WHERE type IN ('request_sent','declined') ORDER BY id")).map((e) => e.type)).toEqual(["request_sent", "declined", "request_sent"]);
    await expect(setRequestStatus(db, "missing", "accepted")).rejects.toThrow();
  });
});
