import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { getSecret, get, all, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { makeToken, mentorLink, requestLink } from "../src/links";
import { poolMentors } from "../src/mentors";
import { callScriptSource } from "../src/pages";
import { recordRequest } from "../src/requests";
import { optOut, personOptedOut } from "../src/suppression";
import type { DraftCard } from "../src/types";
import { handleMentor } from "../src/web";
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
async function hit(db: Db, method: string, url: string, body?: string | object): Promise<Reply> {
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
  out.handled = await handleMentor(req, res as unknown as http.ServerResponse, db);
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

  it("the inline call script parses", () => {
    expect(() => new Function(callScriptSource)).not.toThrow();
  });
});

dbDescribe("level B page", () => {
  it("shows what we know and the three questions, prefilled, with the opt-out button and who we are", async () => {
    const db = await memdb();
    const id = await levelB(db, "Ana Perez", { mentor: { helpTypes: ["Preparar entrevistas"], topic: "Datos", audience: ["same_city"] } });
    const r = await hit(db, "GET", pathOf(await mentorLink(db, id)));
    expect(r.status).toBe(200);
    expect(title(r)).toBe("Routes: confirma tu perfil de mentor");
    expect(r.headers["content-security-policy"]).toMatch(/script-src 'nonce-/);
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    expect(r.body).toContain("Hola, Ana");
    expect(r.body).toContain("Grado en Ingenieria Industrial");
    expect(r.body).toContain("Consultor");
    expect(r.body).toContain('name="helpTypes" value="Preparar entrevistas" checked');
    expect(r.body).toContain('name="audience" value="same_city" checked');
    expect(r.body).toContain('value="Datos"');
    expect(r.body).toContain("No quiero recibir más mensajes");
    expect(r.body).toContain("agente de IA, no una persona");
    expect(r.body).toContain("Tus datos vienen de:");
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
    expect(title(page)).toBe("Routes: gracias");
    expect(page.body).toContain("Listo, hemos guardado");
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
    expect((await hit(db, "GET", `${path}?m=invalid`)).body).toContain("Revisa tus respuestas");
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
    expect(title(page)).toBe("Routes: agenda tu llamada");
    expect(page.body).toContain("la ciudad en la que vives");
    expect(page.body).toContain(`value="${MON_9}"`); // proposeSlots, weekdays only
    expect(page.body).toContain('name="phone"');
    expect(page.body).toContain('name="consent"');
    expect(page.body).toContain("solo a la hora que tú elijas");

    const book = (o: Record<string, string>) => hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes", ...o }));
    expect((await book({ consent: "" })).headers.location).toBe(`${path}?m=consent`);
    expect((await book({ phone: "123" })).headers.location).toBe(`${path}?m=bad_phone`);
    expect((await book({ when: "2026-12-13T10:00:00+01:00" })).headers.location).toBe(`${path}?m=bad_slot`); // a Sunday
    expect(await all(db, "SELECT * FROM pool_enrichment")).toHaveLength(0);

    expect((await book({})).headers.location).toBe(`${path}?m=booked`);
    expect(await get(db, "SELECT channel, scheduled_for, status FROM pool_enrichment")).toMatchObject({ channel: "web_voice", scheduled_for: MON_9, status: "open" });
    const booked = await hit(db, "GET", path);
    expect(title(booked)).toBe("Routes: tu llamada");
    expect(booked.body).toContain("Tienes una llamada reservada");
    expect(booked.body).toContain("lunes");
    expect(booked.body).toContain("Cancelar la llamada");
    expect(booked.body).not.toContain('id="start"'); // not due yet
    expect(booked.body).not.toMatch(/611|222333/); // the page never shows the phone back

    expect((await hit(db, "POST", `${path}/call/start`, {})).status).toBe(409); // too early: the rule holds server-side
    expect((await hit(db, "POST", `${path}/cancel`, "")).headers.location).toBe(`${path}?m=cancelled`);
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "abandoned" });
    expect(title(await hit(db, "GET", path))).toBe("Routes: agenda tu llamada");
  });

  it("POOL_CALL_WEEKENDS=1 offers weekend slots", async () => {
    const db = await memdb();
    const id = await levelC(db);
    vi.stubEnv("POOL_CALL_WEEKENDS", "1");
    const r = await hit(db, "GET", pathOf(await mentorLink(db, id)));
    expect(r.body).toContain('value="2026-12-12T09:00:00+01:00"');
    expect(r.body).toContain("sábado");
  });

  it("a mocked-Claude call moves the person from C to ready", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));

    vi.stubEnv("POOL_NOW", "2026-12-14T08:55:00+01:00"); // 5 minutes before the booked time
    const due = await hit(db, "GET", path);
    expect(due.body).toContain('id="start"');
    expect(due.body).toContain("Empezar llamada");
    expect(due.body).toMatch(/<script nonce="[^"]+">/);
    expect(due.body).toContain("Hablar"); // voice button, next to the text box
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
    expect(title(await hit(db, "GET", path))).toBe("Routes: gracias");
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
    expect((await hit(db, "GET", path)).body).toContain("Continuar la llamada");
  });

  it("a booking more than 30 minutes late is expired: the page asks for a new time and the call cannot start", async () => {
    const db = await memdb();
    const id = await levelC(db);
    const path = pathOf(await mentorLink(db, id));
    await hit(db, "POST", `${path}/book`, form({ when: MON_9, phone: "611 222 333", consent: "yes" }));
    vi.stubEnv("POOL_NOW", "2026-12-14T10:00:00+01:00");
    const r = await hit(db, "GET", path);
    expect(r.body).toContain("ya pasó");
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
      expect(page.body).not.toContain("Gracias por aceptar");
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
    const ok = await hit(db, "POST", answerPath(accept), "a=accept");
    expect(ok.status).toBe(200);
    expect(title(ok)).toBe("Routes: gracias por tu respuesta");
    expect(ok.body).toContain("Gracias por aceptar");
    expect(ok.body).toContain("No quiero recibir más mensajes");
    expect(ok.body).toMatch(/href="\/mentor\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"/); // back to the mentor's own page
    expect(await get(db, "SELECT status, answered_at FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "accepted", answered_at: "2026-12-12" });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'accepted'")).toHaveLength(1);

    const again = await hit(db, "POST", answerPath(accept), "a=decline");
    expect(again.body).toContain("Ya habías aceptado");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "accepted" });
    // Opening the link of an answered request shows the answer and no buttons.
    const reopened = await hit(db, "GET", pathOf(accept));
    expect(reopened.body).toContain("Ya habías aceptado");
    expect(reopened.body).not.toContain('value="decline"');

    const r2 = await recordRequest(db, { seekerId: "s2", mentorId: id });
    const declined = await hit(db, "POST", answerPath(await requestLink(db, r2, "decline")), "a=decline");
    expect(declined.body).toContain("no hace falta ningún motivo");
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
    expect(title(refused)).toBe("Routes: no te escribiremos más");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r1)).toMatchObject({ status: "sent" });
    expect(await all(db, "SELECT type FROM pool_event WHERE type = 'accepted'")).toHaveLength(0);
    await hit(db, "POST", answerPath(await requestLink(db, r2, "decline")), "a=decline");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r2)).toMatchObject({ status: "sent" });
    expect(title(await hit(db, "GET", pathOf(await requestLink(db, r2, "accept"))))).toBe("Routes: no te escribiremos más"); // no buttons either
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
    expect(title(page)).toBe("Routes: no te escribiremos más");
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
    expect(title(out)).toBe("Routes: no te escribiremos más");
    expect(await personOptedOut(db, id)).toBe(true);
  });
});
