// The guided journey after an intro request: mentor answer, meeting, feedback, community.
import { describe, expect, it } from "vitest";
import { emptyIntake, recordRequest, statusOf, type SeekerFile } from "../src/interview";
import {
  JourneyError, addPost, answerRequest, communityFeed, feedbackScriptTurn, joinCommunity, markMet, markSwapped, mentorSlots,
  pendingSwaps, recordFeedback, recordTranscript, seekerView, syncFromPool, templateAnalysis, autoMet,
  mentorRoomView, mentorScriptTurn, recordAnalysis, recordMentorTurns, shareWithMentor, templateMentorCard, recordMentorCard,
  callHappened, checkJoinAnswer, JOIN_ASK_DAYS, markNotificationsRead, notificationsView, recordJoinAnswer, saveNotificationsRead, JOIN_ASK_AFTER_MIN, CALL_MIN, type Notification,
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

// ---- notifications: built from the seeker's own record, never from what the seeker may not know -------------------------

describe("notifications (the Routes section of the bell)", () => {
  const CALL = "2026-12-15T09:00:00+01:00"; // 08:00 UTC
  const START = Date.parse(CALL);
  const at = (ms: number) => new Date(START + ms);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const file = (...requests: Parameters<typeof recordRequest>[1][]): SeekerFile => requests.reduce((f, r) => recordRequest(f, r), { id: "g-12345678", profile: emptyIntake(), sessions: [] } as SeekerFile);
  const poolReq = (mentorId: string, over: Record<string, unknown> = {}) => ({ ...req(mentorId), firstName: "Lucía", via: "pool" as const, poolRequestId: `r_${mentorId}`, ...over });
  /** A pool request in the given state, as syncFromPool leaves it. */
  const inState = (f: SeekerFile, mentorId: string, patch: Record<string, unknown>): SeekerFile => ({ ...f, requests: f.requests!.map((r) => (r.mentorId === mentorId ? { ...r, ...patch } : r)) });
  const kinds = (ns: Notification[]) => ns.map((n) => n.kind);

  it("accepted: the mentor said yes, pick a time (stable id, the mentor's first name, newest data from the pool)", () => {
    const f = inState(file(poolReq("P1")), "P1", { status: "accepted", slots: ["2026-12-15T08:00:00.000Z"], answeredAt: "2026-12-12", at: "2026-12-12T09:30:00.000Z" });
    expect(notificationsView(f, at(-3 * DAY))).toEqual([
      { id: "r_P1:accepted", kind: "accepted", text: "Lucía accepted to talk with you. Pick a time.", at: "2026-12-12T09:30:00.000Z", read: false, requestId: "r_P1", mentorFirstName: "Lucía" },
    ]);
  });

  it("the accepted time is never midnight UTC (01:00 in Madrid) just because the pool only knows the day: the later of the request time and that day", () => {
    const base = inState(file(poolReq("P1")), "P1", { status: "accepted", slots: ["2026-12-15T08:00:00.000Z"] });
    const atOf = (patch: Record<string, unknown>) => notificationsView(inState(base, "P1", patch), at(-3 * DAY))[0].at;
    expect(atOf({ answeredAt: "2026-12-12", at: "2026-12-12T14:05:00.000Z" })).toBe("2026-12-12T14:05:00.000Z"); // answered the day it was sent: the request time, not 00:00
    expect(atOf({ answeredAt: "2026-12-13", at: "2026-12-12T14:05:00.000Z" })).toBe("2026-12-13T00:00:00.000Z"); // a later day: that day (the pool keeps no time of day)
    expect(atOf({ answeredAt: "2026-12-11", at: "2026-12-12T14:05:00.000Z" })).toBe("2026-12-12T14:05:00.000Z"); // never before the request
    expect(atOf({ answeredAt: undefined, at: "2026-12-12T14:05:00.000Z" })).toBe("2026-12-12T14:05:00.000Z");
    expect(atOf({ answeredAt: "2026-12-12T16:00:00.000Z", at: "2026-12-12T14:05:00.000Z" })).toBe("2026-12-12T16:00:00.000Z"); // a full instant is kept
  });

  it("scheduled, then upcoming within 24 h, then the confirmation of the mentor; times in Madrid", () => {
    const f = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL, scheduledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-14T09:00:00.000Z" });
    const early = notificationsView(inState(f, "P1", { mentorConfirmedAt: undefined }), at(-3 * DAY));
    expect(kinds(early)).toEqual(["scheduled"]);
    expect(early[0].text).toBe("Your chat with Lucía is booked for Tuesday 15 December, 09:00 (Madrid time).");
    const soon = notificationsView(f, at(-20 * HOUR));
    expect(kinds(soon).sort()).toEqual(["confirmed", "scheduled", "upcoming"]);
    const byKind = Object.fromEntries(soon.map((n) => [n.kind, n]));
    expect(byKind.upcoming.text).toBe("Coming up: your chat with Lucía at Tuesday 15 December, 09:00 (Madrid time).");
    expect(byKind.upcoming.at).toBe(new Date(START - DAY).toISOString());
    expect(byKind.confirmed.text).toBe("Lucía confirmed for Tuesday 15 December, 09:00 (Madrid time).");
    expect(notificationsView(f, at(-25 * HOUR)).some((n) => n.kind === "upcoming")).toBe(false); // more than 24 h away
  });

  it("no confirmation item until the mentor confirmed", () => {
    const f = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL, scheduledAt: "2026-12-12T10:00:00.000Z" });
    expect(kinds(notificationsView(f, at(-2 * HOUR)))).toEqual(expect.not.arrayContaining(["confirmed"]));
    expect(kinds(notificationsView(f, at(-2 * HOUR))).sort()).toEqual(["scheduled", "upcoming"]);
  });

  it("newest first", () => {
    const f = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL, scheduledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-14T09:00:00.000Z" });
    const list = notificationsView(f, at(-HOUR));
    expect(list.map((n) => n.at)).toEqual([...list.map((n) => n.at)].sort().reverse());
    expect(list[0].kind).toBe("confirmed"); // 14 Dec 09:00 is the newest of: booked 12 Dec, coming up 14 Dec 08:00, confirmed 14 Dec 09:00
  });

  it("cancelled by the mentor says so kindly for 14 days; one the seeker cancelled themselves says nothing", () => {
    const byMentor = inState(file(poolReq("P1")), "P1", { status: "cancelled", cancelledBy: "mentor", cancelledAt: "2026-12-13T10:00:00.000Z" });
    const [n] = notificationsView(byMentor, new Date("2026-12-14T00:00:00Z"));
    expect(n).toMatchObject({ kind: "cancelled", text: "Lucía can't make it to your chat. You can talk to someone else on your route.", requestId: "r_P1" });
    expect(notificationsView(byMentor, new Date("2027-01-01T00:00:00Z"))).toEqual([]);
    const bySeeker = inState(file(poolReq("P1")), "P1", { status: "cancelled", cancelledBy: "seeker", cancelledAt: "2026-12-13T10:00:00.000Z" });
    expect(notificationsView(bySeeker, new Date("2026-12-14T00:00:00Z"))).toEqual([]);
  });

  it("'Did <Name> join your chat?' comes only once the 30-minute slot is over, until answered, and for 7 days (a met call too)", () => {
    expect(JOIN_ASK_AFTER_MIN).toBe(CALL_MIN);
    expect(CALL_MIN).toBe(30);
    const sch = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL, scheduledAt: "2026-12-12T10:00:00.000Z" });
    expect(kinds(notificationsView(sch, at(5 * MIN)))).not.toContain("joined_question");
    expect(kinds(notificationsView(sch, at(29 * MIN)))).not.toContain("joined_question"); // the mentor may still be in the call
    const asked = notificationsView(sch, at(30 * MIN));
    expect(asked).toEqual([expect.objectContaining({ kind: "joined_question", text: "Did Lucía join your chat?", id: "r_P1:joined_question", at: at(30 * MIN).toISOString() })]);
    expect(kinds(asked)).toEqual(["joined_question"]); // the booking items are gone once the call started
    const met = inState(sch, "P1", { status: "met", meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] } });
    expect(kinds(notificationsView(met, at(2 * HOUR)))).toEqual(["joined_question"]);
    expect(notificationsView(met, at(8 * DAY))).toEqual([]);
    // answered: gone, whatever the answer was
    expect(notificationsView(recordJoinAnswer(met, "r_P1", true, at(HOUR)), at(2 * HOUR))).toEqual([]);
  });

  it("not asked when the seeker's record shows the call happened: meeting feedback or an analysis for it", () => {
    const sch = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL });
    const meeting = (m: Record<string, unknown>) => inState(sch, "P1", { status: "met", meeting: { metAt: at(30 * MIN).toISOString(), feedback: [], ...m } });
    const turns = [{ role: "seeker" as const, text: "It was great." }];
    expect(kinds(notificationsView(meeting({}), at(2 * HOUR)))).toEqual(["joined_question"]); // met, nothing said yet: still asked
    expect(notificationsView(meeting({ feedback: turns }), at(2 * HOUR))).toEqual([]);
    expect(notificationsView(meeting({ analysis: { targetRole: "x" } }), at(2 * HOUR))).toEqual([]);
    expect(checkJoinAnswer(meeting({}), "r_P1", at(2 * HOUR))).toEqual({ ok: true, answered: false });
    expect(checkJoinAnswer(meeting({ feedback: turns }), "r_P1", at(2 * HOUR))).toEqual({ ok: true, answered: true });
    expect(checkJoinAnswer(meeting({ analysis: { targetRole: "x" } }), "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: true });
  });

  it("the agent's own opening turn is not evidence that the call happened; a seeker turn, a finished feedback or an analysis is", () => {
    const sch = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL });
    const meeting = (m: Record<string, unknown>) => inState(sch, "P1", { status: "met", meeting: { metAt: at(30 * MIN).toISOString(), feedback: [], ...m } });
    const opening = [{ role: "agent" as const, text: "Your chat has ended. How did it go?" }];
    // only the agent spoke: still asked, and a 'no' is still recorded
    expect(kinds(notificationsView(meeting({ feedback: opening }), at(2 * HOUR)))).toEqual(["joined_question"]);
    expect(checkJoinAnswer(meeting({ feedback: opening }), "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: false });
    // a seeker turn, even after the agent's, shows it happened
    const said = [...opening, { role: "seeker" as const, text: "It was great." }];
    expect(notificationsView(meeting({ feedback: said }), at(2 * HOUR))).toEqual([]);
    expect(checkJoinAnswer(meeting({ feedback: said }), "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: true });
    // a finished feedback (feedbackDone) counts even when the turns are not on the file
    expect(notificationsView(meeting({ feedback: opening, feedbackDone: true }), at(2 * HOUR))).toEqual([]);
    expect(checkJoinAnswer(meeting({ feedbackDone: true }), "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: true });
  });

  it("a finished mentor-room feedback (mentorSide.feedbackDone) shows the call happened; an opened room or an unfinished chat does not", () => {
    const sch = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL });
    const met = (mentorSide?: Record<string, unknown>) => inState(sch, "P1", { status: "met", meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] }, ...(mentorSide ? { mentorSide } : {}) });
    const chat = [{ role: "agent" as const, text: "How did it go?" }, { role: "seeker" as const, text: "Good." }];
    for (const open of [undefined, { interview: [], feedback: [] }, { interview: [], interviewDone: true, feedback: chat }]) {
      expect(kinds(notificationsView(met(open), at(2 * HOUR)))).toEqual(["joined_question"]);
      expect(checkJoinAnswer(met(open), "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: false });
    }
    const done = met({ interview: [], feedback: chat, feedbackDone: true });
    expect(callHappened(done.requests![0])).toBe(true);
    expect(notificationsView(done, at(2 * HOUR))).toEqual([]);
    expect(checkJoinAnswer(done, "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: true });
    // the page gets only the flag, never what the mentor said
    expect(seekerView(done)[0].mentorSide).toEqual({ feedbackDone: true });
    expect(seekerView(met({ interview: [], feedback: chat }))[0].mentorSide).toEqual({ feedbackDone: false });
    expect(JSON.stringify(seekerView(done))).not.toContain("Good.");
  });

  it("the join question lasts 7 days from the call start: notification, checkJoinAnswer and the pool agree (a recent 'no' can still be taken back)", () => {
    expect(JOIN_ASK_DAYS).toBe(7);
    const met = inState(file(poolReq("P1")), "P1", { status: "met", scheduledFor: CALL, meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] } });
    expect(kinds(notificationsView(met, at(7 * DAY - 1)))).toEqual(["joined_question"]);
    expect(checkJoinAnswer(met, "r_P1", at(7 * DAY - 1), false)).toEqual({ ok: true, answered: false });
    expect(notificationsView(met, at(7 * DAY))).toEqual([]);
    expect(checkJoinAnswer(met, "r_P1", at(7 * DAY), false)).toEqual({ ok: false, reason: "too_late" });
    expect(checkJoinAnswer(met, "r_P1", at(7 * DAY), true)).toEqual({ ok: false, reason: "too_late" });
    expect(checkJoinAnswer(met, "r_P1", at(30 * DAY), false)).toEqual({ ok: false, reason: "too_late" });
    // a "no" said just before the window closed can be taken back for 24 hours
    const no = recordJoinAnswer(met, "r_P1", false, at(7 * DAY - HOUR));
    expect(checkJoinAnswer(no, "r_P1", at(7 * DAY + HOUR), true)).toEqual({ ok: true, answered: false });
  });

  it("a demo call (demo_ request id) never gets the join question", () => {
    const met = inState(file(poolReq("P1", { poolRequestId: "demo_P1" })), "P1", { status: "met", scheduledFor: CALL, meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] } });
    expect(notificationsView(met, at(2 * HOUR))).toEqual([]);
    const real = inState(file(poolReq("P1")), "P1", { status: "met", scheduledFor: CALL, meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] } });
    expect(kinds(notificationsView(real, at(2 * HOUR)))).toEqual(["joined_question"]);
  });

  it("after a 'no' the sheet keeps 'Actually, they joined' for 24 hours (always read, never a new toast); the answer is kept with its value", () => {
    const sch = inState(file(poolReq("P1")), "P1", { status: "met", scheduledFor: CALL, meeting: { metAt: at(30 * MIN).toISOString(), feedback: [] } });
    const said = at(HOUR);
    const no = recordJoinAnswer(sch, "r_P1", false, said);
    expect(no.joinAnswered).toEqual([{ requestId: "r_P1", joined: false, at: said.toISOString() }]);
    expect(notificationsView(no, at(2 * HOUR))).toEqual([
      { id: "r_P1:no_show_noted", kind: "no_show_noted", text: "You told us Lucía did not join.", at: said.toISOString(), read: true, requestId: "r_P1", mentorFirstName: "Lucía" },
    ]);
    expect(notificationsView(no, new Date(said.getTime() + 24 * HOUR))).toHaveLength(1);
    expect(notificationsView(no, new Date(said.getTime() + 24 * HOUR + 1))).toEqual([]); // the window is over
    expect(seekerView(no)[0].joinAnswer).toBe("no");
    expect(seekerView(sch)[0].joinAnswer).toBeNull();
    // taking it back: a yes within the day replaces the no, and the action goes away
    expect(checkJoinAnswer(no, "r_P1", at(2 * HOUR), true)).toEqual({ ok: true, answered: false });
    expect(checkJoinAnswer(no, "r_P1", at(2 * HOUR), false)).toEqual({ ok: true, answered: true }); // a second no is not a new answer
    expect(checkJoinAnswer(no, "r_P1", new Date(said.getTime() + 24 * HOUR + 1), true)).toEqual({ ok: true, answered: true }); // too late: the no stands
    const yes = recordJoinAnswer(no, "r_P1", true, at(2 * HOUR));
    expect(yes.joinAnswered).toEqual([{ requestId: "r_P1", joined: true, at: at(2 * HOUR).toISOString() }]);
    expect(notificationsView(yes, at(3 * HOUR))).toEqual([]);
    expect(seekerView(yes)[0].joinAnswer).toBe("yes");
    expect(checkJoinAnswer(yes, "r_P1", at(3 * HOUR), false)).toEqual({ ok: true, answered: true }); // a yes cannot become a no
    // an older file that kept only the request id counts as answered (a yes)
    const legacy = { ...sch, joinAnswered: ["r_P1"] };
    expect(notificationsView(legacy, at(2 * HOUR))).toEqual([]);
    expect(seekerView(legacy)[0].joinAnswer).toBe("yes");
  });

  it("read state lives in the seeker's file (notificationsRead): markNotificationsRead with ids or all, only for items that exist", () => {
    const f = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL, scheduledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-14T09:00:00.000Z" });
    const now = at(-HOUR);
    expect(notificationsView(f, now).every((n) => !n.read)).toBe(true);
    const one = markNotificationsRead(f, { ids: ["r_P1:scheduled", "r_P1:nope", "r_other:scheduled"] }, now);
    expect(one.notificationsRead).toEqual(["r_P1:scheduled"]);
    expect(Object.fromEntries(notificationsView(one, now).map((n) => [n.kind, n.read]))).toEqual({ scheduled: true, upcoming: false, confirmed: false });
    expect(markNotificationsRead(one, { ids: ["r_P1:scheduled"] }, now)).toBe(one); // nothing new: the same file
    const all = markNotificationsRead(one, { all: true }, now);
    expect(all.notificationsRead!.sort()).toEqual(["r_P1:confirmed", "r_P1:scheduled", "r_P1:upcoming"]);
    expect(notificationsView(all, now).every((n) => n.read)).toBe(true);
    expect(f.notificationsRead).toBeUndefined(); // the original is not changed
  });

  it("saveNotificationsRead merges onto a fresh read: no save when nothing changed, and marks saved earlier survive", async () => {
    let stored: SeekerFile = { ...file(poolReq("P1")), notificationsRead: ["a", "b"] };
    const saves: SeekerFile[] = [];
    const deps = { getSeeker: async () => stored, putSeeker: async (f: SeekerFile) => { saves.push(f); stored = f; } };
    // nothing new (the poll already saved these): no write at all
    expect((await saveNotificationsRead("g-12345678", ["b", "a"], deps)).notificationsRead).toEqual(["a", "b"]);
    expect(await saveNotificationsRead("g-12345678", [], deps)).toBe(stored);
    expect(saves).toEqual([]);
    // a new id is added to the FRESH set, not to the older copy the caller had: marks from an earlier save survive
    stored = { ...stored, notificationsRead: ["a", "b", "saved-meanwhile"] };
    const out = await saveNotificationsRead("g-12345678", ["b", "c"], deps);
    expect(out.notificationsRead).toEqual(["a", "b", "saved-meanwhile", "c"]);
    expect(saves).toHaveLength(1);
    expect(stored.notificationsRead).toEqual(["a", "b", "saved-meanwhile", "c"]);
    expect(stored.requests).toEqual(out.requests); // the rest of the fresh file is kept as it was
    // the list keeps the last 200
    stored = { ...stored, notificationsRead: Array.from({ length: 200 }, (_, i) => `old${i}`) };
    const big = await saveNotificationsRead("g-12345678", ["new"], deps);
    expect(big.notificationsRead).toHaveLength(200);
    expect(big.notificationsRead![0]).toBe("old1");
    expect(big.notificationsRead!.at(-1)).toBe("new");
    expect(saves).toHaveLength(2);
  });

  it("NEVER anything about a waiting, declined, expired or optout request, a legacy request or a request without a pool id, and never a count", () => {
    let f = file(
      poolReq("W1"), // waiting: still "sent" on the file
      poolReq("D1"), // a decline never reaches the file: it stays "sent" (syncFromPool); but even a stored "declined" must say nothing
      poolReq("O1"),
      poolReq("N1", { poolRequestId: undefined }), // a dry run: no pool request
      req("L1"), // legacy
    );
    f = inState(f, "D1", { status: "declined" });
    f = inState(f, "O1", { status: "optout" });
    f = inState(f, "L1", { status: "accepted", slot: "Tue 15 Dec · 18:30 CET" }); // a legacy accept has its own card, not a notification
    for (const now of [at(-3 * DAY), at(-HOUR), at(HOUR), at(10 * DAY)]) expect(notificationsView(f, now)).toEqual([]);
    expect(JSON.stringify(notificationsView(f, at(HOUR)))).not.toMatch(/waiting|declin|expir|reject|request/i);
    // next to a real one, only the real one shows, and nothing counts the others
    const g = inState(f, "W1", { status: "accepted", slots: ["2026-12-15T08:00:00.000Z"], answeredAt: "2026-12-12" });
    const list = notificationsView(g, at(-3 * DAY));
    expect(list.map((n) => n.requestId)).toEqual(["r_W1"]);
    expect(JSON.stringify(list)).not.toMatch(/\b[0-9]+ (requests?|people|mentors)\b|waiting|declin|expired/i);
  });

  it("syncFromPool copies the times the notifications need, and cancelling clears the confirmation", () => {
    const slots = ["2026-12-15T08:00:00.000Z"];
    const pool = file(poolReq("P1"));
    const sch = syncFromPool(pool, [{ requestId: "r_P1", slots, scheduledFor: CALL, meetingUrl: "https://app.test/reunion/tok", answeredAt: "2026-12-12", scheduledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-14T09:00:00.000Z" }]);
    expect(sch.requests![0]).toMatchObject({ status: "scheduled", answeredAt: "2026-12-12", scheduledAt: "2026-12-12T10:00:00.000Z", mentorConfirmedAt: "2026-12-14T09:00:00.000Z" });
    const gone = syncFromPool(sch, [{ requestId: "r_P1", slots, scheduledFor: CALL, meetingUrl: null, cancelledBy: "mentor", cancelledAt: "2026-12-14T12:00:00.000Z" }]);
    expect(gone.requests![0]).toMatchObject({ status: "cancelled", cancelledAt: "2026-12-14T12:00:00.000Z", mentorConfirmedAt: undefined });
    expect(kinds(notificationsView(gone, new Date("2026-12-14T13:00:00Z")))).toEqual(["cancelled"]);
    // an older sync without the new fields keeps what the file already has
    expect(syncFromPool(sch, [{ requestId: "r_P1", slots, scheduledFor: CALL, meetingUrl: null }]).requests![0]).toMatchObject({ scheduledAt: "2026-12-12T10:00:00.000Z" });
  });

  it("checkJoinAnswer: only the seeker's own booked pool call, only once its time has passed; the first answer stands", () => {
    const sch = inState(file(poolReq("P1")), "P1", { status: "scheduled", scheduledFor: CALL });
    expect(checkJoinAnswer(sch, "r_P1", at(-1))).toEqual({ ok: false, reason: "too_early" });
    expect(checkJoinAnswer(sch, "r_P1", at(0))).toEqual({ ok: false, reason: "too_early" }); // the call has just started
    expect(checkJoinAnswer(sch, "r_P1", at(30 * MIN - 1))).toEqual({ ok: false, reason: "too_early" }); // a no-show only once the slot is over
    expect(checkJoinAnswer(sch, "r_P1", at(30 * MIN))).toEqual({ ok: true, answered: false });
    expect(checkJoinAnswer(sch, "r_nope", at(HOUR))).toEqual({ ok: false, reason: "not_found" });
    expect(checkJoinAnswer(file(poolReq("P1")), "r_P1", at(HOUR))).toEqual({ ok: false, reason: "not_found" }); // not booked
    expect(checkJoinAnswer(inState(sch, "P1", { status: "cancelled", cancelledBy: "mentor", scheduledFor: undefined }), "r_P1", at(HOUR))).toEqual({ ok: false, reason: "not_found" });
    expect(checkJoinAnswer(inState(sch, "P1", { status: "declined" }), "r_P1", at(HOUR))).toEqual({ ok: false, reason: "not_found" });
    const answered = recordJoinAnswer(sch, "r_P1", true, at(HOUR));
    expect(answered.joinAnswered).toEqual([{ requestId: "r_P1", joined: true, at: at(HOUR).toISOString() }]);
    expect(checkJoinAnswer(answered, "r_P1", at(HOUR))).toEqual({ ok: true, answered: true });
    expect(recordJoinAnswer(answered, "r_P1", true, at(2 * HOUR))).toBe(answered);
  });
});

describe("demo mode: the mentor's yes and the booking, simulated", () => {
  const sent = (): SeekerFile => recordRequest({ id: "demo-12345678", profile: emptyIntake(), sessions: [] }, { ...req("P9"), via: "pool" });
  it("a waiting demo request is accepted with five times, then the seeker books one and can have the chat", async () => {
    const { demoAccept, demoSchedule } = await import("../src/journey");
    const acc = demoAccept(sent(), "P9", new Date("2026-12-13T10:00:00Z"));
    const v = seekerView(acc)[0];
    expect(v).toMatchObject({ status: "accepted", requestId: "demo_P9" });
    // as many as a real mentor may offer on their page
    expect(v.slots).toEqual(["2026-12-14T09:00:00.000Z", "2026-12-14T17:00:00.000Z", "2026-12-15T12:00:00.000Z", "2026-12-16T09:00:00.000Z", "2026-12-17T17:00:00.000Z"]);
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

describe("autoMet: the real app knows the chat took place", () => {
  const at = "2026-12-14T08:30:00.000Z";
  const scheduled = (): SeekerFile => ({ ...base(), requests: base().requests!.map((r) => ({ ...r, via: "pool" as const, poolRequestId: "r_1", status: "scheduled" as const, scheduledFor: at })) });
  it("leaves a call alone until its 30 minutes are over", () => {
    const f = scheduled();
    expect(autoMet(f, new Date("2026-12-14T08:59:00Z"))).toBe(f);
  });
  it("marks it met once the call is over, with no feedback yet", () => {
    const r = autoMet(scheduled(), new Date("2026-12-14T09:00:00Z")).requests![0];
    expect(r.status).toBe("met");
    expect(r.meeting).toEqual({ metAt: "2026-12-14T09:00:00.000Z", feedback: [] });
  });
  it("never touches a request that is not scheduled", () => {
    const f = base();
    expect(autoMet(f, new Date("2030-01-01T00:00:00Z"))).toBe(f);
  });
});

describe("the mentor room", () => {
  const accepted = (): SeekerFile => ({ ...base(), requests: base().requests!.map((r) => ({ ...r, status: "accepted" as const })) });
  const metFile = (): SeekerFile => markMet(accepted(), "R001", new Date("2026-12-14T10:00:00Z"));
  it("is closed to a request nobody accepted", () => {
    expect(() => mentorRoomView(base(), "R001")).toThrow(JourneyError);
  });
  it("the interview opens once accepted; the feedback only after the call", () => {
    const f = recordMentorTurns(accepted(), "R001", "interview", [{ role: "agent", text: "Hi" }, { role: "seeker", text: "I started in nursing" }], false);
    expect(mentorRoomView(f, "R001")).toMatchObject({ status: "accepted", interview: [{ text: "Hi" }, { text: "I started in nursing" }], interviewDone: false });
    expect(() => recordMentorTurns(accepted(), "R001", "feedback", [], false)).toThrow(JourneyError);
    expect(mentorRoomView(recordMentorTurns(metFile(), "R001", "feedback", [{ role: "seeker", text: "Great" }], true), "R001").feedbackDone).toBe(true);
  });
  it("shows the seeker's results only after they share them, and never their own notes", () => {
    const a = templateAnalysis(accepted().requests![0], "Clinical research", ["Nurse", "CRA"]);
    let f = recordAnalysis(recordFeedback(metFile(), "R001", [{ role: "seeker", text: "my private note" }], true), "R001", { ...a, nextSteps: ["Rewrite my CV"] });
    expect(mentorRoomView(f, "R001").outcome).toBeNull();
    f = shareWithMentor(f, "R001");
    const view = mentorRoomView(f, "R001");
    expect(view.outcome).toMatchObject({ nextSteps: ["Rewrite my CV"] });
    expect(JSON.stringify(view)).not.toContain("my private note");
    expect(mentorRoomView(shareWithMentor(f, "R001", false), "R001").outcome).toBeNull();
  });
  it("cannot share before the analysis", () => {
    expect(() => shareWithMentor(metFile(), "R001")).toThrow(JourneyError);
  });
  it("fixed questions close after the last answer, and the template card keeps their words", () => {
    expect(mentorScriptTurn("interview", []).done).toBe(false);
    const four = Array.from({ length: 4 }, (_, i) => [{ role: "agent" as const, text: "q" }, { role: "seeker" as const, text: `answer ${i}` }]).flat();
    expect(mentorScriptTurn("interview", four).done).toBe(true);
    const card = templateMentorCard({ interview: four, feedback: [] }, ["Nurse", "CRA"]);
    expect(card).toMatchObject({ path: "Nurse → CRA", turningPoints: ["answer 1", "answer 2"], helpsWith: ["answer 3"], by: "template" });
    expect(mentorRoomView(recordMentorCard(accepted(), "R001", card), "R001").card).toEqual(card);
  });
});
