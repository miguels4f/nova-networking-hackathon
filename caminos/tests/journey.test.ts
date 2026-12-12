// The guided journey after an intro request: mentor answer, meeting, feedback, community.
import { describe, expect, it } from "vitest";
import { emptyIntake, recordRequest, type SeekerFile } from "../src/interview";
import {
  JourneyError, addPost, answerRequest, communityFeed, feedbackScriptTurn, joinCommunity, markMet, markSwapped, mentorSlots,
  pendingSwaps, recordFeedback, recordTranscript, seekerView, templateAnalysis,
} from "../src/journey";
import { groundAdvice } from "../src/claude";
import { mentorToken, readMentorToken } from "../src/auth";

const req = (mentorId: string) => ({ mentorId, firstName: "Ana", destination: "Salud", question: "How did you start?", subject: "s", email: "Hello Ana\n\nHow did you start?\n\nBye" });
const base = (): SeekerFile => recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, req("R001"));

describe("mentor answer", () => {
  it("accepts with a time, and a declined request is never shown to the seeker", () => {
    const ok = answerRequest(base(), "R001", "accept", "Tue 15 Dec · 18:30 CET");
    expect(seekerView(ok)[0]).toMatchObject({ status: "accepted", slot: "Tue 15 Dec · 18:30 CET" });
    const no = answerRequest(base(), "R001", "decline");
    expect(seekerView(no)).toEqual([]);
    expect(pendingSwaps(no).map((r) => r.mentorId)).toEqual(["R001"]);
    expect(pendingSwaps(markSwapped(no, "R001"))).toEqual([]);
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

describe("mentor load across seekers", () => {
  it("counts open requests and remembers an opt-out", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { saveSeeker } = await import("../src/interview");
    const { mentorLoad } = await import("../src/store");
    const before = { dir: process.env.INTERVIEW_DIR, db: process.env.DATABASE_URL };
    process.env.INTERVIEW_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "caminos-load-"));
    delete process.env.DATABASE_URL;
    try {
      saveSeeker({ ...base(), id: "g-12345678" });
      saveSeeker(answerRequest(recordRequest({ id: "g-87654321", profile: emptyIntake(), sessions: [] }, req("R001")), "R001", "optout"));
      // Demo accounts are rehearsals: their requests and opt-outs never use up a mentor.
      saveSeeker(recordRequest({ id: "demo-11112222", profile: emptyIntake(), sessions: [] }, req("R001")));
      saveSeeker(answerRequest(recordRequest({ id: "demo-33334444", profile: emptyIntake(), sessions: [] }, req("R002")), "R002", "optout"));
      const load = await mentorLoad();
      expect(load.get("R001")).toEqual({ open: 1, optedOut: true });
      expect(load.get("R002")).toBeUndefined();
    } finally {
      if (before.dir === undefined) delete process.env.INTERVIEW_DIR;
      else process.env.INTERVIEW_DIR = before.dir;
      if (before.db !== undefined) process.env.DATABASE_URL = before.db;
    }
  });
});
