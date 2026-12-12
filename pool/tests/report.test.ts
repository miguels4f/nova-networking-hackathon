import { describe, expect, it } from "vitest";
import { importRows } from "../src/import";
import { get } from "../src/db";
import { recordMeeting, recordRequest, recordRoleSwitch, setRequestStatus } from "../src/requests";
import { poolStatus, reportCommunity } from "../src/report";
import { memdb, mentorRow, onboard, dbDescribe } from "./helpers";

dbDescribe("reportCommunity", () => {
  it("counts members, levels, requests, meetings, second conversations and role switches", async () => {
    const db = await memdb();
    await importRows(
      db,
      [
        mentorRow("A"),
        mentorRow("B"),
        mentorRow("C", { stages: undefined }),
        mentorRow("O", { membership: { community: "other", kind: "alumnus" } }),
      ],
      [{ id: "test", kind: "university", name: "Test", provides: "mentors" }],
    );
    await onboard(db, "Person A", { callsPerMonth: 3 });
    const id = async (n: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", `Person ${n}`))!.id;
    const r = await recordRequest(db, { seekerId: "s1", mentorId: await id("A") });
    await recordRequest(db, { seekerId: "s2", mentorId: await id("A") });
    await recordRequest(db, { seekerId: "s3", mentorId: await id("O") });
    await setRequestStatus(db, r, "accepted");
    await recordMeeting(db, { seekerId: "s1", mentorId: await id("A") });
    await recordMeeting(db, { seekerId: "s1", mentorId: await id("A") });
    await recordMeeting(db, { seekerId: "s2", mentorId: await id("A") });
    await recordRoleSwitch(db, "s1", "test");
    await recordRoleSwitch(db, "s9", "other");
    expect(await reportCommunity(db, "test")).toEqual({
      communityId: "test",
      members: 3,
      matchable: 2,
      byLevel: { ready: 1, B: 1, C: 1 },
      requests: 2,
      accepted: 1,
      meetings: 3,
      secondConversations: 1,
      roleSwitches: 1,
    });
  });

  it("poolStatus holds counts only", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B", { stages: undefined })]);
    const s = await poolStatus(db);
    expect(s).toMatchObject({ people: 2, mentors: 2, byLevel: { ready: 0, B: 1, C: 1 }, matchable: 1, contactable: 2 });
    expect(JSON.stringify(s)).not.toMatch(/@|Person/);
  });
});
