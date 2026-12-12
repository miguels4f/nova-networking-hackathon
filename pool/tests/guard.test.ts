import { describe, expect, it } from "vitest";
import { askJson, chatTurn, EFFORT, hasKey, MODELS } from "../src/claude";
import { assertNoContact, looksLikeContact, redactContact, scrubCompany } from "../src/guard";

describe("assertNoContact", () => {
  it("throws for an email or a phone number anywhere in the payload, without echoing it", () => {
    expect(() => assertNoContact({ a: ["x", { b: "write to ana@example.com" }] })).toThrow(/email or a phone/);
    expect(() => assertNoContact({ a: "call +34 600 111 222" })).toThrow();
    expect(() => assertNoContact({ "600111222333": 1 })).toThrow();
    try {
      assertNoContact("ana@example.com");
    } catch (e) {
      expect((e as Error).message).not.toContain("ana@");
    }
  });
  it("lets titles, dates and degrees through", () => {
    expect(() => assertNoContact({ title: "Ingeniero de sistemas", from: "2021-05", to: "2023-01-31", years: "2019-01 2021-05", degree: "Grado en Ingeniería (iMAT)" })).not.toThrow();
    expect(looksLikeContact("2019-2021")).toBe(false);
  });
  it("redacts contact data in a mentor's own words", () => {
    expect(redactContact("Escribe a a@b.co o llama al 600 111 222, desde 2019-01 hasta 2021-05")).toBe("Escribe a [contacto omitido] o llama al [contacto omitido], desde 2019-01 hasta 2021-05");
  });
});

describe("scrubCompany", () => {
  it("removes the employer from a title, ignoring case and accents, with its connector", () => {
    expect(scrubCompany("Ingeniero de sistemas en Indra", "Indra")).toBe("Ingeniero de sistemas");
    expect(scrubCompany("Software Engineer at Zürich Insurance", "ZURICH insurance")).toBe("Software Engineer");
    expect(scrubCompany("Ingeniero @Airbus", "Airbus")).toBe("Ingeniero");
    expect(scrubCompany("Airbus - Ingeniero de estructuras", "Airbus")).toBe("Ingeniero de estructuras");
    expect(scrubCompany("Ingeniero de Indra Sistemas", "Indra")).toBe("Ingeniero de Sistemas");
  });
  it("leaves titles alone when there is no company, no match, or only a partial word", () => {
    expect(scrubCompany("Consultor", undefined)).toBe("Consultor");
    expect(scrubCompany("Consultor", "")).toBe("Consultor");
    expect(scrubCompany("Consultor de estrategia", "Indra")).toBe("Consultor de estrategia");
    expect(scrubCompany("Arquitecto de software", "Soft")).toBe("Arquitecto de software");
    expect(scrubCompany("Indra", "Indra")).toBe("");
  });
});

describe("claude module", () => {
  it("names the models and efforts, and works only with a key", async () => {
    expect(MODELS).toEqual({ bulk: "claude-haiku-5-5", talk: "claude-sonnet-5-5" });
    expect(EFFORT).toEqual({ bulk: "low", talk: "medium" });
    delete process.env.ANTHROPIC_API_KEY;
    expect(hasKey()).toBe(false);
    await expect(askJson("bulk", "sys", { x: 1 }, { type: "object" })).rejects.toThrow(/ANTHROPIC_API_KEY/);
    await expect(chatTurn("sys", [{ role: "user", content: "hi" }])).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });
  it("checks the payload before any request", async () => {
    await expect(askJson("bulk", "sys", { email: "a@b.co" }, {})).rejects.toThrow(/Refusing/);
  });
});

describe("claude cache", () => {
  it("treats a missing or corrupt cache file as a miss instead of throwing", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { cached } = await import("../src/claude");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pool-cache-"));
    const bad = path.join(dir, "bulk-corrupt.json");
    fs.writeFileSync(bad, "{half");
    expect(cached(bad)).toBeUndefined();
    expect(cached(path.join(dir, "missing.json"))).toBeUndefined();
    const good = path.join(dir, "bulk-good.json");
    fs.writeFileSync(good, JSON.stringify({ ok: 1 }));
    expect(cached(good)).toEqual({ ok: 1 });
  });
});
