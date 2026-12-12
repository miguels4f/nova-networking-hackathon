import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Anthropic SDK is replaced: no network, and we can count the calls.
const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({ default: class { beta = { messages: { create } }; } }));

import { askJson, cached, chatTurn } from "../src/claude";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { all, get, getSecret, migrate, poolOptions, run, sslFor, type Db } from "../src/db";
import { emailHash } from "../src/suppression";
import { dbDescribe, memdb } from "./helpers";

const answer = (text: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });

beforeEach(() => {
  create.mockReset();
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

dbDescribe("the Claude cache lives in pool_cache", () => {
  it("a second identical askJson is answered from the table, and a new store has no cache", async () => {
    create.mockResolvedValue(answer('{"items":[1]}'));
    const db = await memdb();
    expect(await askJson("bulk", "sys", { x: 1 }, { type: "object" }, db)).toEqual({ items: [1] });
    expect(await askJson("bulk", "sys", { x: 1 }, { type: "object" }, db)).toEqual({ items: [1] });
    expect(create).toHaveBeenCalledTimes(1);
    const rows = await all<{ cache_key: string; kind: string; value: string }>(db, "SELECT cache_key, kind, value FROM pool_cache");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "bulk", value: '{"items":[1]}' });
    await askJson("bulk", "sys", { x: 2 }, { type: "object" }, db); // another payload: another call
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("chatTurn caches per exact history", async () => {
    create.mockResolvedValue(answer("  Hola  "));
    const db = await memdb();
    const history = [{ role: "user" as const, content: "hi" }];
    expect(await chatTurn("sys", history, db)).toBe("Hola");
    expect(await chatTurn("sys", history, db)).toBe("Hola");
    expect(create).toHaveBeenCalledTimes(1);
    expect(await get(db, "SELECT kind FROM pool_cache")).toMatchObject({ kind: "chat" });
  });

  it("without a db nothing is cached", async () => {
    create.mockResolvedValue(answer('{"a":1}'));
    await askJson("bulk", "sys", { x: 1 }, { type: "object" });
    await askJson("bulk", "sys", { x: 1 }, { type: "object" });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("a missing or corrupt cache row is a miss instead of throwing", async () => {
    const db = await memdb();
    await run(db, "INSERT INTO pool_cache (cache_key, kind, value, created_at) VALUES ('bad', 'bulk', '{half', '2026-12-12')");
    await run(db, "INSERT INTO pool_cache (cache_key, kind, value, created_at) VALUES ('good', 'bulk', '{\"ok\":1}', '2026-12-12')");
    expect(await cached(db, "bad")).toBeUndefined();
    expect(await cached(db, "missing")).toBeUndefined();
    expect(await cached(db, "good")).toEqual({ ok: 1 });
  });
});

dbDescribe("the opt-out secret", () => {
  it("POOL_SECRET wins and nothing is stored", async () => {
    const db = await memdb();
    expect(await getSecret(db)).toBe("test-secret");
    expect(await get(db, "SELECT 1 AS x FROM pool_meta")).toBeUndefined();
  });

  it("without POOL_SECRET one is generated once, kept in pool_meta and shared by every connection to the database", async () => {
    vi.stubEnv("POOL_SECRET", "");
    const db = await memdb();
    const first = await getSecret(db);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(await getSecret(db)).toBe(first);
    expect(await all(db, "SELECT meta_value FROM pool_meta WHERE meta_key = 'secret'")).toEqual([{ meta_value: first }]);
    db.memo.clear(); // another laptop: nothing in memory, the same row
    expect(await getSecret(db)).toBe(first);
    expect(emailHash("a@example.com", first)).toBe(emailHash(" A@Example.com", first));
  });
});

describe("connection settings", () => {
  it("TLS is on for remote hosts and off for local ones, and POOL_DB_SSL overrides", () => {
    expect(sslFor("127.0.0.1", undefined)).toBeUndefined();
    expect(sslFor("localhost", undefined)).toBeUndefined();
    expect(sslFor("tokaido.proxy.rlwy.net", undefined)).toEqual({ rejectUnauthorized: true });
    expect(sslFor("tokaido.proxy.rlwy.net", "off")).toBeUndefined();
    expect(sslFor("tokaido.proxy.rlwy.net", "insecure")).toEqual({ rejectUnauthorized: false });
    expect(sslFor("127.0.0.1", "on")).toEqual({ rejectUnauthorized: true });
    expect(() => sslFor("x", "maybe")).toThrow(/POOL_DB_SSL/);
  });

  it("Railway's private network uses TLS without a certificate check by default (the image's certificate is self-signed); an explicit mode still wins", () => {
    expect(sslFor("mysql.railway.internal", undefined)).toEqual({ rejectUnauthorized: false });
    expect(sslFor("MySQL.Railway.Internal", undefined)).toEqual({ rejectUnauthorized: false });
    expect(sslFor("mysql.railway.internal", "off")).toBeUndefined();
    expect(sslFor("mysql.railway.internal", "on")).toEqual({ rejectUnauthorized: true });
    expect(poolOptions("mysql://u:p@mysql.railway.internal:3306/railway")).toMatchObject({ ssl: { rejectUnauthorized: false } });
  });

  it("POOL_DB_CA verifies the server certificate against that CA (PEM text, with \\n escapes, or a file path)", () => {
    const pem = "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n";
    const proxy = "tokaido.proxy.rlwy.net";
    expect(sslFor(proxy, undefined, pem)).toMatchObject({ rejectUnauthorized: true, ca: pem });
    expect(sslFor(proxy, undefined, pem.replace(/\n/g, "\\n"))).toMatchObject({ ca: pem }); // Railway variables keep \n literal
    expect(typeof (sslFor(proxy, undefined, pem) as { checkServerIdentity: unknown }).checkServerIdentity).toBe("function"); // the image's certificate names no host
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pool-ca-")), "ca.pem");
    fs.writeFileSync(file, pem);
    expect(sslFor(proxy, undefined, file)).toMatchObject({ rejectUnauthorized: true, ca: pem });
    expect(sslFor(proxy, "insecure", pem)).toEqual({ rejectUnauthorized: false });
    expect(sslFor(proxy, "off", pem)).toBeUndefined();
    expect(sslFor("127.0.0.1", undefined, pem)).toBeUndefined(); // a local MySQL stays plain
    expect(() => sslFor(proxy, undefined, "/no/such/ca.pem")).toThrow(/POOL_DB_CA/);
  });

  it("a connection attempt gives up after a few seconds, so the app can fall back instead of hanging", () => {
    expect(poolOptions("mysql://u:p@127.0.0.1:3307/x").connectTimeout).toBeLessThanOrEqual(5000);
  });

  it("parses a mysql:// URL, decoding the password, and refuses anything else", () => {
    expect(poolOptions("mysql://root:p%40ss@127.0.0.1:3307/pool_dev")).toMatchObject({ host: "127.0.0.1", port: 3307, user: "root", password: "p@ss", database: "pool_dev", charset: "utf8mb4" });
    expect(poolOptions("mysql://u:p@db.example.com/x")).toMatchObject({ port: 3306, ssl: { rejectUnauthorized: true } });
    expect(() => poolOptions("postgres://u:p@h/d")).toThrow(/mysql:\/\//);
    expect(() => poolOptions("mysql://u:p@h")).toThrow(/database name/);
    expect(() => poolOptions("nonsense")).toThrow(/DATABASE_URL/);
  });
});

dbDescribe("migrate", () => {
  it("two processes migrating at once: a duplicate column or index error counts as success", async () => {
    const db = await memdb();
    // information_schema says "missing" (the other process has not finished) although the column and the index exist.
    const blind = { ...db, get: async () => undefined } as Db;
    await expect(migrate(blind)).resolves.toBeUndefined();
  });
});
