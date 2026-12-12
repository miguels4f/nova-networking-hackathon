import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/claude", () => ({ hasKey: vi.fn(), askJson: vi.fn(), chatTurn: vi.fn() }));

import * as claude from "../src/claude";
import { completeness } from "../src/completeness";
import { get } from "../src/db";
import { confirmEnrichment, enrichTurn, finishEnrichment, startEnrichment } from "../src/enrich";
import { importRows } from "../src/import";
import { poolMentors } from "../src/mentors";
import { normalizeStore } from "../src/normalize";
import type { DraftCard } from "../src/types";
import { memdb, mentorRow } from "./helpers";

const hasKey = vi.mocked(claude.hasKey);
const chatTurn = vi.mocked(claude.chatTurn);
const askJson = vi.mocked(claude.askJson);

// A new alumnus: only a current job, no dates, no city, and the company named in the raw row.
function levelC() {
  const db = memdb();
  importRows(db, [
    mentorRow("C", {
      name: "Secret Name",
      emails: ["secret.person@example.com"],
      phones: ["600111222"],
      city: undefined,
      stages: undefined,
      current: { title: "Forward Deployed Engineer", area: "Tecnología", company: "Acme Corp", companyKind: "Empresa de software de IA" },
    }),
  ]);
  return { db, id: get<{ id: string }>(db, "SELECT id FROM person")!.id };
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

describe("level C enrichment with Claude (mocked)", () => {
  it("moves C to ready, asks only what is missing and never sends names, contacts or companies", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValueOnce("Hola, soy un agente de IA. ¿En qué ciudad vives?").mockResolvedValueOnce("Gracias. Resumen: Madrid. ¿Correcto? [FIN]");
    askJson.mockResolvedValueOnce(card);
    const { db, id } = levelC();
    expect(completeness(db, id).level).toBe("C");

    const e = startEnrichment(db, id, "web_text");
    expect(JSON.parse(get<{ missing: string }>(db, "SELECT missing FROM enrichment WHERE id = ?", e)!.missing)).toEqual(["job_dates", "city", "help", "calls_per_month", "audience"]);

    const first = await enrichTurn(db, e);
    expect(first).toEqual({ message: "Hola, soy un agente de IA. ¿En qué ciudad vives?", done: false });
    const second = await enrichTurn(db, e, "Vivo en Madrid, mi correo es secret.person@example.com y mi móvil 600 111 222");
    expect(second).toEqual({ message: "Gracias. Resumen: Madrid. ¿Correcto?", done: true });

    const sent = JSON.stringify(chatTurn.mock.calls);
    for (const secret of ["Secret Name", "secret.person", "Acme", "600 111 222", "Person C"]) expect(sent).not.toContain(secret);
    expect(sent).toContain("Forward Deployed Engineer");
    expect(sent).toContain("[contacto omitido]");
    expect(JSON.parse(get<{ transcript: string }>(db, "SELECT transcript FROM enrichment")!.transcript)).toHaveLength(3);

    const draft = await finishEnrichment(db, e);
    expect(draft.stages).toHaveLength(2);
    expect(JSON.stringify(askJson.mock.calls)).not.toMatch(/secret\.person|Acme|Secret Name|600 111/);

    confirmEnrichment(db, e, draft);
    // The confirmed job "Analista de datos" has no area yet: ready, but not matchable until normalised.
    expect(completeness(db, id)).toMatchObject({ level: "ready", matchable: false, missing: ["job_area"] });
    askJson.mockImplementationOnce(async (_k, _s, payload) => ({
      items: (payload as { items: { id: number }[] }).items.map((x) => ({ id: x.id, area: "Tecnología", sector: "Datos e IA", roleFamily: "datos" })),
    }));
    await normalizeStore(db, { useClaude: true });
    expect(completeness(db, id)).toMatchObject({ level: "ready", matchable: true, missing: [] });
    expect(get(db, "SELECT status FROM enrichment")).toMatchObject({ status: "done" });
    expect(get(db, "SELECT type FROM event WHERE type = 'enriched'")).toBeTruthy();
    const [m] = poolMentors(db);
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
    chatTurn.mockResolvedValue("Hola, soy un agente de IA. ¿Cuándo terminaste en el banco?");
    const db = memdb();
    importRows(db, [
      mentorRow("K", {
        source: "kit",
        stages: [
          { title: "Analista", area: "Finanzas y seguros", company: "Banco Secreto", companyKind: "Banco", city: "Bilbao", from: "2018-09" },
          { title: "Consultor", area: "Derecho y consultoría", companyKind: "Consultora de estrategia", city: "Madrid", from: "2021-03", to: null },
        ],
      }),
    ]);
    const id = get<{ id: string }>(db, "SELECT id FROM person")!.id;
    const e = startEnrichment(db, id, "web_text");
    await enrichTurn(db, e);
    const sent = JSON.stringify(chatTurn.mock.calls);
    expect(sent).toContain("Consultora de estrategia");
    expect(sent).toContain("Bilbao");
    expect(sent).not.toContain("Banco Secreto");
    confirmEnrichment(db, e, {
      ...card,
      stages: [
        { title: "Analista", companyKind: "", city: "", from: "2018-09", to: "2021-02" },
        { title: "Consultor", companyKind: "", city: "", from: "2021-03", to: null },
      ],
    });
    const [m] = poolMentors(db);
    expect(m.stages.map((s) => [s.companyKind, s.city])).toEqual([["Banco", "Bilbao"], ["Consultora de estrategia", "Madrid"]]);
  });

  it("an employer named in a stage title never reaches Claude", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockResolvedValue("Hola, soy un agente de IA.");
    const db = memdb();
    importRows(db, [mentorRow("K", { stages: [{ title: "Ingeniero de sistemas en Indra", company: "Indra", from: "2018-09", to: null }] })]);
    const e = startEnrichment(db, get<{ id: string }>(db, "SELECT id FROM person")!.id, "web_text");
    await enrichTurn(db, e);
    expect(JSON.stringify(chatTurn.mock.calls)).not.toMatch(/Indra/);
    expect(JSON.stringify(chatTurn.mock.calls)).toContain("Ingeniero de sistemas");
  });

  it("a card without the answers leaves level B", async () => {
    const { db, id } = levelC();
    hasKey.mockReturnValue(true);
    const e = startEnrichment(db, id, "web_text");
    confirmEnrichment(db, e, { ...card, stages: card.stages.slice(1), helpTypes: [], topic: "", callsPerMonth: null, audience: [] });
    expect(completeness(db, id)).toMatchObject({ level: "B", matchable: true });
  });

  it("drops values outside the allowed choices and months that are not YYYY-MM", () => {
    const { db, id } = levelC();
    const e = startEnrichment(db, id, "web_text");
    confirmEnrichment(db, e, { ...card, stages: [{ ...card.stages[1], from: "marzo 2022" }], helpTypes: ["Cantar"], topic: "", callsPerMonth: 4, audience: ["nobody"] });
    expect(completeness(db, id).missing).toEqual(expect.arrayContaining(["job_dates", "help", "calls_per_month", "audience"]));
  });

  it("falls back to the fixed script when Claude fails", async () => {
    hasKey.mockReturnValue(true);
    chatTurn.mockRejectedValue(new Error("boom"));
    const { db, id } = levelC();
    const e = startEnrichment(db, id, "web_text");
    expect((await enrichTurn(db, e)).message).toMatch(/agente de IA/);
  });
});

describe("level C enrichment without a key", () => {
  it("asks one fixed Spanish question per missing item, in order, then is done", async () => {
    hasKey.mockReturnValue(false);
    const { db, id } = levelC();
    const e = startEnrichment(db, id, "web_text");
    const missing = JSON.parse(get<{ missing: string }>(db, "SELECT missing FROM enrichment")!.missing) as string[];
    const first = await enrichTurn(db, e);
    expect(first.message).toMatch(/agente de IA.*parar|parar.*agente de IA/s);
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
    const { db, id } = levelC();
    const e = startEnrichment(db, id, "web_text");
    const a = await enrichTurn(db, e);
    expect(await enrichTurn(db, e)).toEqual(a);
  });
});
