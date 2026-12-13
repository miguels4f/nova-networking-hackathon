// The meeting point of an in-app call (src/call.ts) and the link that opens it (src/auth.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { callToken, mentorToken, readCallToken, readMentorToken } from "../src/auth";
import { addCallLine, callTranscript, endCall, forgetCalls, HERE_MS, joinCall, pollCall, sendCall } from "../src/call";

const K = "demo-1.R022";
beforeEach(() => forgetCalls());

describe("call link", () => {
  it("names the two people and opens nothing else", () => {
    const t = callToken("demo-12345678", "R022");
    expect(readCallToken(t)).toEqual({ seekerId: "demo-12345678", mentorId: "R022" });
    expect(readMentorToken(t)).toBeNull(); // a call link is not a mentor-room link
    expect(readCallToken(mentorToken("demo-12345678", "R022"))).toBeNull(); // nor the other way round
    expect(readCallToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(readCallToken(42)).toBeNull();
  });
});

describe("call room", () => {
  it("passes what one side leaves to the other, once both are here", () => {
    joinCall(K, "seeker", "seek01", 1000);
    expect(pollCall(K, "seeker", "seek01", 0, 1100)).toMatchObject({ state: "on", peer: false, peerSid: null, msgs: [] });
    joinCall(K, "mentor", "ment01", 2000);
    expect(pollCall(K, "seeker", "seek01", 0, 2100)).toMatchObject({ peer: true, peerSid: "ment01" });
    expect(sendCall(K, "seeker", "seek01", { kind: "offer" })).toBe(true);
    const got = pollCall(K, "mentor", "ment01", 0, 2200);
    expect(got).toMatchObject({ state: "on", peer: true, msgs: [{ n: 1, data: { kind: "offer" } }] });
    expect(pollCall(K, "mentor", "ment01", 1, 2300)).toMatchObject({ msgs: [] }); // not handed twice
    expect(pollCall(K, "seeker", "seek01", 0, 2300)).toMatchObject({ msgs: [] }); // nor back to who left it
  });

  it("a side that stops asking is no longer here", () => {
    joinCall(K, "seeker", "seek01", 0);
    joinCall(K, "mentor", "ment01", 0);
    expect(pollCall(K, "seeker", "seek01", 0, HERE_MS + 1)).toMatchObject({ peer: false, peerSid: "ment01" });
  });

  it("a page opened anew takes its side's place and both connect from scratch", () => {
    joinCall(K, "seeker", "seek01", 0);
    joinCall(K, "mentor", "ment01", 0);
    sendCall(K, "seeker", "seek01", { kind: "offer" });
    joinCall(K, "mentor", "ment02", 100); // the mentor reloads
    expect(pollCall(K, "mentor", "ment01", 0, 200)).toEqual({ state: "replaced" });
    expect(pollCall(K, "mentor", "ment02", 0, 200)).toMatchObject({ state: "on", msgs: [] }); // the old offer is gone
    expect(pollCall(K, "seeker", "seek01", 0, 200)).toMatchObject({ peerSid: "ment02" });
    expect(sendCall(K, "mentor", "ment01", { kind: "answer" })).toBe(false);
  });

  it("asks a page to join again when the server no longer has the call", () => {
    expect(pollCall(K, "seeker", "seek01", 0)).toEqual({ state: "rejoin" });
  });

  it("keeps what was said only while both are in the call, and ends once", () => {
    joinCall(K, "seeker", "seek01", 0);
    expect(addCallLine(K, "seeker", "seek01", "Talking to myself.", 10)).toBe(false); // nobody there yet
    joinCall(K, "mentor", "ment01", 20);
    pollCall(K, "seeker", "seek01", 0, 30);
    expect(addCallLine(K, "mentor", "ment01", "  I moved   from data science to CTO. ", 40)).toBe(true);
    expect(addCallLine(K, "seeker", "seek01", "How long did it take?", 50)).toBe(true);
    expect(addCallLine(K, "seeker", "seek01", "And what would you repeat?", 60)).toBe(true);
    const first = endCall(K, 70);
    expect(first).toMatchObject({ first: true, together: true });
    expect(callTranscript(first.lines, { seeker: "Ana", mentor: "Diego" }, 60000)).toBe(
      "Diego: I moved from data science to CTO.\nAna: How long did it take? And what would you repeat?",
    );
    expect(endCall(K, 80).first).toBe(false); // the other side hanging up does not save it again
    expect(pollCall(K, "mentor", "ment01", 0, 90)).toMatchObject({ ended: true, peer: false });
    expect(addCallLine(K, "mentor", "ment01", "Too late.", 95)).toBe(false);
    joinCall(K, "seeker", "seek02", 100); // calling again starts a new call
    expect(endCall(K, 110)).toMatchObject({ first: true, together: false, lines: [] });
  });

  it("a call that never had both sides did not happen", () => {
    joinCall(K, "seeker", "seek01", 0);
    pollCall(K, "seeker", "seek01", 0, 100);
    expect(endCall(K, 200)).toMatchObject({ first: true, together: false });
  });

  it("a very long transcript keeps its end, from a whole turn", () => {
    const lines = Array.from({ length: 50 }, (_, i) => ({ side: (i % 2 ? "mentor" : "seeker") as "mentor" | "seeker", text: `line ${i} ` + "x".repeat(40), at: i }));
    const text = callTranscript(lines, { seeker: "Ana", mentor: "Diego" }, 300);
    expect(text.length).toBeLessThanOrEqual(300);
    expect(text).toMatch(/^(Ana|Diego): line \d+/);
    expect(text.endsWith("line 49 " + "x".repeat(40))).toBe(true);
  });
});
