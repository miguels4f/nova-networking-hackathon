import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import { askCalendar, bookCompletionCall, callCounts, cancelCall, checkSlot, dueCalls, proposeSlots, startCall } from "../src/booking";
import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { all, get, run, type Db } from "../src/db";
import { confirmEnrichment, createEnrichment, enrichTurn, finishEnrichment, startEnrichment } from "../src/enrich";
import { importRows, normCallPhone } from "../src/import";
import { optOut } from "../src/suppression";
import type { DraftCard } from "../src/types";
import { memdb, mentorRow, dbDescribe, dbIt } from "./helpers";

const hasKey = vi.mocked(claude.hasKey);
const chatTurn = vi.mocked(claude.chatTurn);
const askJson = vi.mocked(claude.askJson);

beforeEach(() => {
  vi.clearAllMocks();
  hasKey.mockReturnValue(false);
});
afterEach(() => vi.unstubAllEnvs());

// POOL_NOW in tests is 2026-12-12, a Saturday (midnight UTC). Monday 14 Dec is CET (+01:00).
const MON_9 = "2026-12-14T09:00:00+01:00"; // 08:00Z
const at = (iso: string) => new Date(iso);
const PHONE = "611 222 333";

/** A new alumnus with only a current job (level C). The list gave a phone (600111222): it is not for calls. */
async function levelC(over = {}) {
  const db = await memdb();
  await importRows(db, [
    mentorRow("C", {
      name: "Secret Name",
      emails: ["secret.person@example.com"],
      phones: ["600111222"],
      city: undefined,
      stages: undefined,
      current: { title: "Forward Deployed Engineer", area: "Tecnología", company: "Acme Corp", companyKind: "Empresa de software de IA" },
      ...over,
    }),
  ]);
  return { db, id: (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id };
}

const book = (db: Db, id: string, over: Partial<Parameters<typeof bookCompletionCall>[2]> = {}) =>
  bookCompletionCall(db, id, { when: MON_9, phone: PHONE, channel: "phone", ...over });

describe("proposeSlots", () => {
  const parts = (iso: string) => {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return Object.fromEntries(f.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  };

  it("proposes half-hour slots on weekdays, 09:00 to 20:00 Madrid, starting after the given time", () => {
    const slots = proposeSlots(at("2026-12-12T10:00:00Z"), 40);
    expect(slots).toHaveLength(40);
    expect(slots[0]).toBe(MON_9);
    expect(slots[1]).toBe("2026-12-14T09:30:00+01:00");
    for (const s of slots) {
      const p = parts(s);
      expect(["Mon", "Tue", "Wed", "Thu", "Fri"]).toContain(p.weekday);
      const minutes = Number(p.hour) * 60 + Number(p.minute);
      expect(minutes).toBeGreaterThanOrEqual(9 * 60);
      expect(minutes).toBeLessThanOrEqual(19 * 60 + 30);
      expect(minutes % 30).toBe(0);
    }
    expect(slots).toContain("2026-12-14T19:30:00+01:00");
    expect(slots).not.toContain("2026-12-14T20:00:00+01:00");
  });

  it("defaults to six slots from POOL_NOW, skips the weekend and uses the summer offset", () => {
    expect(proposeSlots()).toHaveLength(6);
    expect(proposeSlots()[0]).toBe(MON_9);
    // Friday 2 July 2027, 18:10 in Madrid (CEST, +02:00): 18:30, 19:00, 19:30, then Monday.
    expect(proposeSlots(at("2027-07-02T16:10:00Z"), 4)).toEqual(["2027-07-02T18:30:00+02:00", "2027-07-02T19:00:00+02:00", "2027-07-02T19:30:00+02:00", "2027-07-05T09:00:00+02:00"]);
    expect(proposeSlots(at("2026-12-14T08:00:00Z"), 1)).toEqual(["2026-12-14T09:30:00+01:00"]); // strictly after `from`
    expect(proposeSlots(at("2026-12-12T10:00:00Z"), 0)).toEqual([]);
  });
});

dbDescribe("bookCompletionCall", () => {
  it("refuses a level B person, an opted-out person, a past time, a bad time and a bad phone", async () => {
    const b = await memdb();
    await importRows(b, [mentorRow("B")]);
    const bId = (await get<{ id: string }>(b, "SELECT id FROM pool_person"))!.id;
    expect((await completeness(b, bId)).level).toBe("B");
    await expect(book(b, bId)).rejects.toThrow("not_level_c");

    const { db, id } = await levelC();
    await expect(book(db, id, { when: "2026-12-11T09:00:00+01:00" })).rejects.toThrow("time_in_past");
    await expect(book(db, id, { when: "2026-12-12T00:00:00Z" })).rejects.toThrow("time_in_past"); // not after now
    await expect(book(db, id, { when: "2026-12-14 09:00" })).rejects.toThrow("bad_time"); // no offset
    await expect(book(db, id, { when: "mañana" })).rejects.toThrow("bad_time");
    for (const phone of ["12345", "abc", "", "1234567890123456", "+34 6112"]) await expect(book(db, id, { phone })).rejects.toThrow("bad_phone");
    await expect(book(db, id, { channel: "web_text" as never })).rejects.toThrow("bad_channel");
    expect(await all(db, "SELECT * FROM pool_enrichment")).toHaveLength(0);
    expect(await all(db, "SELECT * FROM pool_contact WHERE kind = 'phone' AND source = 'mentor'")).toHaveLength(0);

    await optOut(db, { personId: id }, "manual");
    await expect(book(db, id)).rejects.toThrow("opted_out");
  });

  it("refuses a phone that already belongs to another person", async () => {
    const { db, id } = await levelC();
    await importRows(db, [mentorRow("D", { emails: ["d@example.com"], phones: ["699888777"] })]);
    await expect(book(db, id, { phone: "699 888 777" })).rejects.toThrow("phone_in_use");
  });

  it("stores the phone as a mentor contact with consent, and no event holds it", async () => {
    const { db, id } = await levelC();
    const r = await book(db, id);
    expect(r).toMatchObject({ scheduledFor: MON_9, rebooked: false });
    expect(await all(db, "SELECT kind, value, source FROM pool_contact WHERE source = 'mentor'")).toEqual([{ kind: "phone", value: "+34611222333", source: "mentor" }]);
    expect(await get(db, "SELECT legal_basis FROM pool_source_record WHERE source = 'mentor'")).toMatchObject({ legal_basis: "consent" });
    expect(await get(db, "SELECT status, channel, scheduled_for, booked_at FROM pool_enrichment")).toMatchObject({ status: "open", channel: "phone", scheduled_for: MON_9, booked_at: "2026-12-12T00:00:00.000Z" });
    expect(JSON.parse((await get<{ missing: string }>(db, "SELECT missing FROM pool_enrichment"))!.missing)).toContain("city");

    const ev = (await get<{ data: string; person_id: string }>(db, "SELECT person_id, data FROM pool_event WHERE type = 'call_booked'"))!;
    expect(ev.person_id).toBe(id);
    expect(JSON.parse(ev.data)).toEqual({ enrichmentId: r.enrichmentId, scheduledFor: MON_9 });
    expect(JSON.stringify(await all(db, "SELECT * FROM pool_event"))).not.toMatch(/611|222333|600111/);
    expect((await completeness(db, id)).level).toBe("C"); // booking does not complete anything
  });

  it("booking again moves the open booking and replaces the phone", async () => {
    const { db, id } = await levelC();
    const first = await book(db, id);
    const second = await book(db, id, { when: "2026-12-15T10:30:00+01:00", phone: "+44 7700 900123", channel: "web_voice" });
    expect(second).toEqual({ enrichmentId: first.enrichmentId, scheduledFor: "2026-12-15T10:30:00+01:00", rebooked: true });
    expect(await all(db, "SELECT scheduled_for, channel FROM pool_enrichment")).toEqual([{ scheduled_for: "2026-12-15T10:30:00+01:00", channel: "web_voice" }]);
    expect(await get(db, "SELECT type FROM pool_event WHERE type = 'call_rebooked'")).toBeTruthy();
    expect(await all(db, "SELECT value FROM pool_contact WHERE source = 'mentor'")).toEqual([{ value: "+447700900123" }]);
    expect(JSON.stringify(await all(db, "SELECT * FROM pool_event"))).not.toMatch(/7700|611222/);
  });

  it("a booking after a cancelled one creates a new enrichment", async () => {
    const { db, id } = await levelC();
    const first = await book(db, id);
    await cancelCall(db, first.enrichmentId);
    expect((await book(db, id)).enrichmentId).not.toBe(first.enrichmentId);
  });
});

dbDescribe("dueCalls", () => {
  it("lists bookings from 5 minutes before their time, with the phone only for channel phone", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    expect(await dueCalls(db, at("2026-12-14T07:54:59Z"))).toEqual([]);
    expect(await dueCalls(db, at("2026-12-14T07:55:00Z"))).toEqual([{ enrichmentId, personId: id, channel: "phone", scheduledFor: MON_9, phone: "+34611222333" }]);
    expect(await dueCalls(db, at("2026-12-14T08:30:00Z"))).toHaveLength(1); // 30 minutes late: still due
    expect(await dueCalls(db, at("2026-12-14T08:30:01Z"))).toEqual([]); // later than that the booking has expired
    expect(await callCounts(db, at("2026-12-14T07:00:00Z"))).toEqual({ booked: 1, due: 0 });
    expect(await callCounts(db, at("2026-12-14T08:00:00Z"))).toEqual({ booked: 1, due: 1 });

    await book(db, id, { channel: "web_voice" });
    const [due] = await dueCalls(db, at("2026-12-14T08:00:00Z"));
    expect(due).toMatchObject({ channel: "web_voice" });
    expect(due).not.toHaveProperty("phone");
  });

  it("leaves out started, abandoned and unbooked conversations", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await startEnrichment(db, id, "web_text"); // the browser text flow has no booked time
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toHaveLength(1);
    await startCall(db, enrichmentId, at("2026-12-14T08:00:00Z"));
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);

    const other = await levelC();
    const b2 = await book(other.db, other.id);
    await cancelCall(other.db, b2.enrichmentId);
    expect(await dueCalls(other.db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect(await get(other.db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "abandoned" });
    expect(await get(other.db, "SELECT type FROM pool_event WHERE type = 'call_cancelled'")).toBeTruthy();
  });
});

dbDescribe("a booked call has a late bound", () => {
  it("startCall and enrichTurn throw too_late more than 30 minutes after the booked time", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await expect(startCall(db, enrichmentId, at("2026-12-17T22:30:00Z"))).rejects.toThrow("too_late"); // Thursday night in Madrid
    await expect(startCall(db, enrichmentId, at("2026-12-14T08:30:01Z"))).rejects.toThrow("too_late");
    vi.stubEnv("POOL_NOW", "2026-12-14T08:30:01Z");
    await expect(enrichTurn(db, enrichmentId)).rejects.toThrow("too_late");
    expect(JSON.parse((await get<{ transcript: string }>(db, "SELECT transcript FROM pool_enrichment"))!.transcript)).toEqual([]);
    expect((await startCall(db, enrichmentId, at("2026-12-14T08:30:00Z"))).message).toMatch(/AI assistant/); // the edge itself is on time
  });

  it("an expired booking is not due, is not counted as booked, and the mentor can rebook it", async () => {
    const { db, id } = await levelC();
    const first = await book(db, id);
    expect(await dueCalls(db, at("2026-12-17T22:30:00Z"))).toEqual([]);
    expect(await callCounts(db, at("2026-12-17T22:30:00Z"))).toEqual({ booked: 0, due: 0 });
    const again = await book(db, id, { when: "2026-12-18T10:00:00+01:00", now: at("2026-12-17T22:30:00Z") });
    expect(again).toMatchObject({ enrichmentId: first.enrichmentId, rebooked: true });
    expect(await callCounts(db, at("2026-12-18T08:55:00Z"))).toEqual({ booked: 1, due: 1 });
  });
});

dbDescribe("opt-out stops a booked call", () => {
  it("dueCalls and callCounts drop the mentor, and optOut abandons the open booking", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toHaveLength(1);
    await optOut(db, { personId: id }, "request");
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect(await callCounts(db, at("2026-12-14T08:00:00Z"))).toEqual({ booked: 0, due: 0 });
    expect(await get(db, "SELECT status FROM pool_enrichment WHERE id = ?", enrichmentId)).toMatchObject({ status: "abandoned" });
    const ev = (await get<{ data: string; person_id: string }>(db, "SELECT person_id, data FROM pool_event WHERE type = 'call_cancelled'"))!;
    expect(ev.person_id).toBe(id);
    expect(JSON.parse(ev.data)).toMatchObject({ enrichmentId });
    expect(JSON.stringify(await all(db, "SELECT * FROM pool_event"))).not.toMatch(/611|222333/);
  });

  it("dueCalls itself filters opted-out people, even if the booking row is still open", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await optOut(db, { personId: id }, "request");
    await run(db, "UPDATE pool_enrichment SET status = 'open' WHERE id = ?", enrichmentId);
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect((await callCounts(db, at("2026-12-14T08:00:00Z"))).booked).toBe(0);
  });

  it("opting out by email also cancels the booking", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await optOut(db, { email: "secret.person@example.com" }, "request");
    expect(await get(db, "SELECT status FROM pool_enrichment WHERE id = ?", enrichmentId)).toMatchObject({ status: "abandoned" });
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
  });
});

dbDescribe("booking time rules", () => {
  it("stores the time in one canonical form: Madrid offset, whole minutes", async () => {
    const { db, id } = await levelC();
    expect((await book(db, id, { when: "2026-12-14T10:30:00Z" })).scheduledFor).toBe("2026-12-14T11:30:00+01:00");
    expect((await book(db, id, { when: "2026-12-14T09:00:30+01:00" })).scheduledFor).toBe(MON_9);
    expect(await get(db, "SELECT scheduled_for FROM pool_enrichment")).toMatchObject({ scheduled_for: MON_9 });
  });

  it("refuses impossible dates, hours outside 09:00 to 20:00 Madrid, weekends and anything beyond 60 days", async () => {
    const { db, id } = await levelC();
    for (const when of ["2026-12-14T24:00:00+01:00", "2026-02-30T10:00:00+01:00", "2027-01-14T25:00:00+01:00"]) await expect(book(db, id, { when }), when).rejects.toThrow("bad_time");
    for (const when of ["2026-12-13T03:00:00+01:00", "2026-12-14T09:00:00+14:00", "2026-12-14T07:59:00+01:00", "2026-12-14T20:00:00+01:00", "2026-12-19T11:00:00+01:00"]) {
      await expect(book(db, id, { when }), when).rejects.toThrow("outside_window");
    }
    await expect(book(db, id, { when: "9999-12-14T09:00:00Z" })).rejects.toThrow("too_far");
    await expect(book(db, id, { when: "2027-02-15T10:00:00+01:00" })).rejects.toThrow("too_far"); // 65 days
    expect((await book(db, id, { when: "2026-12-14T19:59:00+01:00" })).scheduledFor).toBe("2026-12-14T19:59:00+01:00");
    expect(await all(db, "SELECT * FROM pool_enrichment")).toHaveLength(1);
  });

  it("the Sunday demo: with weekends allowed a Sunday slot is offered, bookable and callable", async () => {
    const from = at("2026-12-13T09:10:00Z"); // Sunday 10:10 in Madrid
    expect(proposeSlots(from, 1)).toEqual([MON_9]);
    expect(proposeSlots(from, 2, { weekends: true })).toEqual(["2026-12-13T10:30:00+01:00", "2026-12-13T11:00:00+01:00"]);
    const { db, id } = await levelC();
    const sunday = "2026-12-13T10:30:00+01:00";
    await expect(book(db, id, { when: sunday, now: from })).rejects.toThrow("outside_window");
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    expect(proposeSlots(from, 1)).toEqual([sunday]);
    const { enrichmentId } = await book(db, id, { when: sunday, now: from });
    expect((await startCall(db, enrichmentId, at("2026-12-13T09:25:00Z"))).message).toMatch(/AI assistant/); // 10:25 in Madrid
  });
});

describe("askCalendar (the accept page's two weeks)", () => {
  const dates = (weeks: ReturnType<typeof askCalendar>) => weeks.map((w) => w.map((d) => d.date));

  it("weekdays only by default: two pages of 7 calendar days from today, 22 half hours from 09:00 to 19:30, all open", () => {
    const weeks = askCalendar(at("2026-12-12T00:00:00Z")); // Saturday 12 Dec, 01:00 in Madrid
    expect(dates(weeks)).toEqual([
      ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"],
      ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"],
    ]);
    for (const d of weeks.flat()) {
      expect(d.slots).toHaveLength(22);
      expect(d.slots[0].iso).toBe(`${d.date}T09:00:00+01:00`);
      expect(d.slots[21].iso).toBe(`${d.date}T19:30:00+01:00`);
      expect(d.slots.every((s) => s.state === "open")).toBe(true);
      expect(d.today).toBe(false);
    }
    expect(weeks[0][0].slots[0].iso).toBe(MON_9);
  });

  it("the Sunday demo with weekends: 7 + 7 columns from today, today marked, the morning past, every open slot accepted by checkSlot", () => {
    const now = at("2026-12-13T11:40:00Z"); // Sunday 13 Dec, 12:40 in Madrid
    const weeks = askCalendar(now, { weekends: true });
    expect(weeks.map((w) => w.length)).toEqual([7, 7]);
    expect(weeks[0][0]).toMatchObject({ date: "2026-12-13", weekday: "Sun", today: true });
    expect(weeks[0][6].date).toBe("2026-12-19");
    expect(weeks[1][0].date).toBe("2026-12-20");
    expect(weeks[1][6].date).toBe("2026-12-26");
    expect(weeks.flat().filter((d) => d.today)).toHaveLength(1);
    const sunday = weeks[0][0].slots;
    expect(sunday.filter((s) => s.state === "past").map((s) => s.iso.slice(11, 16))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30"]);
    expect(sunday[8]).toEqual({ iso: "2026-12-13T13:00:00+01:00", state: "open" });
    const open = weeks.flat().flatMap((d) => d.slots).filter((s) => s.state === "open");
    expect(open).toHaveLength(14 * 22 - 8);
    for (const s of open) expect(checkSlot(s.iso, { now, weekends: true })).toBe(s.iso);
  });

  it("weekends off drop Saturday and Sunday on both pages, and the summer offset applies after the clocks change", () => {
    const weeks = askCalendar(at("2027-03-26T10:00:00Z"), { weekends: false }); // Friday 26 March 2027; summer time from Sunday 28
    expect(dates(weeks)).toEqual([
      ["2027-03-26", "2027-03-29", "2027-03-30", "2027-03-31", "2027-04-01"],
      ["2027-04-02", "2027-04-05", "2027-04-06", "2027-04-07", "2027-04-08"],
    ]);
    expect(weeks[0][0].slots[0].iso).toBe("2027-03-26T09:00:00+01:00");
    expect(weeks[0][1].slots[0].iso).toBe("2027-03-29T09:00:00+02:00");
    expect(askCalendar(at("2027-03-26T10:00:00Z"), { weekends: true })[0][2].slots[0].iso).toBe("2027-03-28T09:00:00+02:00");
  });
});

describe("the phone a mentor gives", () => {
  it("accepts + or 00 with 8 to 15 digits, or exactly 9 Spanish digits starting 6 to 9; rejects everything else", () => {
    expect(normCallPhone("612 345 678")).toBe("+34612345678");
    expect(normCallPhone("+34 612 345 678")).toBe("+34612345678");
    expect(normCallPhone("0034 612-345-678")).toBe("+34612345678");
    expect(normCallPhone("(+44) 7700 900123")).toBe("+447700900123");
    expect(normCallPhone("+12345678")).toBe("+12345678");
    for (const bad of ["+34 612 345 678 ext 9", "0612345678", "1234567890", "512345678", "+1234567", "+1234567890123456", "612 345 67a", "6123456789", "", "abc"]) {
      expect(normCallPhone(bad), bad).toBeNull();
    }
  });

  dbIt("booking refuses a malformed phone", async () => {
    const { db, id } = await levelC();
    for (const phone of ["+34 612 345 678 ext 9", "0612345678", "1234567890"]) await expect(book(db, id, { phone })).rejects.toThrow("bad_phone");
  });

  dbIt("a phone the list already gave for the same person becomes the mentor's consented contact", async () => {
    const { db, id } = await levelC();
    expect(await get(db, "SELECT source FROM pool_contact WHERE kind = 'phone'")).toMatchObject({ source: "community:test" });
    const { enrichmentId } = await book(db, id, { phone: "600 111 222" });
    expect(await get(db, "SELECT source FROM pool_contact WHERE kind = 'phone'")).toMatchObject({ source: "mentor" });
    expect(await dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([expect.objectContaining({ enrichmentId, phone: "+34600111222" })]);
  });

  dbIt("a list phone the mentor did not give is never returned for a call", async () => {
    const { db, id } = await levelC();
    await book(db, id);
    expect((await dueCalls(db, at("2026-12-14T08:00:00Z")))[0].phone).toBe("+34611222333");
    expect(await all(db, "SELECT value FROM pool_contact WHERE kind = 'phone' AND source LIKE 'community%'")).toEqual([{ value: "+34600111222" }]);
  });

  dbIt("the booking's source record keeps no phone", async () => {
    const { db, id } = await levelC();
    await book(db, id);
    expect((await get<{ raw: string }>(db, "SELECT raw FROM pool_source_record WHERE source = 'mentor'"))!.raw).not.toMatch(/611|222333/);
  });
});

dbDescribe("no call without a booked time", () => {
  it("startEnrichment is the text flow only: phone and web_voice need a booking", async () => {
    const { db, id } = await levelC();
    for (const channel of ["phone", "web_voice"] as const) await expect(startEnrichment(db, id, channel as never)).rejects.toThrow("not_booked");
    expect(await all(db, "SELECT * FROM pool_enrichment")).toHaveLength(0);
    // Whatever created the row (an older version of the app), a call channel with no booked time never starts.
    const { id: eid } = await createEnrichment(db, id, "phone");
    await expect(enrichTurn(db, eid)).rejects.toThrow("not_booked");
    await expect(enrichTurn(db, eid, "hola")).rejects.toThrow("not_booked");
    await expect(startCall(db, eid, at("2026-12-14T08:00:00Z"))).rejects.toThrow("not_booked");
  });

  it("startCall throws not_booked without a booked time and too_early more than 10 minutes before it", async () => {
    const { db, id } = await levelC();
    const text = await startEnrichment(db, id, "web_text");
    await expect(startCall(db, text, at("2026-12-14T08:00:00Z"))).rejects.toThrow("not_booked");

    const { enrichmentId } = await book(db, id);
    await expect(startCall(db, enrichmentId, at("2026-12-14T07:49:59Z"))).rejects.toThrow("too_early");
    const hello = await startCall(db, enrichmentId, at("2026-12-14T07:50:00Z"));
    expect(hello.message).toMatch(/AI assistant/);
    expect(hello.done).toBe(false);
    expect(JSON.parse((await get<{ transcript: string }>(db, "SELECT transcript FROM pool_enrichment WHERE id = ?", enrichmentId))!.transcript)).toHaveLength(1);
  });

  it("enrichTurn refuses a booked enrichment before its time, and works after", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await expect(enrichTurn(db, enrichmentId)).rejects.toThrow("too_early"); // POOL_NOW is 12 Dec
    await expect(enrichTurn(db, enrichmentId, "hola")).rejects.toThrow("too_early");
    expect(JSON.parse((await get<{ transcript: string }>(db, "SELECT transcript FROM pool_enrichment"))!.transcript)).toEqual([]);
    vi.stubEnv("POOL_NOW", "2026-12-14T08:00:00Z");
    expect((await enrichTurn(db, enrichmentId)).message).toMatch(/AI assistant/);
    expect((await enrichTurn(db, enrichmentId, "Vivo en Madrid")).done).toBe(false);
  });

  it("startCall refuses an opted-out mentor", async () => {
    const { db, id } = await levelC();
    const { enrichmentId } = await book(db, id);
    await optOut(db, { personId: id }, "request");
    await expect(startCall(db, enrichmentId, at("2026-12-14T08:00:00Z"))).rejects.toThrow("opted_out");
  });
});

dbDescribe("a booked call completes the mentor (Claude mocked)", () => {
  const card: DraftCard = {
    education: ["Grado en Ingeniería Matemática e Inteligencia Artificial"],
    stages: [{ title: "Forward Deployed Engineer", companyKind: "Empresa de software de IA", city: "Madrid", from: "2022-02", to: null }],
    city: "Madrid",
    helpTypes: ["Preparar entrevistas"],
    topic: "De datos a FDE",
    callsPerMonth: 2,
    audience: ["anyone"],
  };

  it("moves the person from C to ready, and the phone never reaches Claude", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValueOnce("Hello, I'm an AI agent. Which city do you live in?").mockResolvedValueOnce("Thank you. Summary: Madrid. Is that right? [END]");
    askJson.mockResolvedValueOnce(card);
    const { db, id } = await levelC();
    expect((await completeness(db, id)).level).toBe("C");
    const { enrichmentId } = await book(db, id);

    const now = at("2026-12-14T08:00:00Z");
    expect((await startCall(db, enrichmentId, now)).done).toBe(false);
    const last = await enrichTurn(db, enrichmentId, `Vivo en Madrid, llámame al ${PHONE} o al +34611222333`, now);
    expect(last.done).toBe(true);

    const draft = await finishEnrichment(db, enrichmentId);
    await confirmEnrichment(db, enrichmentId, draft);
    expect((await completeness(db, id)).level).toBe("ready");
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "done" });
    expect(await dueCalls(db, at("2026-12-14T09:00:00Z"))).toEqual([]);

    const sent = JSON.stringify([chatTurn.mock.calls, askJson.mock.calls]);
    expect(sent).not.toMatch(/611|222 ?333|600111|secret\.person|Secret Name|Acme/);
    expect(sent).toContain("[contact removed]");
    expect(JSON.stringify(await all(db, "SELECT * FROM pool_event"))).not.toMatch(/611|222333/);
  });
});
