import { describe, expect, it } from "vitest";
import { importRows } from "../src/import";
import { all, get, run } from "../src/db";
import { mentorCard, poolMentors } from "../src/mentors";
import { RequestRefused, recordRequest, setRequestStatus } from "../src/requests";
import { optOut } from "../src/suppression";
import { memdb, mentorRow, onboard } from "./helpers";

const idOf = (db: ReturnType<typeof memdb>, name: string) => get<{ id: string }>(db, "SELECT id FROM person WHERE name = ?", name)!.id;

describe("poolMentors", () => {
  it("maps stages oldest first with YYYY-MM dates and to null only for the current job", () => {
    const db = memdb();
    importRows(db, [
      mentorRow("A", {
        stages: [
          { title: "Second", area: "Tecnología", sector: "Software y producto", companyKind: "Startup", from: "2020-05", to: null },
          { title: "First", area: "Finanzas y seguros", from: "2015-09-01", to: "2020-05-31" },
        ],
        mentor: { topic: "Datos", helpTypes: ["Preparar entrevistas"], inboundPerMonth: "6-20" },
      }),
    ]);
    const [m] = poolMentors(db);
    expect(m.stages.map((s) => s.title)).toEqual(["First", "Second"]);
    expect(m.stages[0]).toMatchObject({ from: "2015-09", to: "2020-05", companyKind: "", city: "Madrid" });
    expect(m.stages[0]).not.toHaveProperty("sector");
    expect(m.stages[1]).toMatchObject({ from: "2020-05", to: null, sector: "Software y producto", companyKind: "Startup" });
    expect(m).toMatchObject({ id: idOf(db, "Person A"), source: "alumni", city: "Madrid", canHelpWith: "Datos. Preparar entrevistas", inboundPerMonth: "6-20", optedOut: false });
    expect(m.education).toBe("Grado en Ingenieria Industrial (Universidad Ejemplo)");
    expect(JSON.stringify(m)).not.toContain("Person A");
    expect(JSON.stringify(m)).not.toContain("@");
  });

  it("joins degrees with + and uses the canonical name when normalised", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { education: [{ degree: "iMAT", university: "Uni" }, { degree: "Máster en Datos" }] })]);
    db.exec("UPDATE education SET degree = 'Grado en Ingeniería Matemática e Inteligencia Artificial' WHERE degree_raw = 'iMAT'");
    expect(poolMentors(db)[0].education).toBe("Grado en Ingeniería Matemática e Inteligencia Artificial (Uni) + Máster en Datos");
  });

  it("source follows the origin: kit, nova, or alumni for any community", () => {
    const db = memdb();
    importRows(db, [mentorRow("K", { source: "kit" }), mentorRow("N", { source: "nova" }), mentorRow("C")]);
    const bySource = Object.fromEntries(poolMentors(db).map((m) => [m.id, m.source]));
    expect(Object.values(bySource).sort()).toEqual(["alumni", "kit", "nova"]);
  });

  it("level C people are not exported", () => {
    const db = memdb();
    importRows(db, [mentorRow("A"), mentorRow("B", { stages: undefined, current: { title: "Consultor", area: "Tecnología" } })]);
    expect(poolMentors(db).map((m) => m.id)).toEqual([idOf(db, "Person A")]);
  });

  it("marks opted-out people", () => {
    const db = memdb();
    importRows(db, [mentorRow("A")]);
    optOut(db, { email: "a@example.com" }, "stop_link");
    expect(poolMentors(db)[0].optedOut).toBe(true);
  });

  it("not onboarded: cap 1 and open requests; onboarded: 2 x calls and requests in the last 30 days", () => {
    const db = memdb();
    importRows(db, [mentorRow("A"), mentorRow("B"), mentorRow("P")]);
    const a = idOf(db, "Person A");
    const b = onboard(db, "Person B");
    const p = onboard(db, "Person P", { callsPerMonth: 0 });
    const req = (id: string, mentor: string, status: string, at: string) =>
      run(db, "INSERT INTO request (id, seeker_id, mentor_id, status, created_at) VALUES (?, 's', ?, ?, ?)", id, mentor, status, at);
    req("r1", a, "declined", "2026-12-01");
    req("r2", b, "sent", "2026-12-10");
    req("r3", b, "accepted", "2026-11-20");
    req("r4", b, "declined", "2026-10-01"); // older than 30 days
    const byId = Object.fromEntries(poolMentors(db).map((m) => [m.id, m]));
    expect(byId[a]).toMatchObject({ requestsThisMonth: 0, capPerMonth: 1 }); // a past declined request is not open
    expect(byId[b]).toMatchObject({ requestsThisMonth: 2, capPerMonth: 4 });
    expect(byId[p]).toMatchObject({ capPerMonth: 0 });
  });

  it("an unanswered request expires after 30 days for a mentor who is not onboarded", () => {
    const db = memdb();
    importRows(db, [mentorRow("A")]);
    const a = idOf(db, "Person A");
    run(db, "INSERT INTO request (id, seeker_id, mentor_id, status, created_at) VALUES ('old', 's', ?, 'sent', '2026-10-01')", a);
    expect(poolMentors(db)[0]).toMatchObject({ requestsThisMonth: 0, capPerMonth: 1 });
    expect(recordRequest(db, { seekerId: "s", mentorId: a })).toBeTruthy();
    expect(() => recordRequest(db, { seekerId: "s", mentorId: a })).toThrow(/at_cap/);
  });

  it("mentorCard gives name and contacts for the UI only", () => {
    const db = memdb();
    importRows(db, [mentorRow("A", { phones: ["600111222"] })], [{ id: "test", kind: "other", name: "Test", provides: "mentors" }]);
    expect(mentorCard(db, idOf(db, "Person A"))).toMatchObject({ name: "Person A", emails: ["a@example.com"], phones: ["+34600111222"], city: "Madrid", communities: ["test"] });
  });
});

describe("requests", () => {
  it("refuses opted-out mentors and mentors at cap, and logs events", () => {
    const db = memdb();
    importRows(db, [mentorRow("A"), mentorRow("B")]);
    const a = idOf(db, "Person A");
    const b = idOf(db, "Person B");
    const r1 = recordRequest(db, { seekerId: "s1", mentorId: a, message: "hola", cited: [{ field: "city", value: "Madrid" }] });
    expect(() => recordRequest(db, { seekerId: "s2", mentorId: a })).toThrow(RequestRefused); // not onboarded: cap 1
    setRequestStatus(db, r1, "declined");
    expect(recordRequest(db, { seekerId: "s2", mentorId: a })).toBeTruthy(); // the first is answered
    optOut(db, { personId: b }, "manual");
    expect(() => recordRequest(db, { seekerId: "s1", mentorId: b })).toThrow(/opted_out/);
    expect(() => recordRequest(db, { seekerId: "s1", mentorId: "nope" })).toThrow(/unknown_mentor/);
    expect(all<{ type: string }>(db, "SELECT type FROM event WHERE type IN ('request_sent','declined') ORDER BY id").map((e) => e.type)).toEqual(["request_sent", "declined", "request_sent"]);
    expect(() => setRequestStatus(db, "missing", "accepted")).toThrow();
  });
});
