// The guided journey after an intro request: mentor answer, meeting, feedback, community.
import { describe, expect, it } from "vitest";
import { emptyIntake, recordRequest, statusOf, type SeekerFile } from "../src/interview";
import {
  JourneyError, addPost, answerRequest, communityFeed, feedbackScriptTurn, joinCommunity, markMet, markSwapped, mentorSlots,
  pendingSwaps, recordFeedback, recordTranscript, seekerView, syncFromPool, templateAnalysis,
} from "../src/journey";
import { groundAdvice } from "../src/claude";
import { mentorToken, readMentorToken } from "../src/auth";

const req = (mentorId: string) => ({ mentorId, firstName: "Ana", destination: "Salud", question: "How did you start?", subject: "s", email: "Hello Ana\n\nHow did you start?\n\nBye" });
const base = (): SeekerFile => recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, req("R001"));

describe("mentor answer (legacy requests only)", () => {
  it("accepts with a time; a decline is never shown to the seeker and nobody is swapped in", () => {
    const ok = answerRequest(base(), "R001", "accept", "Tue 15 Dec · 18:30 CET");
    expect(seekerView(ok)[0]).toMatchObject({ status: "accepted", slot: "Tue 15 Dec · 18:30 CET", via: "legacy" });
    for (const answer of ["decline", "optout"] as const) {
      const no = answerRequest(base(), "R001", answer);
      expect(seekerView(no)).toHaveLength(1);
      expect(seekerView(no)[0].status).toBe("sent"); // looks like a request still waiting
      expect(statusOf(no.requests![0])).toBe("sent");
      expect(JSON.stringify(seekerView(no))).not.toMatch(/declined|optout/);
      expect(pendingSwaps(no)).toEqual([]);
      expect(markSwapped(no, "R001")).toBe(no); // a no-op
    }
  });
  it("refuses a pool request: the mentor answers it on the pool's pages only", () => {
    const f = recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, { ...req("P1"), via: "pool", poolRequestId: "r_1" });
    expect(() => answerRequest(f, "P1", "accept", "Tue")).toThrow(JourneyError);
    expect(() => answerRequest(f, "P1", "decline")).toThrow(JourneyError);
  });
  it("answers only once, and accepting needs a time", () => {
    expect(() => answerRequest(base(), "R001", "accept")).toThrow(JourneyError);
    const ok = answerRequest(base(), "R001", "accept", "Tue");
    expect(() => answerRequest(ok, "R001", "decline")).toThrow(JourneyError);
    expect(() => recordRequest(ok, req("R001"))).toThrow(RangeError);
  });
  it("offers three weekday times", () => {
    const s = mentorSlots(new Date("2026-12-12T12:00:00Z")); // a Saturday
    expect(s).toHaveLength(3);
    expect(s[0]).toMatch(/^Mon/);
  });
  it("signs mentor links and rejects tampered ones", () => {
    const t = mentorToken("demo-12345678", "R001");
    expect(readMentorToken(t)).toEqual({ seekerId: "demo-12345678", mentorId: "R001" });
    expect(readMentorToken(t.replace("R001", "R002"))).toBeNull();
    expect(readMentorToken("demo-12345678.R001.x")).toBeNull();
  });
});

describe("meeting and feedback", () => {
  const metFile = () => markMet(answerRequest(base(), "R001", "accept", "Tue"), "R001");
  it("needs a booked chat before the meeting, then keeps feedback and transcript", () => {
    expect(() => markMet(base(), "R001")).toThrow(JourneyError);
    let f = metFile();
    f = recordFeedback(f, "R001", [{ role: "agent", text: "How did it go?" }, { role: "seeker", text: "Great" }], false);
    f = recordTranscript(f, "R001", "  Ana: start with one CV line  ");
    expect(f.requests![0].meeting).toMatchObject({ transcript: "Ana: start with one CV line", feedbackDone: false });
    expect(() => recordTranscript(f, "R001", " ")).toThrow(JourneyError);
  });
  it("asks four fixed questions without Claude, then closes", () => {
    const h: { role: "agent" | "seeker"; text: string }[] = [];
    for (let i = 0; i < 4; i++) {
      const t = feedbackScriptTurn(h, "Ana");
      expect(t.done).toBe(false);
      h.push({ role: "agent", text: t.reply }, { role: "seeker", text: `answer ${i}` });
    }
    expect(feedbackScriptTurn(h, "Ana").done).toBe(true);
    const r = { ...metFile().requests![0], meeting: { metAt: "", feedback: h } };
    const a = templateAnalysis(r, "Data", ["Nurse", "Data analyst (freelance)"]);
    expect(a).toMatchObject({ targetRole: "Data analyst", nextSteps: ["answer 3"], by: "template" });
    expect(templateAnalysis(r, "Data", []).targetRole).toBe("Data");
    expect(a.advice[0].quote).toBe("answer 2");
  });
  it("keeps only advice quoted from its source", () => {
    const out = groundAdvice(
      { advice: [
        { text: "a", from: "transcript", quote: "start with one CV line" },
        { text: "b", from: "transcript", quote: "invented line" },
        { text: "c", from: "feedback", quote: "Great, really useful" },
      ] },
      { feedback: [{ role: "seeker", text: "Great, really useful!" }], transcript: "Ana: Start with one CV line." },
    );
    expect(out.advice.map((x) => x.text)).toEqual(["a", "c"]);
  });
});

describe("community", () => {
  it("joins by job title, posts, and shows one feed per title", () => {
    let me = joinCommunity(base(), "  Clinical  Research Associate ", "Paula Gómez");
    expect(me.community!.name).toBe("Clinical Research Associate");
    expect(() => addPost(base(), "tip", "x")).toThrow(JourneyError);
    me = addPost(me, "tip", "Turn one shift into a CV line.");
    const other = addPost(joinCommunity({ id: "g-123456789", profile: emptyIntake(), sessions: [] }, "clinical research associate", "Luis"), "progress", "Got an interview!");
    const stranger = addPost(joinCommunity({ id: "g-987654321", profile: emptyIntake(), sessions: [] }, "Data Analyst", "Eva"), "tip", "SQL first");
    const feed = communityFeed([me, other, stranger], "Clinical Research Associate", me.id);
    expect(feed.members).toBe(2);
    expect(feed.posts.map((p) => [p.author, p.mine])).toEqual(expect.arrayContaining([["Paula", true], ["Luis", false]]));
    expect(feed.posts).toHaveLength(2);
  });
});

describe("pool requests on the seeker's record", () => {
  const pool = (): SeekerFile => recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, { ...req("P1"), via: "pool", poolRequestId: "r_1" });
  it("waiting while the pool reports nothing (sent, declined and expired all look the same)", () => {
    const f = syncFromPool(pool(), [{ requestId: "r_other", slots: [], scheduledFor: null, meetingUrl: null }]);
    expect(seekerView(f)[0]).toMatchObject({ status: "sent", via: "pool", requestId: "r_1", slots: [], scheduledFor: null, meetingUrl: null });
    expect(() => markMet(f, "P1")).toThrow(JourneyError);
  });
  it("accepted with the mentor's slots, then scheduled with the time and the meeting link, then met", () => {
    const slots = ["2026-12-14T08:00:00.000Z", "2026-12-14T08:30:00.000Z"];
    const acc = syncFromPool(pool(), [{ requestId: "r_1", slots, scheduledFor: null, meetingUrl: null }]);
    expect(seekerView(acc)[0]).toMatchObject({ status: "accepted", slots, scheduledFor: null });
    expect(() => markMet(acc, "P1")).toThrow(JourneyError); // no approved slot yet
    const sch = syncFromPool(acc, [{ requestId: "r_1", slots, scheduledFor: slots[1], meetingUrl: "https://app.test/reunion/tok" }]);
    expect(seekerView(sch)[0]).toMatchObject({ status: "scheduled", slots: [], scheduledFor: slots[1], meetingUrl: "https://app.test/reunion/tok", slot: "Monday 14 December, 09:30 (Madrid time)" });
    const met = markMet(sch, "P1");
    expect(seekerView(met)[0].status).toBe("met");
    expect(syncFromPool(met, [{ requestId: "r_1", slots, scheduledFor: slots[1], meetingUrl: "x" }]).requests![0].status).toBe("met");
  });
  it("a cancelled call stays visible with who cancelled it and nothing else (no time, no slots, no link), and cannot be marked as met", () => {
    const slots = ["2026-12-14T08:00:00.000Z"];
    const sch = syncFromPool(pool(), [{ requestId: "r_1", slots, scheduledFor: slots[0], meetingUrl: "https://app.test/reunion/tok" }]);
    for (const by of ["mentor", "seeker"] as const) {
      const f = syncFromPool(sch, [{ requestId: "r_1", slots, scheduledFor: slots[0], meetingUrl: null, cancelledBy: by }]);
      expect(seekerView(f)[0]).toMatchObject({ status: "cancelled", cancelledBy: by, slots: [], scheduledFor: null, meetingUrl: null, slot: undefined });
      expect(() => markMet(f, "P1")).toThrow(JourneyError);
    }
    // A call already met keeps its own state.
    const met = markMet(sch, "P1");
    expect(syncFromPool(met, [{ requestId: "r_1", slots, scheduledFor: slots[0], meetingUrl: null, cancelledBy: "mentor" }]).requests![0].status).toBe("met");
  });
  it("a pool request has no open cap on the seeker's file (the pool's caps decide)", () => {
    let f: SeekerFile = { id: "demo-12345678", profile: emptyIntake(), sessions: [] };
    for (let i = 0; i < 8; i++) f = recordRequest(f, { ...req(`P${i}`), via: "pool" });
    expect(f.requests).toHaveLength(8);
    expect(() => recordRequest(f, req("L1"))).not.toThrow(); // legacy cap counts legacy requests only
  });
});

describe("demo mode: the mentor's yes and the booking, simulated", () => {
  const sent = (): SeekerFile => recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, { ...req("P9"), via: "pool" });
  it("a waiting demo request is accepted with three times, then the seeker books one and can have the chat", async () => {
    const { demoAccept, demoSchedule } = await import("../src/journey");
    const acc = demoAccept(sent(), "P9", new Date("2026-12-13T10:00:00Z"));
    const v = seekerView(acc)[0];
    expect(v).toMatchObject({ status: "accepted", requestId: "demo_P9" });
    expect(v.slots).toEqual(["2026-12-14T09:00:00.000Z", "2026-12-14T17:00:00.000Z", "2026-12-15T12:00:00.000Z"]);
    expect(demoSchedule(acc, "demo_P9", "2026-12-20T09:00:00.000Z")).toEqual({ ok: false, reason: "bad_slot" });
    const out = demoSchedule(acc, "demo_P9", v.slots[1]);
    if (!out.ok) throw new Error("not booked");
    expect(seekerView(out.f)[0]).toMatchObject({ status: "scheduled", scheduledFor: "2026-12-14T17:00:00.000Z" });
    expect(seekerView(markMet(out.f, "P9"))[0].status).toBe("met");
  });
  it("leaves a real pool request alone", async () => {
    const { demoAccept } = await import("../src/journey");
    const real = recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, { ...req("P8"), via: "pool", poolRequestId: "r_1" });
    expect(seekerView(demoAccept(real, "P8"))[0].status).toBe("sent");
  });
});
