import { describe, expect, it } from "vitest";
import { allCompleteness, chooseStages, completeness } from "../src/completeness";
import { importRows } from "../src/import";
import { get, type Db } from "../src/db";
import { optOut } from "../src/suppression";
import { poolMentors } from "../src/mentors";
import { memdb, mentorRow, onboard, answers, dbDescribe } from "./helpers";

const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;

dbDescribe("completeness", () => {
  it("ready: matching fields complete and the mentor confirmed their answers", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    await onboard(db, "Person A");
    const c = await completeness(db, await idOf(db, "Person A"));
    expect(c).toMatchObject({ level: "ready", matchable: true, contactable: true, missing: [] });
  });

  it("B: matching fields complete, onboarding answers missing", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const c = await completeness(db, await idOf(db, "Person A"));
    expect(c).toMatchObject({ level: "B", matchable: true });
    expect(c.missing).toEqual(["help", "calls_per_month", "audience"]);
  });

  it("B: answers present but not confirmed by the mentor", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { mentor: { ...answers } })]);
    expect(await completeness(db, await idOf(db, "Person A"))).toMatchObject({ level: "B", missing: [] });
  });

  it("C: lists the mentor-facing gaps and is not matchable", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { education: undefined, city: undefined, stages: undefined, current: { title: "Consultor" } })]);
    const c = await completeness(db, await idOf(db, "Person A"));
    expect(c.level).toBe("C");
    expect(c.matchable).toBe(false);
    expect(c.missing).toEqual(expect.arrayContaining(["education", "city", "job_dates", "job_area"]));
  });

  it("C: no current job, and a past stage without an end is job_dates", async () => {
    const db = await memdb();
    await importRows(db, [
      mentorRow("A", { stages: [{ title: "Analista", area: "Tecnología", from: "2018-09", to: "2020-01" }] }),
      mentorRow("B", { stages: [{ title: "Analista", area: "Tecnología", from: "2018-09" }, { title: "Consultor", area: "Tecnología", from: "2021-01", to: null }] }),
    ]);
    expect(await completeness(db, await idOf(db, "Person A"))).toMatchObject({ level: "C", missing: expect.arrayContaining(["current_job"]) });
    const b = await completeness(db, await idOf(db, "Person B"));
    expect(b.level).toBe("C");
    expect(b.missing).toContain("job_dates");
    expect(b.missing).not.toContain("current_job");
  });

  it("job_area is derivable: it blocks matching but never makes level C", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: [{ title: "Consultor", area: "not an area", from: "2021-01", to: null }] })]);
    expect(await completeness(db, await idOf(db, "Person A"))).toMatchObject({ level: "B", matchable: false, missing: expect.arrayContaining(["job_area"]) });
  });

  it("an opted-out or email-less person is not contactable but keeps their level", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B", { emails: [] })]);
    await onboard(db, "Person A");
    await onboard(db, "Person B");
    await optOut(db, { personId: await idOf(db, "Person A") }, "manual");
    for (const n of ["Person A", "Person B"]) {
      expect(await completeness(db, await idOf(db, n))).toMatchObject({ level: "ready", contactable: false, missing: ["email"] });
    }
  });

  it("two jobs at once is fine: at least one current job", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: [{ title: "Profesor", area: "Educación", from: "2015-01", to: null }, { title: "Consultor", area: "Tecnología", from: "2020-01", to: null }] })]);
    expect((await completeness(db, await idOf(db, "Person A"))).matchable).toBe(true);
  });
});

dbDescribe("chooseStages", () => {
  it("takes the first source that has stages: mentor, nova, community, kit", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("K", { source: "kit", stages: [{ title: "kit job", area: "Salud", from: "2010-01", to: null }] })]);
    const id = await idOf(db, "Person K");
    const link = { source: "kit", sourceKey: "K" };
    expect((await chooseStages(db, id))!.source).toBe("kit");
    await importRows(db, [mentorRow("C", { linkTo: link, stages: [{ title: "community job", area: "Salud", from: "2012-01", to: null }] })]);
    expect((await chooseStages(db, id))!.source).toBe("community:test");
    await importRows(db, [mentorRow("N", { source: "nova", linkTo: link, stages: [{ title: "nova job", area: "Salud", from: "2012-01", to: null }] })]);
    expect((await chooseStages(db, id))!.source).toBe("nova");
    await importRows(db, [{ source: "mentor", sourceKey: id, legalBasis: "consent", linkTo: link, stages: [{ title: "own job", from: "2012-01", to: null }] }]);
    expect((await chooseStages(db, id))!.stages[0].title).toBe("own job");
    expect(await allCompleteness(db)).toHaveLength(1);
  });

  it("a source that only has a current job does not replace a fuller trajectory", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("K", { source: "kit" })]);
    const id = await idOf(db, "Person K");
    const link = { source: "kit", sourceKey: "K" };
    await importRows(db, [{ source: "community:u", sourceKey: "U", legalBasis: "synthetic", linkTo: link, emails: ["k@example.com"], current: { title: "Consultor senior", companyKind: "Consultora" } }]);
    expect(await chooseStages(db, id)).toMatchObject({ source: "kit" });
    expect((await chooseStages(db, id))!.stages).toHaveLength(2);
    expect(await completeness(db, id)).toMatchObject({ level: "B", matchable: true });
    expect((await poolMentors(db))[0].stages.map((s) => s.title)).toEqual(["Analista", "Consultor"]);
  });

  it("a current-only source is used when no other source has stages", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: undefined, current: { title: "Consultor", area: "Tecnología" } })]);
    expect((await chooseStages(db, await idOf(db, "Person A")))!.stages.map((s) => s.title)).toEqual(["Consultor"]);
  });

  it("a person with no stages gives null", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A", { stages: undefined })]);
    expect(await chooseStages(db, await idOf(db, "Person A"))).toBeNull();
  });
});
