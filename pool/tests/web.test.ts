import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { getSecret, get, all, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { makeToken, meetingLink, mentorLink, readMeetingToken, requestLink, stopLink } from "../src/links";
import { poolMentors } from "../src/mentors";
import { askScriptSource, callScriptSource } from "../src/pages";
import { acceptRequest, recordRequest, scheduleRequest } from "../src/requests";
import { optOut, personOptedOut } from "../src/suppression";
import type { DraftCard } from "../src/types";
import { handleMeeting, handleMentor } from "../src/web";
import { forgetMentors, mentorsForApp, setSharedDb } from "../src/appApi";
import { dbDescribe, memdb, mentorRow } from "./helpers";

const hasKey = vi.mocked(claude.hasKey);
const askJson = vi.mocked(claude.askJson);

beforeEach(() => {
  vi.clearAllMocks();
  hasKey.mockReturnValue(false);
  vi.stubEnv("PUBLIC_URL", "http://example.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setSharedDb(undefined);
});

// POOL_NOW in tests is 2026-12-12 (a Saturday, midnight UTC). Monday 14 Dec is CET (+01:00).
const MON_9 = "2026-12-14T09:00:00+01:00";

type Reply = { handled: boolean; status: number; headers: Record<string, string>; body: string };

/** A fake request and response, like node:http gives them. `body` is a form string or a JSON object. */
async function hit(db: Db, method: string, url: string, body?: string | object, handler: typeof handleMentor = handleMentor): Promise<Reply> {
  const raw = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const req = Object.assign(Readable.from(raw ? [Buffer.from(raw)] : []), {
    method,
    url,
    headers: { "content-type": typeof body === "object" ? "application/json" : "application/x-www-form-urlencoded" },
  }) as unknown as http.IncomingMessage;
  const out: Reply = { handled: false, status: 0, headers: {}, body: "" };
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
  out.handled = await handler(req, res as unknown as http.ServerResponse, db);
  return out;
}

const form = (o: Record<string, string | string[]>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString();
const pathOf = (link: string) => {
  const u = new URL(link);
  return u.pathname + u.search;
};
const title = (r: Reply) => /<title>(.*?)<\/title>/.exec(r.body)?.[1];
const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;

async function levelB(db: Db, name = "Ana Perez", over = {}) {
  await importRows(db, [mentorRow(name.replace(/\W/g, ""), { name, ...over })]);
  return idOf(db, name);
}

/** A new alumnus with only a current job (level C: no city, no dates). */
async function levelC(db: Db) {
  await importRows(db, [
    mentorRow("C", { name: "Carla Ruiz", emails: ["carla@example.com"], city: undefined, stages: undefined, current: { title: "Forward Deployed Engineer", area: "Tecnología", company: "Acme Corp", companyKind: "Empresa de software de IA" } }),
  ]);
  return idOf(db, "Carla Ruiz");
}

const ANSWERS = { helpTypes: ["Preparar entrevistas", "Revisar CV, portfolio o perfil"], topic: "De datos a consultoria", callsPerMonth: "3", audience: ["anyone", "same_city"] };

dbDescribe("signed links", () => {
  it("a link opens the person's page; any tampering is refused and changes nothing", async () => {
    const db = await memdb();
    const a = await levelB(db, "Ana Perez");
    const b = await levelB(db, "Beto Gil");
    const good = pathOf(await mentorLink(db, a));
    expect(good).toMatch(/^\/mentor\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect((await hit(db, "GET", good)).status).toBe(200);

    const [payload, sig] = good.slice("/mentor/".length).split(".");
    const otherPayload = pathOf(await mentorLink(db, b)).slice("/mentor/".length).split(".")[0];
    const forged = [
      `/mentor/${payload}.${sig.slice(0, -2)}${sig.endsWith("A") ? "BB" : "AA"}`, // altered signature
      `/mentor/${otherPayload}.${sig}`, // somebody else's id under my signature
      `/mentor/${payload}`, // no signature
      `/mentor/${payload}.`,
      `/mentor/${makeToken("another-secret", "m", a)}`, // signed with another secret
      `/mentor/${makeToken(await getSecret(db), "r", a)}`, // a request token is not a mentor token
      `/mentor/${a}`, // a bare id
      `/mentor/${"A".repeat(500)}.${"B".repeat(500)}`,
    ];
    for (const url of forged) {
      const r = await hit(db, "GET", url);
      expect(r.handled).toBe(true);
      expect(r.status, url).toBe(404);
      expect(r.body).not.toContain("Ana");
      const p = await hit(db, "POST", `${url}/optout`);
      expect(p.status, url).toBe(404);
      expect((await hit(db, "POST", `${url}/confirm`, form({ ...ANSWERS }))).status).toBe(404);
    }
    expect(await personOptedOut(db, a)).toBe(false);
    expect((await completeness(db, a)).level).toBe("B");
    // A request link used as a mentor link, and the other way round.
    const reqId = await recordRequest(db, { seekerId: "s1", mentorId: a });
    expect((await hit(db, "GET", pathOf(await requestLink(db, reqId, "accept")).replace("/mentor/r/", "/mentor/"))).status).toBe(404);
    expect((await hit(db, "GET", `/mentor/r/${makeToken(await getSecret(db), "m", a)}?a=accept`)).status).toBe(404);
  });

  it("handles only /mentor/ and says so", async () => {
    const db = await memdb();
    for (const url of ["/", "/api/mentors", "/mentor", "/mentorship/x", "/x/mentor/y"]) expect((await hit(db, "GET", url)).handled, url).toBe(false);
    const r = await hit(db, "GET", "/mentor/nope");
    expect(r.handled).toBe(true);
    expect(r.status).toBe(404);
  });

  it("the inline call script parses, and speaks and listens in English", () => {
    expect(() => new Function(callScriptSource)).not.toThrow();
    expect(callScriptSource.match(/lang = "en-GB"/g)).toHaveLength(2); // recognition and synthesis
    expect(callScriptSource).not.toMatch(/es-ES|[áéíóúñ¿¡]/);
  });
});

dbDescribe("level B page", () => {
  it("shows what we know and the three questions, prefilled, with the opt-out button and who we are", async () => {
    const db = await memdb();
    const id = await levelB(db, "Ana Perez", { mentor: { helpTypes: ["Preparar entrevistas"], topic: "Datos", audience: ["same_city"] } });
    const r = await hit(db, "GET", pathOf(await mentorLink(db, id)));
    expect(r.status).toBe(200);
    expect(title(r)).toBe("Routes: confirm your mentor profile");
    expect(r.headers["content-security-policy"]).toMatch(/script-src 'nonce-/);
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    expect(r.body).toContain("Hello Ana");
    expect(r.body).toContain('<html lang="en">');
    expect(r.body).not.toMatch(/[¿¡]|Hola|Gracias|charla/);
    expect(r.body).toContain("> Interview preparation</label>"); // a stored help type shows its English label
    expect(r.body).toContain("Grado en Ingenieria Industrial");
    expect(r.body).toContain("Consultor");
    expect(r.body).toContain('name="helpTypes" value="Preparar entrevistas" checked');
    expect(r.body).toContain('name="audience" value="same_city" checked');
    expect(r.body).toContain('value="Datos"');
    expect(r.body).toContain("want to receive more messages</button>");
    expect(r.body).toContain("AI assistant, not a person");
    expect(r.body).toContain("Your data comes from:");
    expect(r.body).not.toContain("<script"); // B needs no script
  });

  it("confirming moves the person to ready and refreshes the exported list", async () => {
    const db = await memdb();
    setSharedDb(db);
    const id = await levelB(db);
    expect((await mentorsForApp()).find((m) => m.id === id)?.capPerMonth).toBe(1);
    const path = pathOf(await mentorLink(db, id));
    const r = await hit(db, "POST", `${path}/confirm`, form(ANSWERS));
    expect(r.status).toBe(303);
    expect(r.headers.location).toBe(`${path}?m=saved`);
    expect((await completeness(db, id)).level).toBe("ready");
    expect(await get(db, "SELECT calls_per_month, topic FROM pool_mentor_profile WHERE person_id = ?", id)).toMatchObject({ calls_per_month: 3, topic: "De datos a consultoria" });
    expect((await mentorsForApp()).find((m) => m.id === id)?.capPerMonth).toBe(6); // the cache was dropped

    const page = await hit(db, "GET", `${path}?m=saved`);
    expect(title(page)).toBe("Routes: thank you");
    expect(page.body).toContain("Done, we have saved");
    // Pausing from the ready page keeps the other answers.
    expect((await hit(db, "POST", `${path}/calls`, form({ callsPerMonth: "0" }))).headers.location).toBe(`${path}?m=saved`);
    expect(await get(db, "SELECT calls_per_month, topic, audience FROM pool_mentor_profile WHERE person_id = ?", id)).toMatchObject({ calls_per_month: 0, topic: "De datos a consultoria", audience: '["anyone","same_city"]' });
  });

  it("refuses answers outside the choices and does not echo the query string", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const path = pathOf(await mentorLink(db, id));
    for (const bad of [{ ...ANSWERS, callsPerMonth: "7" }, { ...ANSWERS, audience: [] as string[] }, { ...ANSWERS, helpTypes: ["Hackear"] }, { ...ANSWERS, callsPerMonth: "" }]) {
      expect((await hit(db, "POST", `${path}/confirm`, form(bad))).headers.location, JSON.stringify(bad)).toBe(`${path}?m=invalid`);
    }
    expect((await completeness(db, id)).level).toBe("B");
    expect((await hit(db, "GET", `${path}?m=invalid`)).body).toContain("Check your answers");
    const echo = await hit(db, "GET", `${path}?m=%3Cscript%3Ealert(1)%3C/script%3E`);
    expect(echo.status).toBe(200);
    expect(echo.body).not.toContain("alert(1)");
    expect((await hit(db, "GET", `${path}?m=constructor`)).body).not.toContain('role="status"');
  });

  it("a name, a job title and a community name with markup render inert", async () => {
    const db = await memdb();
    await importRows(
      db,
      [
        mentorRow("X", {
          source: "community:evil",
          name: "<script>alert(1)</script> Mal",
          education: [{ degree: "<b>Grado</b>", university: '"><img src=x onerror=alert(3)>' }],
          stages: [
            { title: "<img src=x onerror=alert(2)>", area: "Tecnología", companyKind: "<i>Banco</i>", from: "2018-09", to: "2021-02" },
            { title: "Consultor", area: "Derecho y consultoría", from: "2021-03", to: null },
          ],
          membership: { community: "evil", kind: "alumnus" },
        }),
      ],
      [{ id: "evil", kind: "university", name: "<b>Uni</b>", provides: "mentors" }],
    );
    const id = (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id;
    const r = await hit(db, "GET", pathOf(await mentorLink(db, id)));
    expect(r.status).toBe(200);
    for (const raw of ["<script>alert", "<img src=x", "<b>Grado", "<i>Banco", "<b>Uni"]) expect(r.body, raw).not.toContain(raw);
    for (const safe of ["&lt;script&gt;alert(1)&lt;/script&gt;", "&lt;img src=x onerror=alert(2)&gt;", "&lt;b&gt;Uni&lt;/b&gt;"]) expect(r.body, safe).toContain(safe);
    // The only inert-looking markup left is the page's own: no event-handler attribute reaches an element.
    expect(r.body).not.toMatch(/<[^>]*\sonerror=/);
  });

  it("refuses a body over 64 KB", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r = await hit(db, "POST", `${pathOf(await mentorLink(db, id))}/confirm`, form({ ...ANSWERS, topic: "x".repeat(70_000) }));
    expect(r.status).toBe(413);
    expect((await completeness(db, id)).level).toBe("B");
  });
});

dbDescribe("level C: booking and the browser call", () => {
  it("offers slots, needs consent and a valid phone, then books", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    const page = await hit(db, "GET", path);
    expect(title(page)).toBe("Routes: book your call");
    expect(page.body).toContain("the city you live in");
    expect(page.body).toContain(`value="${MON_9}"`); // proposeSlots, weekdays only
    expect(page.body).toContain('name="phone"');
    expect(page.body).toContain('name="consent"');
    expect(page.body).toContain("only at the time you choose");

    const book = (o: Record<string, string>) => hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes", ...o }));
    expect((await book({ consent: "" })).headers.location).toBe(`${path}?m=consent`);
    expect((await book({ phone: "123" })).headers.location).toBe(`${path}?m=bad_phone`);
    expect((await book({ when: "2026-12-13T10:00:00+01:00" })).headers.location).toBe(`${path}?m=bad_slot`); // a Sunday
    expect(await all(db, "SELECT * FROM pool_enrichment")).toHaveLength(0);

    expect((await book({})).headers.location).toBe(`${path}?m=booked`);
    expect(await get(db, "SELECT channel, scheduled_for, status FROM pool_enrichment")).toMatchObject({ channel: "web_voice", scheduled_for: MON_9, status: "open" });
    const booked = await hit(db, "GET", path);
    expect(title(booked)).toBe("Routes: your call");
    expect(booked.body).toContain("You have a call booked");
    expect(booked.body).toContain("Monday");
    expect(booked.body).toContain("Cancel the call");
    expect(booked.body).not.toContain('id="start"'); // not due yet
    expect(booked.body).not.toMatch(/611|222333/); // the page never shows the phone back

    expect((await hit(db, "POST", `${path}/call/start`, {})).status).toBe(409); // too early: the rule holds server-side
    expect((await hit(db, "POST", `${path}/cancel`, "")).headers.location).toBe(`${path}?m=cancelled`);
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "abandoned" });
    expect(title(await hit(db, "GET", path))).toBe("Routes: book your call");
  });

  it("POOL_CALL_WEEKENDS=1 offers weekend slots", async () => {
    const db = await memdb();
    const id = await levelC(db);
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    const r = await hit(db, "GET", pathOf(await mentorLink(db, id)));
    expect(r.body).toContain('value="2026-12-12T09:00:00+01:00"');
    expect(r.body).toContain("Saturday");
  });

  it("a mocked-Claude call moves the person from C to ready", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));

    vi.stubEnv("POOL_NOW", "2026-12-14T08:55:00+01:00"); // 5 minutes before the booked time
    const due = await hit(db, "GET", path);
    expect(due.body).toContain('id="start"');
    expect(due.body).toContain("Start the call");
    expect(due.body).toMatch(/<script nonce="[^"]+">/);
    expect(due.body).toContain(">Speak<"); // voice button, next to the text box
    expect(due.body).toContain('id="text"');

    let r = await hit(db, "POST", `${path}/call/start`, {});
    expect(r.status).toBe(200);
    let turn = JSON.parse(r.body) as { message: string; done: boolean };
    expect(turn.done).toBe(false);
    for (let i = 0; i < 12 && !turn.done; i++) {
      r = await hit(db, "POST", `${path}/call/turn`, { text: "Respuesta de prueba" });
      expect(r.status).toBe(200);
      turn = JSON.parse(r.body);
    }
    expect(turn.done).toBe(true);
    expect((await hit(db, "POST", `${path}/call/turn`, { text: "" })).status).toBe(400);

    const card: DraftCard = {
      education: ["Grado en Ingenieria Industrial"],
      stages: [{ title: "Forward Deployed Engineer", companyKind: "Empresa de software de IA", city: "Madrid", from: "2022-01", to: null }],
      city: "Madrid",
      helpTypes: ["Preparar entrevistas"],
      topic: "Entrar en IA aplicada",
      callsPerMonth: 2,
      audience: ["anyone"],
    };
    hasKey.mockReturnValue(true);
    askJson.mockResolvedValue(card);
    const fin = JSON.parse((await hit(db, "POST", `${path}/call/finish`, {})).body);
    expect(fin).toMatchObject({ fallback: false, card: { city: "Madrid" } });
    expect(JSON.stringify(askJson.mock.calls)).not.toMatch(/Carla|carla@|611|222333|Acme/); // Claude never sees a name, contact or company

    // Bad cards are a 400, not a crash inside the pool.
    for (const bad of [{ ...card, stages: [{ title: 7 }] }, { ...card, callsPerMonth: 9 }, { ...card, helpTypes: "x" }, null, "x"]) {
      expect((await hit(db, "POST", `${path}/call/confirm`, { card: bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await completeness(db, id)).level).toBe("C");

    const done = await hit(db, "POST", `${path}/call/confirm`, { card });
    expect(done.status).toBe(200);
    expect(JSON.parse(done.body)).toEqual({ ok: true, level: "ready" });
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "done" });
    expect(title(await hit(db, "GET", path))).toBe("Routes: thank you");
    expect((await hit(db, "POST", `${path}/call/turn`, { text: "otra" })).status).toBe(409); // the booking is over
  });

  it("without a key the card is the known data, to edit by hand", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));
    vi.stubEnv("POOL_NOW", "2026-12-14T09:05:00+01:00");
    await hit(db, "POST", `${path}/call/start`, {});
    const fin = JSON.parse((await hit(db, "POST", `${path}/call/finish`, {})).body);
    expect(fin.fallback).toBe(true);
    expect(fin.card.education).toEqual(["Grado en Ingenieria Industrial"]);
    expect(fin.card.stages).toHaveLength(1);
    // A call that already began can be continued after the window; a new one cannot start 31 minutes late.
    vi.stubEnv("POOL_NOW", "2026-12-14T09:45:00+01:00");
    expect((await hit(db, "GET", path)).body).toContain("Continue the call");
  });

  it("a booking more than 30 minutes late is expired: the page asks for a new time and the call cannot start", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));
    vi.stubEnv("POOL_NOW", "2026-12-14T10:00:00+01:00");
    const r = await hit(db, "GET", path);
    expect(r.body).toContain("has already passed");
    expect(r.body).not.toContain('id="start"');
    expect((await hit(db, "POST", `${path}/call/start`, {})).status).toBe(409);
  });
});

dbDescribe("request links and opt-out", () => {
  const answerPath = (link: string) => `${pathOf(link).split("?")[0]}/answer`;

  it("opening an accept or decline link changes nothing (mail scanners prefetch links): it asks, and the answer is a POST", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: id });
    const accept = await requestLink(db, r1, "accept");
    for (const link of [accept, accept, await requestLink(db, r1, "decline")]) {
      const page = await hit(db, "GET", pathOf(link));
      expect(page.status).toBe(200);
      expect(page.body).toContain(`action="${answerPath(link)}"`);
      expect(page.body).toContain('value="accept"');
      expect(page.body).toContain('value="decline"');
      expect(page.body).not.toContain("Thank you for accepting");
    }
    expect(await get(db, "SELECT status, answered_at FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "sent", answered_at: null });
    expect(await all(db, "SELECT type FROM pool_event WHERE type IN ('accepted', 'declined')")).toHaveLength(0);
    expect((await hit(db, "GET", answerPath(accept))).status).toBe(405); // the answer endpoint takes POST only
  });

  it("accept and decline (POST) set the request status; a second answer never flips it", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: id });
    const accept = await requestLink(db, r1, "accept");
    const ok = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 }));
    expect(ok.status).toBe(200);
    expect(title(ok)).toBe("Routes: thank you for your answer");
    expect(ok.body).toContain("Thank you for accepting");
    expect(ok.body).toContain("want to receive more messages</button>");
    expect(ok.body).toMatch(/href="\/mentor\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"/); // back to the mentor's own page
    expect(await get(db, "SELECT status, answered_at FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "accepted", answered_at: "2026-12-12" });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'accepted'")).toHaveLength(1);

    const again = await hit(db, "POST", answerPath(accept), "a=decline");
    expect(again.body).toContain("You had already accepted");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "accepted" });
    // Opening the link of an answered request shows the answer and no buttons.
    const reopened = await hit(db, "GET", pathOf(accept));
    expect(reopened.body).toContain("You had already accepted");
    expect(reopened.body).not.toContain('value="decline"');

    const r2 = await recordRequest(db, { seekerId: "s2", mentorId: id });
    const declined = await hit(db, "POST", answerPath(await requestLink(db, r2, "decline")), "a=decline");
    expect(declined.body).toContain("no reason is needed");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r2)).toMatchObject({ status: "declined" });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'declined'")).toHaveLength(1);
  });

  it("an opted-out mentor cannot accept or decline: the request stays open and expires", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: id });
    const r2 = "r_second"; // a second open request (the cap would stop recordRequest)
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) VALUES (?, 's2', ?, 'sent', '2026-12-12')", r2, id);
    await optOut(db, { personId: id }, "manual");
    const refused = await hit(db, "POST", answerPath(await requestLink(db, r1, "accept")), "a=accept");
    expect(title(refused)).toBe("Routes: we will not write to you again");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "sent" });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'accepted'")).toHaveLength(0);
    await hit(db, "POST", answerPath(await requestLink(db, r2, "decline")), "a=decline");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r2)).toMatchObject({ status: "sent" });
    expect(title(await hit(db, "GET", pathOf(await requestLink(db, r2, "accept"))))).toBe("Routes: we will not write to you again"); // no buttons either
  });

  it("refuses a tampered request link, a missing or bad answer and a wrong method", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: id });
    const link = await requestLink(db, r1, "accept");
    const ok = pathOf(link);
    const bad = ok.replace(/\.(.)/, (_, c) => `.${c === "A" ? "B" : "A"}`);
    expect((await hit(db, "GET", bad)).status).toBe(404);
    expect((await hit(db, "POST", bad.split("?")[0] + "/answer", "a=accept")).status).toBe(404);
    expect((await hit(db, "GET", ok.replace("?a=accept", "?a=maybe"))).status).toBe(400);
    expect((await hit(db, "GET", ok.replace("?a=accept", ""))).status).toBe(400);
    expect((await hit(db, "POST", ok, "")).status).toBe(405);
    expect((await hit(db, "POST", answerPath(link), "a=maybe")).status).toBe(400);
    expect((await hit(db, "POST", answerPath(link), "")).status).toBe(400);
    expect((await hit(db, "GET", `/mentor/r/${makeToken(await getSecret(db), "r", "r_missing")}?a=accept`)).status).toBe(404);
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "sent" });
  });

  it("opting out from the page: global, cancels a booked call, stops the pages and the export", async () => {
    const db = await memdb();
    setSharedDb(db);
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));
    const r = await hit(db, "POST", `${path}/optout`, "");
    expect(r.status).toBe(303);
    expect(await personOptedOut(db, id)).toBe(true);
    expect(await get(db, "SELECT origin FROM pool_suppression WHERE person_id = ? LIMIT 1", id)).toMatchObject({ origin: "stop_link" });
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "abandoned" });

    const page = await hit(db, "GET", path);
    expect(title(page)).toBe("Routes: we will not write to you again");
    expect(page.body).not.toContain('name="phone"');
    // Nothing else works for an opted-out person.
    expect((await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }))).headers.location).toBe(path);
    expect(await all(db, "SELECT * FROM pool_enrichment WHERE status = 'open'")).toHaveLength(0);
    expect((await hit(db, "POST", `${path}/call/turn`, { text: "hola" })).status).toBe(403);
    expect((await poolMentors(db)).every((m) => m.id !== id || m.optedOut)).toBe(true);
  });

  it("opting out from a request email opts out the mentor", async () => {
    const db = await memdb();
    const id = await levelB(db);
    const r1 = await recordRequest(db, { seekerId: "s1", mentorId: id });
    const link = pathOf(await requestLink(db, r1, "accept"));
    const out = await hit(db, "POST", link.split("?")[0] + "/optout", "");
    expect(out.status).toBe(200);
    expect(title(out)).toBe("Routes: we will not write to you again");
    expect(await personOptedOut(db, id)).toBe(true);
  });
});

dbDescribe("request answer: slots, stop page and meeting page", () => {
  const MON_9_30 = "2026-12-14T09:30:00+01:00";
  const MON_10 = "2026-12-14T10:00:00+01:00";
  const answerPath = (link: string) => `${pathOf(link).split("?")[0]}/answer`;
  const statusOf = async (db: Db, id: string) => (await get<{ status: string }>(db, "SELECT status FROM pool_request WHERE id = ?", id))!.status;

  async function pending(db: Db) {
    const id = await levelB(db);
    const r = await recordRequest(db, { seekerId: "s1", mentorId: id });
    return { id, r, accept: await requestLink(db, r, "accept") };
  }

  it("the ask page has two forms: accept with the slots and the data-sharing line, decline with one button", async () => {
    const db = await memdb();
    const { accept } = await pending(db);
    const page = await hit(db, "GET", pathOf(accept));
    expect(page.status).toBe(200);
    expect(page.body.match(/<form /g)).toHaveLength(3); // accept, decline, and the footer's stop button
    expect(page.body).toContain("If you accept, we will share your name and your email with this person and send you both an email with the time and the link to the chat.");
    expect(page.body).toContain("When suits you? Pick one or more times (Madrid time). Each chat lasts 30 minutes.");
    // POOL_NOW is Saturday 12 Dec, weekends off: Mon 14 to Fri 18 and Mon 21 to Fri 25, 22 half hours each.
    expect(page.body.match(/name="slot"/g)).toHaveLength(220);
    expect(page.body).toContain(`name="slot" value="${MON_9}"`);
    expect(page.body).toMatch(/<button type="submit" name="a" value="accept">Yes, I accept<\/button>/);
    expect(page.body).toMatch(/<button type="submit" name="a" value="decline" class="secondary">No, thanks<\/button>/);
    const decline = await hit(db, "GET", pathOf(await requestLink(db, (await get<{ id: string }>(db, "SELECT id FROM pool_request"))!.id, "decline")));
    expect(decline.body).toMatch(/<button type="submit" name="a" value="decline">No, thanks<\/button>/); // the suggested one is the filled button
    expect(decline.body).toMatch(/value="accept" class="secondary"/);
  });

  it("accepting stores the slots and shows the new thank-you text; the status becomes accepted", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    const ok = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: [MON_10, MON_9] }));
    expect(ok.status).toBe(200);
    expect(ok.body).toContain("Thank you for accepting. When this person picks one of your times, you will both get an email with the time and the link to the chat.");
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "accepted", slots: JSON.stringify([MON_9, MON_10]) });
  });

  it("accepting with no slot, too many slots or a bad slot keeps the request pending and shows the error", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    const none = await hit(db, "POST", answerPath(accept), form({ a: "accept" }));
    expect(none.status).toBe(200);
    expect(none.body).toContain("Pick at least one time.");
    expect(none.body).toContain('name="slot"'); // the ask page again
    expect(none.body).not.toContain("Thank you for accepting");
    expect(await statusOf(db, r)).toBe("sent");
    const many = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: [MON_9, MON_9_30, MON_10, "2026-12-14T10:30:00+01:00", "2026-12-14T11:00:00+01:00", "2026-12-14T11:30:00+01:00", "2026-12-14T12:00:00+01:00"] }));
    expect(many.body).toContain("Choose at most 5 times.");
    const bad = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: [MON_9, "2026-12-14T09:10:00+01:00"] }));
    expect(bad.body).toContain("One of the times is no longer valid; choose another one.");
    expect(bad.body.match(/<input [^>]*>/g)!.find((t) => t.includes(`value="${MON_9}"`))).toMatch(/ checked>$/); // the valid one stays picked
    expect(bad.body.match(/ checked>/g)).toHaveLength(1);
    expect(await get(db, "SELECT status, slots, answered_at FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "sent", slots: null, answered_at: null });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'accepted'")).toHaveLength(0);
  });

  it("the calendar: two weeks of day columns, booked Routes chats as grey blocks without names, past cells not pickable", async () => {
    vi.stubEnv("POOL_NOW", "2026-12-14T12:40:00+01:00"); // Monday 14 Dec, 12:40 in Madrid
    const db = await memdb();
    const { id, accept } = await pending(db);
    const other = await levelB(db, "Beto Gil");
    const booked = (rid: string, mentor: string, when: string, cancelled: string | null = null) =>
      run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, slots, scheduled_for, scheduled_at, cancelled_at) VALUES (?, 'seeker-xyz', ?, 'accepted', '2026-12-01', ?, ?, '2026-12-02T10:00:00.000Z', ?)", rid, mentor, JSON.stringify([when]), when, cancelled);
    await booked("r_busy", id, "2026-12-15T10:00:00+01:00");
    await booked("r_gone", id, "2026-12-15T11:00:00+01:00", "2026-12-03T10:00:00.000Z");
    await booked("r_else", other, "2026-12-15T12:00:00+01:00");
    const page = await hit(db, "GET", pathOf(accept));
    expect(page.status).toBe(200);
    expect(page.body.match(/<h2 id="wk-\d-t">/g)).toHaveLength(2);
    expect(page.body).toContain('<h2 id="wk-0-t">14 - 18 December</h2>');
    expect(page.body).toContain('<h2 id="wk-1-t">21 - 25 December</h2>');
    expect(page.body).toContain('<div class="dh t"><span class="wd">Mon</span> <span class="dn">14</span></div>');
    expect(page.body.match(/class="cal d5"/g)).toHaveLength(2);
    // Busy: one grey block, the cancelled chat and another mentor's chat are free, nothing about the other seeker.
    expect(page.body.match(/>Routes chat</g)).toHaveLength(1);
    expect(page.body).toContain("Tuesday 15 December, 10:00, already booked");
    expect(page.body).not.toContain('value="2026-12-15T10:00:00+01:00"');
    expect(page.body).toContain('value="2026-12-15T11:00:00+01:00"');
    expect(page.body).toContain('value="2026-12-15T12:00:00+01:00"');
    expect(page.body).not.toContain("seeker-xyz");
    // Past: 09:00 to 12:30 today are hatched, 13:00 is the first pickable cell.
    expect(page.body).not.toContain(`value="${MON_9}"`);
    expect(page.body.match(/ off" aria-hidden="true">/g)).toHaveLength(8);
    expect(page.body).toContain('<input type="checkbox" name="slot" value="2026-12-14T13:00:00+01:00" aria-label="Monday 14 December, 13:00" data-short="Mon 14, 13:00">');
    expect(page.body.match(/name="slot"/g)).toHaveLength(220 - 8 - 1);
    // The CSP holds: no inline style or handler attributes, every script and style carries the page nonce.
    const nonce = /'nonce-([^']+)'/.exec(page.headers["content-security-policy"])![1];
    expect(page.body).not.toMatch(/\sstyle=/);
    expect(page.body).not.toMatch(/\son[a-z]+=/);
    const tags = page.body.match(/<(script|style)\b[^>]*>/g)!;
    expect(tags.length).toBeGreaterThanOrEqual(2);
    for (const t of tags) expect(t).toContain(`nonce="${nonce}"`);
    expect(page.body).toContain('data-max="5"');
    expect(() => new Function(askScriptSource)).not.toThrow();
    // A value straight from the page is what acceptRequest takes.
    const cell = /name="slot" value="([^"]+)"/.exec(page.body)![1];
    const ok = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: cell }));
    expect(ok.body).toContain("Thank you for accepting");
  });

  it("with weekends on (Railway) every day of the two weeks is a column, starting today", async () => {
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    vi.stubEnv("POOL_NOW", "2026-12-13T12:40:00+01:00"); // Sunday 13 Dec, the demo
    const db = await memdb();
    const { accept } = await pending(db);
    const page = await hit(db, "GET", pathOf(accept));
    expect(page.body).toContain('<h2 id="wk-0-t">13 - 19 December</h2>');
    expect(page.body).toContain('<h2 id="wk-1-t">20 - 26 December</h2>');
    expect(page.body.match(/class="cal d7"/g)).toHaveLength(2);
    expect(page.body).toContain('<div class="dh t"><span class="wd">Sun</span> <span class="dn">13</span></div>');
    expect(page.body.match(/name="slot"/g)).toHaveLength(14 * 22 - 8);
    expect(page.body).toContain('aria-label="Sunday 13 December, 14:00"');
  });

  it("an answered request stays answered, and a decline needs no slot", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    await hit(db, "POST", answerPath(accept), form({ a: "decline" }));
    expect(await statusOf(db, r)).toBe("declined");
    const again = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 }));
    expect(again.body).toContain("You had already said no");
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "declined", slots: null });
  });

  it("the profile link (the m token) shows only right after the mentor's own first answer, never when an answered request is opened again", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    const profileLink = /href="\/mentor\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"/;
    const first = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 }));
    expect(first.body).toContain("Review or complete your mentor profile");
    expect(first.body).toMatch(profileLink);
    for (const again of [await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 })), await hit(db, "GET", pathOf(accept)), await hit(db, "POST", answerPath(accept), "a=decline")]) {
      expect(again.body).toContain("You had already accepted");
      expect(again.body).not.toContain("Review or complete your mentor profile");
      expect(again.body).not.toMatch(profileLink);
    }
    expect(await statusOf(db, r)).toBe("accepted");
  });

  it("a decline after an accept leaves the request accepted and logs no declined event", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 }));
    const late = await hit(db, "POST", answerPath(await requestLink(db, r, "decline")), "a=decline");
    expect(late.body).toContain("You had already accepted");
    expect(await statusOf(db, r)).toBe("accepted");
    expect(await all(db, "SELECT 1 FROM pool_event WHERE type = 'declined'")).toHaveLength(0);
  });

  it("slots that passed while the page was open are dropped; with none left the page asks again and the request stays sent", async () => {
    const db = await memdb();
    const { r, accept } = await pending(db);
    const PAST = "2026-12-11T09:00:00+01:00"; // POOL_NOW is Saturday 12 Dec, 00:00 UTC
    const onlyPast = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: [PAST, "2026-12-10T10:00:00+01:00"] }));
    expect(onlyPast.status).toBe(200);
    expect(onlyPast.body).toContain("The times you picked have already passed; choose others.");
    expect(onlyPast.body).toContain('name="slot"'); // the ask page again
    expect(onlyPast.body.match(/name="slot"/g)).toHaveLength(220);
    expect(onlyPast.body).not.toContain("Thank you for accepting");
    expect(await get(db, "SELECT status, slots, answered_at FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "sent", slots: null, answered_at: null });
    // A mix: the past one is dropped, the rest is stored.
    const mixed = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: [PAST, MON_10, MON_9] }));
    expect(mixed.body).toContain("Thank you for accepting");
    expect(await get(db, "SELECT status, slots FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "accepted", slots: JSON.stringify([MON_9, MON_10]) });
  });

  it("an opted-out mentor accepts nothing even with valid slots", async () => {
    const db = await memdb();
    const { id, r, accept } = await pending(db);
    await optOut(db, { personId: id }, "manual");
    const refused = await hit(db, "POST", answerPath(accept), form({ a: "accept", slot: MON_9 }));
    expect(title(refused)).toBe("Routes: we will not write to you again");
    expect(await statusOf(db, r)).toBe("sent");
  });

  it("GET on a stop link shows one confirmation button and opts nobody out; only the POST does", async () => {
    const db = await memdb();
    const { id, r } = await pending(db);
    const stops = [pathOf(await stopLink(db, r)), `${pathOf(await mentorLink(db, id))}/optout`];
    for (const stop of stops) {
      const page = await hit(db, "GET", stop);
      expect(page.status).toBe(200);
      expect(page.body).toContain("Don't want to receive more messages from Routes?");
      expect(page.body.match(/<form /g)).toHaveLength(1);
      expect(page.body).toContain(`<form method="post" action="${stop}">`);
      expect(page.body).toContain(`<button type="submit" class="stop">I don't want to receive more messages</button>`);
      expect(await personOptedOut(db, id)).toBe(false);
      expect(await all(db, "SELECT 1 FROM pool_suppression")).toHaveLength(0);
    }
    expect((await hit(db, "PUT", stops[0])).status).toBe(405);
    expect(await personOptedOut(db, id)).toBe(false);
    expect(title(await hit(db, "POST", stops[0], ""))).toBe("Routes: we will not write to you again");
    expect(await personOptedOut(db, id)).toBe(true);
    const other = await levelB(db, "Beto Gil");
    expect((await hit(db, "POST", `${pathOf(await mentorLink(db, other))}/optout`, "")).status).toBe(303);
    expect(await personOptedOut(db, other)).toBe(true);
    // A bad token is the same 404 on GET.
    expect((await hit(db, "GET", `/mentor/r/${makeToken("another-secret", "r", r)}/optout`)).status).toBe(404);
  });

  it("token kinds: a v token is a 404 on every /mentor/ route, an r or m token a 404 on /reunion/", async () => {
    const db = await memdb();
    const { id, r } = await pending(db);
    const secret = await getSecret(db);
    const v = makeToken(secret, "v", r);
    for (const url of [`/mentor/${v}`, `/mentor/${v}/optout`, `/mentor/r/${v}?a=accept`, `/mentor/r/${v}/optout`, `/mentor/r/${v}/answer`]) {
      for (const method of ["GET", "POST"]) expect((await hit(db, method, url, method === "POST" ? "a=decline" : undefined)).status, `${method} ${url}`).toBe(404);
    }
    expect(await statusOf(db, r)).toBe("sent");
    expect(await personOptedOut(db, id)).toBe(false);
    await acceptRequest(db, r, [MON_9]);
    for (const wrong of [makeToken(secret, "r", r), makeToken(secret, "m", id), makeToken(secret, "m", r), makeToken("another-secret", "v", r), `${v.slice(0, -2)}AA`, "x", `${"A".repeat(500)}.${"B".repeat(500)}`]) {
      const reply = await hit(db, "GET", `/reunion/${wrong}`, undefined, handleMeeting);
      expect(reply.handled).toBe(true);
      expect(reply.status, wrong).toBe(404);
    }
    expect(await readMeetingToken(db, v)).toBe(r);
    expect(await readMeetingToken(db, makeToken(secret, "r", r))).toBeNull();
    expect(await readMeetingToken(db, makeToken(secret, "m", id))).toBeNull();
    expect(await readMeetingToken(db, "garbage")).toBeNull();
    expect((await hit(db, "GET", pathOf(await meetingLink(db, r)), undefined, handleMentor)).handled).toBe(false); // /reunion/ is not a /mentor/ URL
  });

  it("links: meetingLink and stopLink build the documented URLs", async () => {
    const db = await memdb();
    const { r } = await pending(db);
    expect(await meetingLink(db, r)).toMatch(/^http:\/\/example\.test\/reunion\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(await stopLink(db, r)).toMatch(/^http:\/\/example\.test\/mentor\/r\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\/optout$/);
  });

  it("the meeting page shows the time or 'no hora yet', with no names or contacts, and 404s for a request that is not accepted", async () => {
    const db = await memdb();
    const { r } = await pending(db);
    const path = pathOf(await meetingLink(db, r));
    expect((await hit(db, "GET", path, undefined, handleMeeting)).status).toBe(404); // still pending: nothing to show
    await acceptRequest(db, r, [MON_9, MON_10]);
    const open = await hit(db, "GET", path, undefined, handleMeeting);
    expect(open.status).toBe(200);
    expect(title(open)).toBe("Routes: Your chat");
    expect(open.body).toContain("There is no time yet.");
    expect((await hit(db, "GET", `${path}/llamada`, undefined, handleMeeting)).body).not.toContain("external_api.js"); // no call before a time
    await scheduleRequest(db, { requestId: r, seekerId: "s1", when: MON_10 });
    const set = await hit(db, "GET", path, undefined, handleMeeting);
    expect(title(set)).toBe("Routes: your chat");
    expect(set.body).toContain("Monday 14 December, 10:00");
    expect(set.body).toContain("Madrid time");
    // The call opens inside Routes (decision 672): «Join the call» -> /reunion/<token>/llamada, Jitsi embedded there.
    expect(set.body).toContain(`<a class="button" href="${path}/llamada">Join the call</a>`);
    const live = await hit(db, "GET", `${path}/llamada`, undefined, handleMeeting);
    expect(live.status).toBe(200);
    expect(live.body).toContain("https://meet.jit.si/external_api.js");
    expect(live.body).toMatch(/"room":"Routes-[0-9a-f]{16}"/);
    expect(live.body).toContain(`"back":"${path}"`);
    expect(set.body).not.toContain("There is no time yet.");
    expect(set.body).not.toContain("want to receive more messages</button>"); // footer off
    const shown = set.body.replace(/<style[\s\S]*?<\/style>/, ""); // the style tokens (--s1, --s2…) are not data
    for (const secret of ["Ana", "Perez", "example.com", "s1"]) expect(shown).not.toContain(secret);
    expect((await hit(db, "POST", path, "", handleMeeting)).status).toBe(405);
    expect((await hit(db, "GET", `${path}/extra`, undefined, handleMeeting)).status).toBe(404);
    expect((await hit(db, "GET", "/other", undefined, handleMeeting)).handled).toBe(false);
    // A declined request answers like a missing one.
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at) SELECT 'r_dec', 's2', mentor_id, 'declined', created_at FROM pool_request WHERE id = ?", r);
    expect((await hit(db, "GET", pathOf(await meetingLink(db, "r_dec")), undefined, handleMeeting)).status).toBe(404);
  });
});
