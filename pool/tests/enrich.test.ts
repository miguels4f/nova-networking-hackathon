import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { get } from "../src/db";
import { cardSchema, confirmEnrichment, enrichTurn, finishEnrichment, startEnrichment } from "../src/enrich";
import { importRows } from "../src/import";
import { poolMentors } from "../src/mentors";
import { normalizeStore } from "../src/normalize";
import type { DraftCard } from "../src/types";
import { memdb, mentorRow, dbDescribe } from "./helpers";

const hasKey = vi.mocked(claude.hasKey);
const chatTurn = vi.mocked(claude.chatTurn);
const askJson = vi.mocked(claude.askJson);

// A new alumnus: only a current job, no dates, no city, and the company named in the raw row.
async function levelC() {
  const db = await memdb();
  await importRows(db, [
    mentorRow("C", {
      name: "Secret Name",
      emails: ["secret.person@example.com"],
      phones: ["600111222"],
      city: undefined,
      stages: undefined,
      current: { title: "Forward Deployed Engineer", area: "Tecnología", company: "Acme Corp", companyKind: "Empresa de software de IA" },
    }),
  ]);
  return { db, id: (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id };
}

const card: DraftCard = {
  education: ["Grado en Ingeniería Matemática e Inteligencia Artificial"],
  stages: [
    { title: "Analista de datos", companyKind: "Banco", city: "Madrid", from: "2019-09", to: "2022-01" },
    { title: "Forward Deployed Engineer", companyKind: "Empresa de software de IA", city: "Madrid", from: "2022-02", to: null },
  ],
  city: "Madrid",
  helpTypes: ["Preparar entrevistas"],
  topic: "De datos a FDE",
  callsPerMonth: 2,
  audience: ["same_degree", "anyone"],
};

beforeEach(() => vi.clearAllMocks());

dbDescribe("level C enrichment with Claude (mocked)", () => {
  it("moves C to ready, asks only what is missing and never sends names, contacts or companies", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValueOnce("Hello, I'm an AI agent. Which city do you live in?").mockResolvedValueOnce("Thank you. Summary: Madrid. Is that right? [END]");
    askJson.mockResolvedValueOnce(card);
    const { db, id } = await levelC();
    expect((await completeness(db, id)).level).toBe("C");

    const e = await startEnrichment(db, id, "web_text");
    expect(JSON.parse((await get<{ missing: string }>(db, "SELECT missing FROM pool_enrichment WHERE id = ?", e))!.missing)).toEqual(["job_dates", "city", "help", "calls_per_month", "audience"]);

    const first = await enrichTurn(db, e);
    expect(first).toEqual({ message: "Hello, I'm an AI agent. Which city do you live in?", done: false });
    const second = await enrichTurn(db, e, "Vivo en Madrid, mi correo es secret.person@example.com y mi móvil 600 111 222");
    expect(second).toEqual({ message: "Thank you. Summary: Madrid. Is that right?", done: true });

    const sent = JSON.stringify(chatTurn.mock.calls);
    for (const secret of ["Secret Name", "secret.person", "Acme", "600 111 222", "Person C"]) expect(sent).not.toContain(secret);
    expect(sent).toContain("Forward Deployed Engineer");
    expect(sent).toContain("[contact removed]");
    expect(JSON.parse((await get<{ transcript: string }>(db, "SELECT transcript FROM pool_enrichment"))!.transcript)).toHaveLength(3);

    const draft = await finishEnrichment(db, e);
    expect(draft.stages).toHaveLength(2);
    expect(JSON.stringify(askJson.mock.calls)).not.toMatch(/secret\.person|Acme|Secret Name|600 111/);

    await confirmEnrichment(db, e, draft);
    // The confirmed job "Analista de datos" has no area yet: ready, but not matchable until normalised.
    expect(await completeness(db, id)).toMatchObject({ level: "ready", matchable: false, missing: ["job_area"] });
    askJson.mockImplementationOnce(async (_k, _s, payload) => ({
      items: (payload as { items: { id: number }[] }).items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Datos e IA", roleFamily: "datos" })),
    }));
    await normalizeStore(db, { useClaude: true });
    expect(await completeness(db, id)).toMatchObject({ level: "ready", matchable: true, missing: [] });
    expect(await get(db, "SELECT status FROM pool_enrichment")).toMatchObject({ status: "done" });
    expect(await get(db, "SELECT type FROM pool_event WHERE type = 'enriched'")).toBeTruthy();
    const [m] = await poolMentors(db);
    expect(m.stages.map((s) => [s.title, s.from, s.to])).toEqual([
      ["Analista de datos", "2019-09", "2022-01"],
      ["Forward Deployed Engineer", "2022-02", null],
    ]);
    expect(m.stages[1].area).toBe("Tecnología"); // known tags carry over from the pool
    expect(m.stages[0]).toMatchObject({ area: "Tecnología", sector: "Datos e IA" });
    expect(m.stages[1].sector).toBe("Datos e IA");
  });

  it("shows Claude the known company kind and city per stage, and keeps them when the card leaves them empty", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValue("Hello, I'm an AI agent. When did you finish at the bank?");
    const db = await memdb();
    await importRows(db, [
      mentorRow("K", {
        source: "kit",
        stages: [
          { title: "Analista", area: "Finanzas y seguros", company: "Banco Secreto", companyKind: "Banco", city: "Bilbao", from: "2018-09" },
          { title: "Consultor", area: "Derecho y consultoría", companyKind: "Consultora de estrategia", city: "Madrid", from: "2021-03", to: null },
        ],
      }),
    ]);
    const id = (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id;
    const e = await startEnrichment(db, id, "web_text");
    await enrichTurn(db, e);
    const sent = JSON.stringify(chatTurn.mock.calls);
    expect(sent).toContain("Consultora de estrategia");
    expect(sent).toContain("Bilbao");
    expect(sent).not.toContain("Banco Secreto");
    await confirmEnrichment(db, e, {
      ...card,
      stages: [
        { title: "Analista", companyKind: "", city: "", from: "2018-09", to: "2021-02" },
        { title: "Consultor", companyKind: "", city: "", from: "2021-03", to: null },
      ],
    });
    const [m] = await poolMentors(db);
    expect(m.stages.map((s) => [s.companyKind, s.city])).toEqual([["Banco", "Bilbao"], ["Consultora de estrategia", "Madrid"]]);
  });

  it("an employer named in a stage title never reaches Claude", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValue("Hello, I'm an AI agent.");
    const db = await memdb();
    await importRows(db, [mentorRow("K", { stages: [{ title: "Ingeniero de sistemas en Indra", company: "Indra", from: "2018-09", to: null }] })]);
    const e = await startEnrichment(db, (await get<{ id: string }>(db, "SELECT id FROM pool_person"))!.id, "web_text");
    await enrichTurn(db, e);
    expect(JSON.stringify(chatTurn.mock.calls)).not.toMatch(/Indra/);
    expect(JSON.stringify(chatTurn.mock.calls)).toContain("Ingeniero de sistemas");
  });

  it("two turns posted at the same time (a double submit) both land in the transcript, in order", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 40)); // the Claude call is slow: both requests are in flight together
      return "Vale, sigue.";
    });
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    await enrichTurn(db, e);
    await Promise.all([enrichTurn(db, e, "primera respuesta"), enrichTurn(db, e, "segunda respuesta")]);
    const turns = JSON.parse((await get<{ transcript: string }>(db, "SELECT transcript FROM pool_enrichment WHERE id = ?", e))!.transcript) as { role: string; text: string }[];
    expect(turns.map((t) => t.role)).toEqual(["agent", "mentor", "agent", "mentor", "agent"]);
    expect(turns.filter((t) => t.role === "mentor").map((t) => t.text)).toEqual(["primera respuesta", "segunda respuesta"]);
    // The second call to Claude saw the first answer.
    expect(JSON.stringify(chatTurn.mock.calls.at(-1))).toContain("primera respuesta");
  });

  it("a failed turn does not block the next one", async () => {
    hasKey.mockReturnValue(false);
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    await expect(enrichTurn(db, 999_999, "hola")).rejects.toThrow();
    await expect(enrichTurn(db, e)).resolves.toMatchObject({ done: false });
  });

  it("a card without the answers leaves level B", async () => {
    const { db, id } = await levelC();
    hasKey.mockReturnValue(true);
    const e = await startEnrichment(db, id, "web_text");
    await confirmEnrichment(db, e, { ...card, stages: card.stages.slice(1), helpTypes: [], topic: "", callsPerMonth: null, audience: [] });
    expect(await completeness(db, id)).toMatchObject({ level: "B", matchable: true });
  });

  it("drops values outside the allowed choices and months that are not YYYY-MM", async () => {
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    await confirmEnrichment(db, e, { ...card, stages: [{ ...card.stages[1], from: "marzo 2022" }], helpTypes: ["Cantar"], topic: "", callsPerMonth: 4, audience: ["nobody"] });
    expect((await completeness(db, id)).missing).toEqual(expect.arrayContaining(["job_dates", "help", "calls_per_month", "audience"]));
  });

  it("falls back to the fixed script when Claude fails", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockRejectedValue(new Error("boom"));
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    expect((await enrichTurn(db, e)).message).toMatch(/AI assistant/);
  });
});

dbDescribe("level C enrichment without a key", () => {
  it("asks one fixed English question per missing item, in order, then is done", async () => {
    hasKey.mockReturnValue(false);
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    const missing = JSON.parse((await get<{ missing: string }>(db, "SELECT missing FROM pool_enrichment"))!.missing) as string[];
    const first = await enrichTurn(db, e);
    expect(first.message).toMatch(/AI assistant.*stop|stop.*AI assistant/s);
    let turn = first;
    let n = 1;
    while (!turn.done) {
      turn = await enrichTurn(db, e, `respuesta ${n}`);
      n++;
    }
    expect(n).toBe(missing.length + 1);
    expect(chatTurn).not.toHaveBeenCalled();
    await expect(finishEnrichment(db, e)).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });

  it("asking again without a mentor message repeats the last agent message", async () => {
    hasKey.mockReturnValue(false);
    const { db, id } = await levelC();
    const e = await startEnrichment(db, id, "web_text");
    const a = await enrichTurn(db, e);
    expect(await enrichTurn(db, e)).toEqual(a);
  });
});

describe("card schema", () => {
  it("accepts 0 calls per month: no enum next to a type list (the API rejected that live)", () => {
    const p = (cardSchema.properties as Record<string, Record<string, unknown>>).callsPerMonth;
    expect(p.enum).toBeUndefined();
    expect(p.anyOf).toEqual([{ type: "integer", enum: [0, 1, 2, 3, 5] }, { type: "null" }]);
  });
});
