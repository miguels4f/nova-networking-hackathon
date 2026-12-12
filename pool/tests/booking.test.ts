import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import { bookCompletionCall, callCounts, cancelCall, dueCalls, proposeSlots, startCall } from "../src/booking";
import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { all, get, run } from "../src/db";
import { confirmEnrichment, createEnrichment, enrichTurn, finishEnrichment, startEnrichment } from "../src/enrich";
import { importRows, normCallPhone } from "../src/import";
import { optOut } from "../src/suppression";
import type { DraftCard } from "../src/types";
import { memdb, mentorRow } from "./helpers";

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
function levelC(over = {}) {
  const db = memdb();
  importRows(db, [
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
  return { db, id: get<{ id: string }>(db, "SELECT id FROM person")!.id };
}

const book = (db: ReturnType<typeof memdb>, id: string, over: Partial<Parameters<typeof bookCompletionCall>[2]> = {}) =>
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

describe("bookCompletionCall", () => {
  it("refuses a level B person, an opted-out person, a past time, a bad time and a bad phone", () => {
    const b = memdb();
    importRows(b, [mentorRow("B")]);
    const bId = get<{ id: string }>(b, "SELECT id FROM person")!.id;
    expect(completeness(b, bId).level).toBe("B");
    expect(() => book(b, bId)).toThrow("not_level_c");

    const { db, id } = levelC();
    expect(() => book(db, id, { when: "2026-12-11T09:00:00+01:00" })).toThrow("time_in_past");
    expect(() => book(db, id, { when: "2026-12-12T00:00:00Z" })).toThrow("time_in_past"); // not after now
    expect(() => book(db, id, { when: "2026-12-14 09:00" })).toThrow("bad_time"); // no offset
    expect(() => book(db, id, { when: "mañana" })).toThrow("bad_time");
    for (const phone of ["12345", "abc", "", "1234567890123456", "+34 6112"]) expect(() => book(db, id, { phone })).toThrow("bad_phone");
    expect(() => book(db, id, { channel: "web_text" as never })).toThrow("bad_channel");
    expect(all(db, "SELECT * FROM enrichment")).toHaveLength(0);
    expect(all(db, "SELECT * FROM contact WHERE kind = 'phone' AND source = 'mentor'")).toHaveLength(0);

    optOut(db, { personId: id }, "manual");
    expect(() => book(db, id)).toThrow("opted_out");
  });

  it("refuses a phone that already belongs to another person", () => {
    const { db, id } = levelC();
    importRows(db, [mentorRow("D", { emails: ["d@example.com"], phones: ["699888777"] })]);
    expect(() => book(db, id, { phone: "699 888 777" })).toThrow("phone_in_use");
  });

  it("stores the phone as a mentor contact with consent, and no event holds it", () => {
    const { db, id } = levelC();
    const r = book(db, id);
    expect(r).toMatchObject({ scheduledFor: MON_9, rebooked: false });
    expect(all(db, "SELECT kind, value, source FROM contact WHERE source = 'mentor'")).toEqual([{ kind: "phone", value: "+34611222333", source: "mentor" }]);
    expect(get(db, "SELECT legal_basis FROM source_record WHERE source = 'mentor'")).toMatchObject({ legal_basis: "consent" });
    expect(get(db, "SELECT status, channel, scheduled_for, booked_at FROM enrichment")).toMatchObject({ status: "open", channel: "phone", scheduled_for: MON_9, booked_at: "2026-12-12T00:00:00.000Z" });
    expect(JSON.parse(get<{ missing: string }>(db, "SELECT missing FROM enrichment")!.missing)).toContain("city");

    const ev = get<{ data: string; person_id: string }>(db, "SELECT person_id, data FROM event WHERE type = 'call_booked'")!;
    expect(ev.person_id).toBe(id);
    expect(JSON.parse(ev.data)).toEqual({ enrichmentId: r.enrichmentId, scheduledFor: MON_9 });
    expect(JSON.stringify(all(db, "SELECT * FROM event"))).not.toMatch(/611|222333|600111/);
    expect(completeness(db, id).level).toBe("C"); // booking does not complete anything
  });

  it("booking again moves the open booking and replaces the phone", () => {
    const { db, id } = levelC();
    const first = book(db, id);
    const second = book(db, id, { when: "2026-12-15T10:30:00+01:00", phone: "+44 7700 900123", channel: "web_voice" });
    expect(second).toEqual({ enrichmentId: first.enrichmentId, scheduledFor: "2026-12-15T10:30:00+01:00", rebooked: true });
    expect(all(db, "SELECT scheduled_for, channel FROM enrichment")).toEqual([{ scheduled_for: "2026-12-15T10:30:00+01:00", channel: "web_voice" }]);
    expect(get(db, "SELECT type FROM event WHERE type = 'call_rebooked'")).toBeTruthy();
    expect(all(db, "SELECT value FROM contact WHERE source = 'mentor'")).toEqual([{ value: "+447700900123" }]);
    expect(JSON.stringify(all(db, "SELECT * FROM event"))).not.toMatch(/7700|611222/);
  });

  it("a booking after a cancelled one creates a new enrichment", () => {
    const { db, id } = levelC();
    const first = book(db, id);
    cancelCall(db, first.enrichmentId);
    expect(book(db, id).enrichmentId).not.toBe(first.enrichmentId);
  });
});

describe("dueCalls", () => {
  it("lists bookings from 5 minutes before their time, with the phone only for channel phone", () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    expect(dueCalls(db, at("2026-12-14T07:54:59Z"))).toEqual([]);
    expect(dueCalls(db, at("2026-12-14T07:55:00Z"))).toEqual([{ enrichmentId, personId: id, channel: "phone", scheduledFor: MON_9, phone: "+34611222333" }]);
    expect(dueCalls(db, at("2026-12-14T08:30:00Z"))).toHaveLength(1); // 30 minutes late: still due
    expect(dueCalls(db, at("2026-12-14T08:30:01Z"))).toEqual([]); // later than that the booking has expired
    expect(callCounts(db, at("2026-12-14T07:00:00Z"))).toEqual({ booked: 1, due: 0 });
    expect(callCounts(db, at("2026-12-14T08:00:00Z"))).toEqual({ booked: 1, due: 1 });

    book(db, id, { channel: "web_voice" });
    const [due] = dueCalls(db, at("2026-12-14T08:00:00Z"));
    expect(due).toMatchObject({ channel: "web_voice" });
    expect(due).not.toHaveProperty("phone");
  });

  it("leaves out started, abandoned and unbooked conversations", async () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    startEnrichment(db, id, "web_text"); // the browser text flow has no booked time
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toHaveLength(1);
    await startCall(db, enrichmentId, at("2026-12-14T08:00:00Z"));
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);

    const other = levelC();
    const b2 = book(other.db, other.id);
    cancelCall(other.db, b2.enrichmentId);
    expect(dueCalls(other.db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect(get(other.db, "SELECT status FROM enrichment")).toMatchObject({ status: "abandoned" });
    expect(get(other.db, "SELECT type FROM event WHERE type = 'call_cancelled'")).toBeTruthy();
  });
});

describe("a booked call has a late bound", () => {
  it("startCall and enrichTurn throw too_late more than 30 minutes after the booked time", async () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    await expect(startCall(db, enrichmentId, at("2026-12-17T22:30:00Z"))).rejects.toThrow("too_late"); // Thursday night in Madrid
    await expect(startCall(db, enrichmentId, at("2026-12-14T08:30:01Z"))).rejects.toThrow("too_late");
    vi.stubEnv("POOL_NOW", "2026-12-14T08:30:01Z");
    await expect(enrichTurn(db, enrichmentId)).rejects.toThrow("too_late");
    expect(JSON.parse(get<{ transcript: string }>(db, "SELECT transcript FROM enrichment")!.transcript)).toEqual([]);
    expect((await startCall(db, enrichmentId, at("2026-12-14T08:30:00Z"))).message).toMatch(/agente de IA/); // the edge itself is on time
  });

  it("an expired booking is not due, is not counted as booked, and the mentor can rebook it", () => {
    const { db, id } = levelC();
    const first = book(db, id);
    expect(dueCalls(db, at("2026-12-17T22:30:00Z"))).toEqual([]);
    expect(callCounts(db, at("2026-12-17T22:30:00Z"))).toEqual({ booked: 0, due: 0 });
    const again = book(db, id, { when: "2026-12-18T10:00:00+01:00", now: at("2026-12-17T22:30:00Z") });
    expect(again).toMatchObject({ enrichmentId: first.enrichmentId, rebooked: true });
    expect(callCounts(db, at("2026-12-18T08:55:00Z"))).toEqual({ booked: 1, due: 1 });
  });
});

describe("opt-out stops a booked call", () => {
  it("dueCalls and callCounts drop the mentor, and optOut abandons the open booking", () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toHaveLength(1);
    optOut(db, { personId: id }, "request");
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect(callCounts(db, at("2026-12-14T08:00:00Z"))).toEqual({ booked: 0, due: 0 });
    expect(get(db, "SELECT status FROM enrichment WHERE id = ?", enrichmentId)).toMatchObject({ status: "abandoned" });
    const ev = get<{ data: string; person_id: string }>(db, "SELECT person_id, data FROM event WHERE type = 'call_cancelled'")!;
    expect(ev.person_id).toBe(id);
    expect(JSON.parse(ev.data)).toMatchObject({ enrichmentId });
    expect(JSON.stringify(all(db, "SELECT * FROM event"))).not.toMatch(/611|222333/);
  });

  it("dueCalls itself filters opted-out people, even if the booking row is still open", () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    optOut(db, { personId: id }, "request");
    run(db, "UPDATE enrichment SET status = 'open' WHERE id = ?", enrichmentId);
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
    expect(callCounts(db, at("2026-12-14T08:00:00Z")).booked).toBe(0);
  });

  it("opting out by email also cancels the booking", () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    optOut(db, { email: "secret.person@example.com" }, "request");
    expect(get(db, "SELECT status FROM enrichment WHERE id = ?", enrichmentId)).toMatchObject({ status: "abandoned" });
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([]);
  });
});

describe("booking time rules", () => {
  it("stores the time in one canonical form: Madrid offset, whole minutes", () => {
    const { db, id } = levelC();
    expect(book(db, id, { when: "2026-12-14T10:30:00Z" }).scheduledFor).toBe("2026-12-14T11:30:00+01:00");
    expect(book(db, id, { when: "2026-12-14T09:00:30+01:00" }).scheduledFor).toBe(MON_9);
    expect(get(db, "SELECT scheduled_for FROM enrichment")).toMatchObject({ scheduled_for: MON_9 });
  });

  it("refuses impossible dates, hours outside 09:00 to 20:00 Madrid, weekends and anything beyond 60 days", () => {
    const { db, id } = levelC();
    for (const when of ["2026-12-14T24:00:00+01:00", "2026-02-30T10:00:00+01:00", "2027-01-14T25:00:00+01:00"]) expect(() => book(db, id, { when }), when).toThrow("bad_time");
    for (const when of ["2026-12-13T03:00:00+01:00", "2026-12-14T09:00:00+14:00", "2026-12-14T07:59:00+01:00", "2026-12-14T20:00:00+01:00", "2026-12-19T11:00:00+01:00"]) {
      expect(() => book(db, id, { when }), when).toThrow("outside_window");
    }
    expect(() => book(db, id, { when: "9999-12-14T09:00:00Z" })).toThrow("too_far");
    expect(() => book(db, id, { when: "2027-02-15T10:00:00+01:00" })).toThrow("too_far"); // 65 days
    expect(book(db, id, { when: "2026-12-14T19:59:00+01:00" }).scheduledFor).toBe("2026-12-14T19:59:00+01:00");
    expect(all(db, "SELECT * FROM enrichment")).toHaveLength(1);
  });

  it("the Sunday demo: with weekends allowed a Sunday slot is offered, bookable and callable", async () => {
    const from = at("2026-12-13T09:10:00Z"); // Sunday 10:10 in Madrid
    expect(proposeSlots(from, 1)).toEqual([MON_9]);
    expect(proposeSlots(from, 2, { weekends: true })).toEqual(["2026-12-13T10:30:00+01:00", "2026-12-13T11:00:00+01:00"]);
    const { db, id } = levelC();
    const sunday = "2026-12-13T10:30:00+01:00";
    expect(() => book(db, id, { when: sunday, now: from })).toThrow("outside_window");
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    expect(proposeSlots(from, 1)).toEqual([sunday]);
    const { enrichmentId } = book(db, id, { when: sunday, now: from });
    expect((await startCall(db, enrichmentId, at("2026-12-13T09:25:00Z"))).message).toMatch(/agente de IA/); // 10:25 in Madrid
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

  it("booking refuses a malformed phone", () => {
    const { db, id } = levelC();
    for (const phone of ["+34 612 345 678 ext 9", "0612345678", "1234567890"]) expect(() => book(db, id, { phone })).toThrow("bad_phone");
  });

  it("a phone the list already gave for the same person becomes the mentor's consented contact", () => {
    const { db, id } = levelC();
    expect(get(db, "SELECT source FROM contact WHERE kind = 'phone'")).toMatchObject({ source: "community:test" });
    const { enrichmentId } = book(db, id, { phone: "600 111 222" });
    expect(get(db, "SELECT source FROM contact WHERE kind = 'phone'")).toMatchObject({ source: "mentor" });
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))).toEqual([expect.objectContaining({ enrichmentId, phone: "+34600111222" })]);
  });

  it("a list phone the mentor did not give is never returned for a call", () => {
    const { db, id } = levelC();
    book(db, id);
    expect(dueCalls(db, at("2026-12-14T08:00:00Z"))[0].phone).toBe("+34611222333");
    expect(all(db, "SELECT value FROM contact WHERE kind = 'phone' AND source LIKE 'community%'")).toEqual([{ value: "+34600111222" }]);
  });

  it("the booking's source record keeps no phone", () => {
    const { db, id } = levelC();
    book(db, id);
    expect(get<{ raw: string }>(db, "SELECT raw FROM source_record WHERE source = 'mentor'")!.raw).not.toMatch(/611|222333/);
  });
});

describe("no call without a booked time", () => {
  it("startEnrichment is the text flow only: phone and web_voice need a booking", async () => {
    const { db, id } = levelC();
    for (const channel of ["phone", "web_voice"] as const) expect(() => startEnrichment(db, id, channel as never)).toThrow("not_booked");
    expect(all(db, "SELECT * FROM enrichment")).toHaveLength(0);
    // Whatever created the row (an older version of the app), a call channel with no booked time never starts.
    const { id: eid } = createEnrichment(db, id, "phone");
    await expect(enrichTurn(db, eid)).rejects.toThrow("not_booked");
    await expect(enrichTurn(db, eid, "hola")).rejects.toThrow("not_booked");
    await expect(startCall(db, eid, at("2026-12-14T08:00:00Z"))).rejects.toThrow("not_booked");
  });

  it("startCall throws not_booked without a booked time and too_early more than 10 minutes before it", async () => {
    const { db, id } = levelC();
    const text = startEnrichment(db, id, "web_text");
    await expect(startCall(db, text, at("2026-12-14T08:00:00Z"))).rejects.toThrow("not_booked");

    const { enrichmentId } = book(db, id);
    await expect(startCall(db, enrichmentId, at("2026-12-14T07:49:59Z"))).rejects.toThrow("too_early");
    const hello = await startCall(db, enrichmentId, at("2026-12-14T07:50:00Z"));
    expect(hello.message).toMatch(/agente de IA/);
    expect(hello.done).toBe(false);
    expect(JSON.parse(get<{ transcript: string }>(db, "SELECT transcript FROM enrichment WHERE id = ?", enrichmentId)!.transcript)).toHaveLength(1);
  });

  it("enrichTurn refuses a booked enrichment before its time, and works after", async () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    await expect(enrichTurn(db, enrichmentId)).rejects.toThrow("too_early"); // POOL_NOW is 12 Dec
    await expect(enrichTurn(db, enrichmentId, "hola")).rejects.toThrow("too_early");
    expect(JSON.parse(get<{ transcript: string }>(db, "SELECT transcript FROM enrichment")!.transcript)).toEqual([]);
    vi.stubEnv("POOL_NOW", "2026-12-14T08:00:00Z");
    expect((await enrichTurn(db, enrichmentId)).message).toMatch(/agente de IA/);
    expect((await enrichTurn(db, enrichmentId, "Vivo en Madrid")).done).toBe(false);
  });

  it("startCall refuses an opted-out mentor", async () => {
    const { db, id } = levelC();
    const { enrichmentId } = book(db, id);
    optOut(db, { personId: id }, "request");
    await expect(startCall(db, enrichmentId, at("2026-12-14T08:00:00Z"))).rejects.toThrow("opted_out");
  });
});

describe("a booked call completes the mentor (Claude mocked)", () => {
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
    chatTurn.mockResolvedValueOnce("Hola, soy un agente de IA. ¿En qué ciudad vives?").mockResolvedValueOnce("Gracias. Resumen: Madrid. ¿Correcto? [FIN]");
    askJson.mockResolvedValueOnce(card);
    const { db, id } = levelC();
    expect(completeness(db, id).level).toBe("C");
    const { enrichmentId } = book(db, id);

    const now = at("2026-12-14T08:00:00Z");
    expect((await startCall(db, enrichmentId, now)).done).toBe(false);
    const last = await enrichTurn(db, enrichmentId, `Vivo en Madrid, llámame al ${PHONE} o al +34611222333`, now);
    expect(last.done).toBe(true);

    const draft = await finishEnrichment(db, enrichmentId);
    confirmEnrichment(db, enrichmentId, draft);
    expect(completeness(db, id).level).toBe("ready");
    expect(get(db, "SELECT status FROM enrichment")).toMatchObject({ status: "done" });
    expect(dueCalls(db, at("2026-12-14T09:00:00Z"))).toEqual([]);

    const sent = JSON.stringify([chatTurn.mock.calls, askJson.mock.calls]);
    expect(sent).not.toMatch(/611|222 ?333|600111|secret\.person|Secret Name|Acme/);
    expect(sent).toContain("[contacto omitido]");
    expect(JSON.stringify(all(db, "SELECT * FROM event"))).not.toMatch(/611|222333/);
  });
});
