import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { all, get, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { requestLink } from "../src/links";
import { bookMeeting, feedbackOpen, getMeeting, meetingLinks, readFeedback, recordFeedback, savePrep, seekerMeetings } from "../src/meetings";
import { recordRequest, setRequestStatus } from "../src/requests";
import { optOut } from "../src/suppression";
import { handleMentor } from "../src/web";
import { dbDescribe, memdb, mentorRow } from "./helpers";

// POOL_NOW in tests is 2026-12-12 (a Saturday, midnight UTC). Monday 14 Dec is CET (+01:00).
const MON_9 = "2026-12-14T09:00:00+01:00";
const SAT = new Date("2026-12-12T00:00:00Z");

beforeEach(() => vi.stubEnv("PUBLIC_URL", "http://example.test"));
afterEach(() => vi.unstubAllEnvs());

async function mentor(db: Db): Promise<string> {
  await importRows(db, [mentorRow("Ana", { name: "Ana Perez" })]);
  return (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = 'Ana Perez'"))!.id;
}

async function accepted(db: Db, seekerId = "g-1"): Promise<{ mentorId: string; requestId: string }> {
  const mentorId = await mentor(db);
  const requestId = await recordRequest(db, { seekerId, mentorId });
  await setRequestStatus(db, requestId, "accepted");
  return { mentorId, requestId };
}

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
  it("books a call only for an accepted request, once, at a valid slot", async () => {
    const db = await memdb();
    const mentorId = await mentor(db);
    const open = await recordRequest(db, { seekerId: "g-1", mentorId });
    await expect(bookMeeting(db, open, MON_9, SAT)).rejects.toThrow("not_accepted");
    await setRequestStatus(db, open, "accepted");
    await expect(bookMeeting(db, open, "2026-12-14T22:00:00+01:00", SAT)).rejects.toThrow("outside_window");
    const m = await bookMeeting(db, open, MON_9, SAT);
    expect(m).toMatchObject({ requestId: open, seekerId: "g-1", mentorId, scheduledFor: MON_9, prep: null, seekerFeedback: null });
    expect(m.room).toMatch(/^Routes-[0-9a-f]{16}$/);
    await expect(bookMeeting(db, open, MON_9, SAT)).rejects.toThrow("already_booked");
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'meeting_booked'")).toHaveLength(1);
  });

  it("the seeker sees only accepted requests, never declined or open ones", async () => {
    const db = await memdb();
    const { mentorId, requestId } = await accepted(db);
    // The mentor's cap stops recordRequest: the other requests go in directly.
    const add = (id: string, seeker: string, status: string) => run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES (?, ?, ?, ?, '2026-12-12')", id, seeker, mentorId, status);
    await add("r_declined", "g-1", "declined");
    await add("r_open", "g-1", "sent");
    await add("r_expired", "g-1", "expired");
    await add("r_other", "g-2", "sent");
    let list = await seekerMeetings(db, "g-1");
    expect(list).toEqual([{ requestId, mentorId, meeting: null }]);
    await bookMeeting(db, requestId, MON_9, SAT);
    list = await seekerMeetings(db, "g-1");
    expect(list[0].meeting?.scheduledFor).toBe(MON_9);
    expect(await seekerMeetings(db, "g-2")).toEqual([]);
    await optOut(db, { personId: mentorId }, "manual"); // the mentor opted out after accepting: the card goes
    expect(await seekerMeetings(db, "g-1")).toEqual([]);
  });

  it("keeps the first brief", async () => {
    const db = await memdb();
    const { requestId } = await accepted(db);
    await bookMeeting(db, requestId, MON_9, SAT);
    const first = { about: "a", questions: ["1", "2", "3"], by: "template" as const };
    expect(await savePrep(db, requestId, first)).toEqual(first);
    expect(await savePrep(db, requestId, { ...first, about: "b" })).toEqual(first);
  });

  it("feedback: not before the call, once per side, the first one records the meeting held; events carry no text", async () => {
    const db = await memdb();
    const { mentorId, requestId } = await accepted(db);
    await expect(recordFeedback(db, requestId, "seeker", { rating: 5, learned: "x", secondTalk: true }, SAT)).rejects.toThrow("not_booked");
    await bookMeeting(db, requestId, MON_9, SAT);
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
// The mentor's pages after "Sí, acepto"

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

dbDescribe("mentor pages: book and feedback", () => {
  it("accept -> slots -> booked with Jitsi and Calendar links -> feedback form -> thanks", async () => {
    vi.stubEnv("POOL_CALL_WEEKENDS", "0");
    const db = await memdb();
    const mentorId = await mentor(db);
    const requestId = await recordRequest(db, { seekerId: "g-1", mentorId });
    const link = new URL(await requestLink(db, requestId, "accept"));
    const base = link.pathname;

    const acceptedPage = await hit(db, "POST", `${base}/answer`, "a=accept");
    expect(acceptedPage.body).toContain("Elige una hora");
    expect(acceptedPage.body).toContain(`value="${MON_9}"`); // the first weekday slot after Saturday
    expect(acceptedPage.body).toContain(`action="${base}/book"`);

    expect((await hit(db, "GET", `${base}/llamada`)).headers.location).toBe(`${base}?a=accept`); // no call booked yet
    expect((await hit(db, "POST", `${base}/book`, "when=2026-12-14T23:00:00%2B01:00")).headers.location).toBe(`${base}?a=accept&m=bad_slot`);
    const booked = await hit(db, "POST", `${base}/book`, `when=${encodeURIComponent(MON_9)}`);
    expect(booked.headers.location).toBe(`${base}?a=accept&m=booked`);

    const page = await hit(db, "GET", `${base}?a=accept&m=booked`);
    expect(page.body).toContain("Charla reservada");
    expect(page.body).not.toContain("Llamada reservada."); // no banner: the title says it
    // Decision 672: the call opens inside Routes, on /llamada, with Jitsi embedded (no prejoin screen).
    expect(page.body).toContain(`<a class="button" href="${base}/llamada">Entrar a la llamada</a>`);
    const live = await hit(db, "GET", `${base}/llamada`);
    expect(live.status).toBe(200);
    expect(live.body).toContain("https://meet.jit.si/external_api.js");
    expect(live.body).toMatch(/"room":"Routes-[0-9a-f]{16}"/);
    expect(live.body).toContain("prejoinConfig:{enabled:false}");
    expect(live.body).toContain(`"back":"${base}?a=accept"`);
    expect(live.body).toContain("Salir de la llamada");
    expect(live.headers["content-security-policy"]).toContain("frame-src https://meet.jit.si");
    expect(page.body).toContain(`<a class="button secondary" href="https://calendar.google.com/calendar/render?action=TEMPLATE`);
    expect(page.body).not.toContain("Ya hemos hablado"); // before the call
    expect((await hit(db, "GET", `${base}/feedback`)).headers.location).toBe(`${base}?a=accept`);

    vi.stubEnv("POOL_FEEDBACK_EARLY", "1");
    const open = (await hit(db, "GET", link.pathname + link.search)).body;
    expect(open).toContain(`href="${base}/feedback">Ya hemos hablado</a>`);
    expect(open).not.toContain(`action="${base}/feedback"`); // the form is never under the booking
    const form = await hit(db, "GET", `${base}/feedback`);
    expect(form.body).toContain(`action="${base}/feedback"`);
    expect(form.body).not.toContain("Charla reservada");
    expect((await hit(db, "POST", `${base}/feedback`, "rating=9&secondTalk=yes")).headers.location).toBe(`${base}/feedback?m=feedback_invalid`);
    expect((await hit(db, "GET", `${base}/feedback?m=feedback_invalid`)).body).toContain("Elige una nota del 1 al 5");
    expect((await hit(db, "POST", `${base}/feedback`, "rating=4&learned=Bien&secondTalk=no")).headers.location).toBe(`${base}/feedback`);
    const done = await hit(db, "GET", `${base}/feedback`);
    expect(done.body).toContain("Gracias por contarnos");
    expect(done.body).not.toContain(`action="${base}/feedback"`);
    const after = (await hit(db, "GET", link.pathname + link.search)).body;
    expect(after).toContain("Gracias por contarnos");
    expect(after).not.toContain("Ya hemos hablado");
    expect((await getMeeting(db, requestId))!.mentorFeedback).toMatchObject({ rating: 4, learned: "Bien", secondTalk: false });
  });

  it("a declined request or an opted-out mentor cannot book", async () => {
    const db = await memdb();
    const mentorId = await mentor(db);
    const r = await recordRequest(db, { seekerId: "g-1", mentorId });
    const base = new URL(await requestLink(db, r, "accept")).pathname;
    await setRequestStatus(db, r, "declined");
    expect((await hit(db, "POST", `${base}/book`, `when=${encodeURIComponent(MON_9)}`)).headers.location).toBe(`${base}?a=accept&m=unavailable`);
    expect((await hit(db, "GET", `${base}/feedback`)).headers.location).toBe(`${base}?a=accept&m=unavailable`);
    await setRequestStatus(db, r, "accepted");
    await optOut(db, { personId: mentorId }, "manual");
    expect((await hit(db, "POST", `${base}/book`, `when=${encodeURIComponent(MON_9)}`)).body).toContain("No te escribiremos más");
    expect(await getMeeting(db, r)).toBeNull();
    expect((await hit(db, "GET", `${base}/book`)).status).toBe(405);
  });
});
