import { describe, expect, it } from "vitest";
import { importRows } from "../src/import";
import { get } from "../src/db";
import { recordMeeting, recordRequest, recordRoleSwitch, setRequestStatus } from "../src/requests";
import { poolStatus, reportCommunity } from "../src/report";
import { memdb, mentorRow, onboard } from "./helpers";

describe("reportCommunity", () => {
  it("counts members, levels, requests, meetings, second conversations and role switches", () => {
    const db = memdb();
    importRows(
      db,
      [
        mentorRow("A"),
        mentorRow("B"),
        mentorRow("C", { stages: undefined }),
        mentorRow("O", { membership: { community: "other", kind: "alumnus" } }),
      ],
      [{ id: "test", kind: "university", name: "Test", provides: "mentors" }],
    );
    onboard(db, "Person A", { callsPerMonth: 3 });
    const id = (n: string) => get<{ id: string }>(db, "SELECT id FROM person WHERE name = ?", `Person ${n}`)!.id;
    const r = recordRequest(db, { seekerId: "s1", mentorId: id("A") });
    recordRequest(db, { seekerId: "s2", mentorId: id("A") });
    recordRequest(db, { seekerId: "s3", mentorId: id("O") });
    setRequestStatus(db, r, "accepted");
    recordMeeting(db, { seekerId: "s1", mentorId: id("A") });
    recordMeeting(db, { seekerId: "s1", mentorId: id("A") });
    recordMeeting(db, { seekerId: "s2", mentorId: id("A") });
    recordRoleSwitch(db, "s1", "test");
    recordRoleSwitch(db, "s9", "other");
    expect(reportCommunity(db, "test")).toEqual({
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

  it("poolStatus holds counts only", () => {
    const db = memdb();
    importRows(db, [mentorRow("A"), mentorRow("B", { stages: undefined })]);
    const s = poolStatus(db);
    expect(s).toMatchObject({ people: 2, mentors: 2, byLevel: { ready: 0, B: 1, C: 1 }, matchable: 1, contactable: 2 });
    expect(JSON.stringify(s)).not.toMatch(/@|Person/);
  });
});
