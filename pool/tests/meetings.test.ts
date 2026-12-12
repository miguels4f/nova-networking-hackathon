// The call on top of main's booking flow: the mentor offers slots when accepting, the seeker approves one
// (requests.ts), and meetings.ts adds the call: Jitsi room, brief, feedback; the mentor's booked page (M2),
// the call inside Routes (/llamada, decision 672) and the after-call feedback (M3).
import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { all, get, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { requestLink } from "../src/links";
import { feedbackOpen, getMeeting, meetingLinks, readFeedback, recordFeedback, savePrep, seekerMeetings } from "../src/meetings";
import { cancelMeeting } from "../src/reminders";
import { acceptRequest, recordRequest, scheduleRequest, setRequestStatus } from "../src/requests";
import { optOut } from "../src/suppression";
import { handleMentor } from "../src/web";
import { dbDescribe, memdb, mentorRow } from "./helpers";

// POOL_NOW in tests is 2026-12-12 (a Saturday, midnight UTC). Monday 14 Dec is CET (+01:00).
const MON_9 = "2026-12-14T09:00:00+01:00";
const MON_10 = "2026-12-14T10:00:00+01:00";
const SAT = new Date("2026-12-12T00:00:00Z");

beforeEach(() => vi.stubEnv("PUBLIC_URL", "http://example.test"));
afterEach(() => vi.unstubAllEnvs());

async function mentor(db: Db): Promise<string> {
  await importRows(db, [mentorRow("Ana", { name: "Ana Perez" })]);
  return (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = 'Ana Perez'"))!.id;
}

/** An accepted request with two offered slots (main's flow), not yet scheduled. */
async function accepted(db: Db, seekerId = "g-1"): Promise<{ mentorId: string; requestId: string }> {
  const mentorId = await mentor(db);
  const requestId = await recordRequest(db, { seekerId, mentorId });
  await acceptRequest(db, requestId, [MON_9, MON_10]);
  return { mentorId, requestId };
}
const schedule = (db: Db, requestId: string, when = MON_9, seekerId = "g-1") => scheduleRequest(db, { requestId, seekerId, when });

describe("meetingLinks and readFeedback (no database)", () => {
  it("builds a Jitsi link and a 30-minute Google Calendar template in UTC", () => {
    const l = meetingLinks({ scheduledFor: MON_9, room: "Routes-abc" });
    expect(l.jitsi).toBe("https://meet.jit.si/Routes-abc");
    const u = new URL(l.calendar);
    expect(u.host).toBe("calendar.google.com");
    expect(u.searchParams.get("action")).toBe("TEMPLATE");
    expect(u.searchParams.get("dates")).toBe("20261214T080000Z/20261214T083000Z");
    expect(u.searchParams.get("location")).toBe(l.jitsi);
  });

  it("accepts a rating 1-5, one line and yes/no; refuses the rest", () => {
    expect(readFeedback({ rating: "4", learned: " una\nlínea ", secondTalk: "yes" })).toEqual({ rating: 4, learned: "una línea", secondTalk: true });
    expect(readFeedback({ rating: 5, secondTalk: false })).toEqual({ rating: 5, learned: "", secondTalk: false });
    for (const bad of [{ rating: 0, secondTalk: true }, { rating: 6, secondTalk: true }, { rating: 2.5, secondTalk: true }, { rating: 3 }, { rating: 3, secondTalk: true, learned: "x".repeat(201) }])
      expect(() => readFeedback(bad)).toThrow("bad_feedback");
  });

  it("feedback opens at the call time, or at once with POOL_FEEDBACK_EARLY=1", () => {
    expect(feedbackOpen({ scheduledFor: MON_9 }, SAT)).toBe(false);
    expect(feedbackOpen({ scheduledFor: MON_9 }, new Date("2026-12-14T08:00:00Z"))).toBe(true);
    vi.stubEnv("POOL_FEEDBACK_EARLY", "1");
    expect(feedbackOpen({ scheduledFor: MON_9 }, SAT)).toBe(true);
  });
});

dbDescribe("meetings", () => {
  it("the call exists once the seeker approved a slot: one row, one room, one event", async () => {
    const db = await memdb();
    const mentorId = await mentor(db);
    const open = await recordRequest(db, { seekerId: "g-1", mentorId });
    expect(await getMeeting(db, open)).toBeNull(); // not accepted
    await acceptRequest(db, open, [MON_9, MON_10]);
    expect(await getMeeting(db, open)).toBeNull(); // accepted, no slot approved yet
    await schedule(db, open, MON_10);
    const m = (await getMeeting(db, open))!;
    expect(m).toMatchObject({ requestId: open, seekerId: "g-1", mentorId, scheduledFor: MON_10, prep: null, seekerFeedback: null });
    expect(m.room).toMatch(/^Routes-[0-9a-f]{16}$/);
    expect((await getMeeting(db, open))!.room).toBe(m.room); // the same call on every read
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'meeting_booked'")).toHaveLength(1);
  });

  it("the seeker sees only accepted requests, with the offered slots until one is approved", async () => {
    const db = await memdb();
    const { mentorId, requestId } = await accepted(db);
    // The mentor's cap stops recordRequest: the other requests go in directly.
    const add = (id: string, seeker: string, status: string) => run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES (?, ?, ?, ?, '2026-12-12')", id, seeker, mentorId, status);
    await add("r_declined", "g-1", "declined");
    await add("r_open", "g-1", "sent");
    await add("r_expired", "g-1", "expired");
    await add("r_other", "g-2", "sent");
    let list = await seekerMeetings(db, "g-1", SAT);
    expect(list).toEqual([{ requestId, mentorId, slots: [MON_9, MON_10], meeting: null }]);
    await schedule(db, requestId);
    list = await seekerMeetings(db, "g-1", SAT);
    expect(list[0].meeting?.scheduledFor).toBe(MON_9);
    expect(await seekerMeetings(db, "g-2", SAT)).toEqual([]);
    await optOut(db, { personId: mentorId }, "manual"); // the mentor opted out after accepting: the card goes
    expect(await seekerMeetings(db, "g-1", SAT)).toEqual([]);
  });

  it("a cancelled call is gone: not listed, not opened, no brief and no feedback (all as for a missing call)", async () => {
    const db = await memdb();
    const { requestId } = await accepted(db);
    await schedule(db, requestId);
    expect((await getMeeting(db, requestId))?.scheduledFor).toBe(MON_9); // the row exists
    expect((await seekerMeetings(db, "g-1", SAT)).map((m) => m.requestId)).toEqual([requestId]);
    expect((await cancelMeeting(db, requestId, "mentor", SAT)).cancelled).toBe(true);
    expect(await seekerMeetings(db, "g-1", SAT)).toEqual([]);
    expect(await getMeeting(db, requestId)).toBeNull();
    const after = new Date("2026-12-14T09:00:00Z");
    await expect(recordFeedback(db, requestId, "seeker", { rating: 5, learned: "", secondTalk: true }, after)).rejects.toThrow("not_booked");
    await expect(recordFeedback(db, requestId, "mentor", { rating: 5, learned: "", secondTalk: true }, after)).rejects.toThrow("not_booked");
    expect(await all(db, "SELECT type FROM pool_event WHERE type IN ('feedback', 'meeting_held')")).toEqual([]);
  });

  it("a call cancelled before anyone opened it is never created", async () => {
    const db = await memdb();
    const { requestId } = await accepted(db);
    await schedule(db, requestId);
    await cancelMeeting(db, requestId, "seeker", SAT);
    expect(await getMeeting(db, requestId)).toBeNull();
    expect(await all(db, "SELECT request_id FROM pool_meeting")).toEqual([]);
  });

  it("keeps the first brief", async () => {
    const db = await memdb();
    const { requestId } = await accepted(db);
    await schedule(db, requestId);
    await getMeeting(db, requestId);
    const first = { about: "a", questions: ["1", "2", "3"], by: "template" as const };
    expect(await savePrep(db, requestId, first)).toEqual(first);
    expect(await savePrep(db, requestId, { ...first, about: "b" })).toEqual(first);
  });

  it("feedback: not before the call, once per side, the first one records the meeting held; events carry no text", async () => {
    const db = await memdb();
    const { mentorId, requestId } = await accepted(db);
    await expect(recordFeedback(db, requestId, "seeker", { rating: 5, learned: "x", secondTalk: true }, SAT)).rejects.toThrow("not_booked");
    await schedule(db, requestId);
    await getMeeting(db, requestId);
    await expect(recordFeedback(db, requestId, "seeker", { rating: 5, learned: "x", secondTalk: true }, SAT)).rejects.toThrow("too_early");
    const after = new Date("2026-12-14T09:00:00Z");
    await recordFeedback(db, requestId, "seeker", { rating: 5, learned: "Tener una demo propia", secondTalk: true }, after);
    await expect(recordFeedback(db, requestId, "seeker", { rating: 1, learned: "", secondTalk: false }, after)).rejects.toThrow("already_given");
    await recordFeedback(db, requestId, "mentor", { rating: 4, learned: "", secondTalk: true }, after);
    const m = (await getMeeting(db, requestId))!;
    expect(m.seekerFeedback).toMatchObject({ rating: 5, learned: "Tener una demo propia", secondTalk: true });
    expect(m.mentorFeedback).toMatchObject({ rating: 4, secondTalk: true });
    expect(await all(db, "SELECT person_id FROM pool_event WHERE type = 'meeting_held'")).toEqual([{ person_id: mentorId }]);
    const events = await all<{ data: string }>(db, "SELECT data FROM pool_event WHERE type = 'feedback'");
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.data).join()).not.toContain("demo propia");
  });
});

// ---------------------------------------------------------------------------------------------
// The mentor's pages after accepting

type Reply = { status: number; headers: Record<string, string>; body: string };

async function hit(db: Db, method: string, url: string, body = ""): Promise<Reply> {
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url, headers: { "content-type": "application/x-www-form-urlencoded" } }) as unknown as http.IncomingMessage;
  const out: Reply = { status: 0, headers: {}, body: "" };
  const res = {
    headersSent: false,
    writeHead(status: number, headers: Record<string, string>) {
      out.status = status;
      out.headers = headers;
      res.headersSent = true;
    },
    end(b?: string) {
      out.body = b ?? "";
    },
  };
  await handleMentor(req, res as unknown as http.ServerResponse, db);
  return out;
}

dbDescribe("mentor pages: booked chat, call and feedback", () => {
  it("accept with slots -> thanks -> the seeker approves -> booked page (Join, Calendar) -> call -> feedback -> thanks", async () => {
    const db = await memdb();
    const mentorId = await mentor(db);
    const requestId = await recordRequest(db, { seekerId: "g-1", mentorId });
    const link = new URL(await requestLink(db, requestId, "accept"));
    const base = link.pathname;

    const ask = await hit(db, "GET", link.pathname + link.search);
    expect(ask.body).toContain(`name="slot" value="${MON_9}"`); // main's flow: the mentor ticks slots
    expect(ask.body).not.toContain(`action="${base}/book"`); // our M1 (the mentor picks one hour) is gone
    const thanks = await hit(db, "POST", `${base}/answer`, `a=accept&slot=${encodeURIComponent(MON_9)}&slot=${encodeURIComponent(MON_10)}`);
    expect(thanks.body).toContain("When this person picks one of your times");
    expect((await hit(db, "GET", `${base}/llamada`)).headers.location).toBe(`${base}?a=accept`); // no time yet: no call
    expect((await hit(db, "GET", link.pathname + link.search)).body).toContain("You had already accepted this request.");

    await schedule(db, requestId, MON_10);
    const page = await hit(db, "GET", link.pathname + link.search);
    expect(page.body).toContain("Your chat is booked");
    expect(page.body).toContain("Monday 14 December, 10:00");
    // Decision 672: the call opens inside Routes, on /llamada, with Jitsi embedded (no prejoin screen).
    expect(page.body).toContain(`<a class="button" href="${base}/llamada">Join the call</a>`);
    expect(page.body).toContain(`<a class="button secondary" href="https://calendar.google.com/calendar/render?action=TEMPLATE`);
    const live = await hit(db, "GET", `${base}/llamada`);
    expect(live.status).toBe(200);
    expect(live.body).toContain("https://meet.jit.si/external_api.js");
    expect(live.body).toMatch(/"room":"Routes-[0-9a-f]{16}"/);
    expect(live.body).toContain("prejoinConfig:{enabled:false}");
    expect(live.body).toContain(`"back":"${base}?a=accept"`);
    expect(live.body).toContain("Leave the call");
    expect(live.headers["content-security-policy"]).toContain("frame-src https://meet.jit.si");
    expect(page.body).not.toContain("We have talked"); // before the call
    expect((await hit(db, "GET", `${base}/feedback`)).headers.location).toBe(`${base}?a=accept`);

    vi.stubEnv("POOL_FEEDBACK_EARLY", "1");
    const open = (await hit(db, "GET", link.pathname + link.search)).body;
    expect(open).toContain(`href="${base}/feedback">We have talked</a>`);
    expect(open).not.toContain(`action="${base}/feedback"`); // the form is never under the booking
    const form = await hit(db, "GET", `${base}/feedback`);
    expect(form.body).toContain(`action="${base}/feedback"`);
    expect((await hit(db, "POST", `${base}/feedback`, "rating=9&secondTalk=yes")).headers.location).toBe(`${base}/feedback?m=feedback_invalid`);
    expect((await hit(db, "GET", `${base}/feedback?m=feedback_invalid`)).body).toContain("Choose a rating from 1 to 5");
    expect((await hit(db, "POST", `${base}/feedback`, "rating=4&learned=Bien&secondTalk=no")).headers.location).toBe(`${base}/feedback`);
    const done = await hit(db, "GET", `${base}/feedback`);
    expect(done.body).toContain("Thank you for telling us");
    expect(done.body).not.toContain(`action="${base}/feedback"`);
    const after = (await hit(db, "GET", link.pathname + link.search)).body;
    expect(after).toContain("Thank you for telling us");
    expect(after).not.toContain("We have talked");
    expect((await getMeeting(db, requestId))!.mentorFeedback).toMatchObject({ rating: 4, learned: "Bien", secondTalk: false });
  });

  it("a declined request or an opted-out mentor gets no call and no feedback", async () => {
    const db = await memdb();
    const mentorId = await mentor(db);
    const r = await recordRequest(db, { seekerId: "g-1", mentorId });
    const base = new URL(await requestLink(db, r, "accept")).pathname;
    await setRequestStatus(db, r, "declined");
    expect((await hit(db, "GET", `${base}/feedback`)).headers.location).toBe(`${base}?a=accept&m=unavailable`);
    expect((await hit(db, "GET", `${base}/llamada`)).headers.location).toBe(`${base}?a=accept&m=unavailable`);
    expect(await getMeeting(db, r)).toBeNull();
    await setRequestStatus(db, r, "accepted");
    await optOut(db, { personId: mentorId }, "manual");
    expect((await hit(db, "GET", `${base}/llamada`)).body).toContain("We will not write to you or call you again.");
    expect((await hit(db, "POST", `${base}/book`, `when=${encodeURIComponent(MON_9)}`)).status).toBe(404); // M1 is gone
  });
});
