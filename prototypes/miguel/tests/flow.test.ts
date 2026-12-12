import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Brief } from "@/lib/types";

// Claude is simulated: these tests check the product rules, not the model.
const calls = { n: 0, failFirst: false };
vi.mock("@/lib/claude", () => {
  const make = (source: Brief["source"], pregunta: string): Brief => ({
    enComun: ["x"],
    paraElGuia: "y",
    pregunta,
    porQue: "z",
    source,
  });
  return {
    generateBrief: vi.fn(async () => {
      calls.n++;
      if (calls.failFirst && calls.n === 1) return make("plantilla", "Pregunta de la plantilla, bastante larga");
      return make("claude", "Pregunta de Claude, bastante larga");
    }),
    generateFollowUp: vi.fn(async () => ({ gracias: "g", siguientePaso: "s", source: "plantilla" })),
  };
});

const flow = await import("@/lib/flow");
const store = await import("@/lib/store");

// Mon 14 Dec 2026 09:00 Madrid. With 12 h notice, Inma's first common slot is Tue 15 at 19:00.
const now = new Date(2026, 11, 14, 9, 0);
const evenings = [0, 1, 2, 3].map((day) => ({ day, start: "19:00", end: "21:00" }));

function realGuide(cap = 1) {
  return flow.addGuide({ firstName: "Carmen", jump: "De banca a office manager", tag: "asistencia-direccion", windows: evenings, capPerMonth: cap, kind: "real" });
}

/** Books and, for a real guide, says yes on their behalf (double opt-in). */
async function bookWith(guideId: string, extra: Partial<Parameters<typeof flow.book>[0]> = {}) {
  const res = await flow.book({ heroId: "inma", routeId: "office-manager", guideId, question: "¿Cómo fue tu primer año?", approved: true, now, ...extra });
  if (res.ok && res.request.status === "propuesta") await flow.answerIntro(res.request.id, true);
  return res.ok ? { ok: true as const, request: flow.getRequest(res.request.id)! } : res;
}

beforeEach(() => {
  process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "proto-miguel-"));
  calls.n = 0;
  calls.failFirst = false;
});

describe("rehearsals (M1)", () => {
  it("books up to the cap, clears only the calls and books again with the same guide", async () => {
    const g = realGuide(1);
    expect((await bookWith(g.id)).ok).toBe(true);
    expect(await bookWith(g.id)).toMatchObject({ ok: false });
    store.resetCalls();
    expect(flow.getGuide(g.id)).toBeDefined();
    expect((await bookWith(g.id)).ok).toBe(true);
  });

  it("drops the guides created by paying it forward", async () => {
    const res = await bookWith(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    flow.closeCall(res.request.id, true);
    flow.payForward(res.request.id, { firstName: "Inma", windows: evenings, capPerMonth: 1 });
    store.resetCalls();
    expect(store.read().guides.map((x) => x.firstName)).toEqual(["Carmen"]);
  });
});

describe("no call with herself (M2)", () => {
  it("does not offer her own guide profile, and refuses to book it", async () => {
    const res = await bookWith(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    flow.closeCall(res.request.id, true);
    const me = flow.payForward(res.request.id, { firstName: "Inma", windows: evenings, capPerMonth: 1 });
    expect(flow.guidesFor("inma").map((g) => g.id)).not.toContain(me.id);
    expect(await bookWith(me.id)).toMatchObject({ ok: false });
  });

  it("offers what she wrote in P22 when she pays it forward (S7)", async () => {
    const res = await bookWith(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    flow.closeCall(res.request.id, true);
    const me = flow.payForward(res.request.id, { firstName: "Inma", windows: evenings, capPerMonth: 1 });
    expect(me.jump).toBe("Trasladarte de ciudad con el banco y empezar de cero con una cartera nueva");
  });
});

describe("the brief she saw is the one booked (M3)", () => {
  it("stores the shown template brief and does not call Claude again", async () => {
    calls.failFirst = true;
    const g = realGuide(1);
    const shown = await flow.briefToShow("inma", "office-manager", g.id);
    expect(shown.source).toBe("plantilla");
    const res = await bookWith(g.id, { question: shown.pregunta });
    if (!res.ok) throw new Error(res.error);
    expect(calls.n).toBe(1);
    expect(res.request.brief).toEqual(shown);
    expect(res.request.questionEdited).toBe(false);
  });
});

describe("kit guides (M5)", () => {
  it("offers kit personas who left her area, never the heroes", () => {
    const kit = flow.guidesFor("inma").filter((g) => g.kind === "kit");
    expect(kit).toHaveLength(14); // 15 left banking; R054 is Daniela, the other hero
    expect(kit.map((g) => g.kitId)).not.toContain("R054");
    expect(flow.getGuide("kit-R170")?.firstName).toBeTruthy();
  });

  it("books a kit guide like any other", async () => {
    const res = await bookWith("kit-R170");
    expect(res.ok).toBe(true);
  });
});

describe("double submits and lead time (S1, S3)", () => {
  it("books once per form", async () => {
    const g = realGuide(2);
    const a = await bookWith(g.id, { formId: "f1" });
    const b = await bookWith(g.id, { formId: "f1" });
    if (!a.ok || !b.ok) throw new Error("booking failed");
    expect(b.request.id).toBe(a.request.id);
    expect(store.read().requests).toHaveLength(1);
  });

  it("closes a call once and ignores unknown ids", async () => {
    const res = await bookWith(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    expect(flow.closeCall(res.request.id, true)).toBe(true);
    expect(flow.closeCall(res.request.id, false)).toBe(false);
    expect(flow.getRequest(res.request.id)?.status).toBe("ayudo");
    expect(flow.closeCall("nope", true)).toBe(false);
  });

  it("creates one guide per helped call", async () => {
    const res = await bookWith(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    flow.closeCall(res.request.id, true);
    const a = flow.payForward(res.request.id, { firstName: "Inma", windows: evenings, capPerMonth: 1 });
    const b = flow.payForward(res.request.id, { firstName: "Inma", windows: evenings, capPerMonth: 1 });
    expect(b.id).toBe(a.id);
  });

  it("books with at least 12 hours of notice", async () => {
    const res = await bookWith(realGuide(1).id);
    if (!res.ok) throw new Error(res.error);
    expect(new Date(res.request.slotStart)).toEqual(new Date(2026, 11, 15, 19, 0));
  });
});

describe("double opt-in intro (Boardy-style)", () => {
  const ask = (guideId: string) =>
    flow.book({ heroId: "inma", routeId: "office-manager", guideId, question: "¿Cómo fue tu primer año?", approved: true, now });

  it("asks a real guide privately first; yes books the call", async () => {
    const res = await ask(realGuide(2).id);
    if (!res.ok) throw new Error(res.error);
    expect(res.request.status).toBe("propuesta");
    expect(flow.pendingIntros(res.request.guideId)).toHaveLength(1);
    await flow.answerIntro(res.request.id, true);
    expect(flow.getRequest(res.request.id)?.status).toBe("reservada");
  });

  it("moves a declined intro to the next guide without telling her", async () => {
    const carmen = realGuide(2);
    const res = await ask(carmen.id);
    if (!res.ok) throw new Error(res.error);
    await flow.answerIntro(res.request.id, false);
    const r = flow.getRequest(res.request.id)!;
    expect(r.guideId).not.toBe(carmen.id);
    expect(r.declinedBy).toEqual([carmen.id]);
    expect(r.status).toBe("reservada"); // the next one is a kit guide (simulated yes)
    expect(flow.pendingIntros(carmen.id)).toHaveLength(0);
    expect(flow.guidesFor("inma").map((g) => g.id)).not.toContain(carmen.id);
  });

  it("kit guides say yes on their own (simulated)", async () => {
    const res = await ask("kit-R170");
    expect(res.ok && res.request.status).toBe("reservada");
  });
});
