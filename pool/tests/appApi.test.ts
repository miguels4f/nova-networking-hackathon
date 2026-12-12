import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appMentors, displayName, forgetMentors, mentorsForApp, setSharedDb, warmMentors } from "../src/appApi";
import { get, type Db } from "../src/db";
import { importRows } from "../src/import";
import { confirmB } from "../src/onboarding";
import { optOut } from "../src/suppression";
import { answers, dbDescribe, memdb, mentorRow } from "./helpers";

beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterEach(() => {
  setSharedDb(undefined);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;

dbDescribe("displayName", () => {
  it("a kit person gets the kit's fictitious first name, not a real name another source put on them", async () => {
    const db = await memdb();
    setSharedDb(db);
    // A community row came first and carries a real name; the kit row links to it.
    await importRows(db, [mentorRow("K1", { name: "Real Persona", emails: ["real@example.com"] })]);
    await importRows(db, [mentorRow("R001", { source: "kit", sourceKey: "R001", name: "Lucía Inventada", emails: undefined, linkTo: { source: "community:test", sourceKey: "K1" }, raw: { nombre_ficticio: "Lucía Inventada" } })]);
    const id = await idOf(db, "Real Persona");
    expect(await displayName(id)).toBe("Lucía");
  });

  it("someone who did not sign up is null; after confirming their profile they get their first name", async () => {
    const db = await memdb();
    setSharedDb(db);
    await importRows(db, [mentorRow("A", { name: "Ana Perez" })]);
    const id = await idOf(db, "Ana Perez");
    expect(await displayName(id)).toBeNull();
    await confirmB(db, id, answers);
    expect(await displayName(id)).toBe("Ana");
    await optOut(db, { personId: id }, "manual");
    expect(await displayName(id)).toBeNull();
    expect(await displayName("p_unknown")).toBeNull();
  });
});

dbDescribe("mentorsForApp", () => {
  it("returns the matchable mentors from the shared connection and caches them for a minute", async () => {
    const db = await memdb();
    setSharedDb(db);
    await importRows(db, [mentorRow("A", { name: "Ana Perez" })]);
    const first = await mentorsForApp();
    expect(first).toHaveLength(1);
    expect(first[0].stages).toHaveLength(2);
    await importRows(db, [mentorRow("B", { name: "Beto Gil", emails: ["b@example.com"] })]);
    expect(await mentorsForApp()).toBe(first); // cached
    forgetMentors();
    expect(await mentorsForApp()).toHaveLength(2);
  });

  it("does not cache a failed read", async () => {
    const db = await memdb();
    setSharedDb(db);
    const broken = { ...db, all: () => Promise.reject(new Error("down")), get: () => Promise.reject(new Error("down")) } as Db;
    setSharedDb(broken);
    await expect(mentorsForApp()).rejects.toThrow("down");
    setSharedDb(db);
    await expect(mentorsForApp()).resolves.toEqual([]);
  });
});

/** A store that can be switched off, and counts its reads. */
function flaky(db: Db) {
  const state = { down: false, reads: 0 };
  const guard = <T>(f: () => Promise<T>) => (state.reads++, state.down ? Promise.reject(new Error("down")) : f());
  const wrapped = { ...db, all: (...a: Parameters<Db["all"]>) => guard(() => db.all(...a)), get: (...a: Parameters<Db["get"]>) => guard(() => db.get(...a)) } as Db;
  return { db: wrapped, state };
}

dbDescribe("mentorsForApp keeps serving while it refreshes", () => {
  it("after the minute it returns the old list at once and rebuilds in the background", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
    const db = await memdb();
    setSharedDb(db);
    await importRows(db, [mentorRow("A", { name: "Ana Perez" })]);
    const first = await mentorsForApp();
    await importRows(db, [mentorRow("B", { name: "Beto Gil", emails: ["b@example.com"] })]);
    vi.setSystemTime(new Date("2026-12-12T10:01:01Z"));
    expect(await mentorsForApp()).toBe(first); // stale, no waiting
    await vi.waitFor(async () => expect(await mentorsForApp()).toHaveLength(2));
  });

  it("a refresh that fails keeps the old list and tries again after the next minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
    const { db: store, state } = flaky(await memdb());
    setSharedDb(store);
    await importRows(store, [mentorRow("A", { name: "Ana Perez" })]);
    const first = await mentorsForApp();
    state.down = true;
    vi.setSystemTime(new Date("2026-12-12T10:01:01Z"));
    expect(await mentorsForApp()).toBe(first);
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(await mentorsForApp()).toBe(first); // still the old list, and no new read yet
  });

  it("warmMentors fills the cache and never throws", async () => {
    const { db, state } = flaky(await memdb());
    setSharedDb(db);
    await importRows(db, [mentorRow("A", { name: "Ana Perez" })]);
    await warmMentors();
    const reads = state.reads;
    expect(await mentorsForApp()).toHaveLength(1);
    expect(state.reads).toBe(reads); // served from the cache
    forgetMentors();
    state.down = true;
    await expect(warmMentors()).resolves.toBeUndefined();
  });
});

dbDescribe("appMentors: the pool, or the fallback when the pool cannot serve", () => {
  const kit = [{ id: "R001" }] as never[];
  beforeEach(() => vi.stubEnv("POOL_MIN_MENTORS", "1")); // these tests use pools of one or two mentors

  it("the pool's mentors when it has any; people who opted out are left out", async () => {
    const db = await memdb();
    setSharedDb(db);
    await importRows(db, [mentorRow("A", { name: "Ana Perez" }), mentorRow("B", { name: "Beto Gil", emails: ["b@example.com"] })]);
    await optOut(db, { email: "b@example.com" }, "stop_link");
    const out = await appMentors(kit);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(await idOf(db, "Ana Perez"));
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("an empty pool gives the fallback, with one warning that holds no data", async () => {
    const db = await memdb();
    setSharedDb(db);
    expect(await appMentors(kit)).toBe(kit);
    expect(await appMentors(kit)).toBe(kit);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toMatch(/fallback|kit/i);
    forgetMentors();
    await importRows(db, [mentorRow("A")]);
    expect(await appMentors(kit)).toHaveLength(1); // the pool filled: back to it
  });

  it("a database that is down gives the fallback, and is not asked again for half a minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
    const { db, state } = flaky(await memdb());
    state.down = true;
    setSharedDb(db);
    expect(await appMentors(kit)).toBe(kit);
    const reads = state.reads;
    expect(await appMentors(kit)).toBe(kit);
    expect(state.reads).toBe(reads); // no second attempt (each one could take a connection timeout)
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).not.toMatch(/down|@|mysql:/); // no error text, no URL
    state.down = false;
    vi.setSystemTime(new Date("2026-12-12T10:00:31Z"));
    await importRows(db, [mentorRow("A")]);
    expect(await appMentors(kit)).toHaveLength(1);
  });

  it("POOL_DISABLED=1 forces the fallback without touching the database", async () => {
    const { db, state } = flaky(await memdb());
    setSharedDb(db);
    await importRows(db, [mentorRow("A")]);
    const reads = state.reads;
    vi.stubEnv("POOL_DISABLED", "1");
    expect(await appMentors(kit)).toBe(kit);
    expect(state.reads).toBe(reads);
  });
});

dbDescribe("the app never waits on a sick database", () => {
  const kit = [{ id: "R001" }] as never[];

  it("fewer complete mentors than POOL_MIN_MENTORS (default 20) gives the kit", async () => {
    const db = await memdb();
    setSharedDb(db);
    await importRows(db, [mentorRow("A"), mentorRow("B", { emails: ["b@example.com"] })]);
    expect(await appMentors(kit)).toBe(kit);
    vi.stubEnv("POOL_MIN_MENTORS", "2");
    forgetMentors();
    expect(await appMentors(kit)).toHaveLength(2);
  });

  it("a database that accepts the connection and then hangs gives the kit after the timeout, then is skipped", async () => {
    const db = await memdb();
    const never = () => new Promise<never>(() => {});
    setSharedDb({ ...db, all: never, get: never } as unknown as Db);
    const t0 = Date.now();
    expect(await appMentors(kit)).toBe(kit);
    expect(Date.now() - t0).toBeLessThan(5_000);
    const t1 = Date.now();
    expect(await appMentors(kit)).toBe(kit); // marked down: no second wait
    expect(Date.now() - t1).toBeLessThan(100);
    await expect(displayName("p_x")).rejects.toThrow(); // caminos shows the neutral label
  });

  it("displayName gives up after its timeout", async () => {
    const db = await memdb();
    const never = () => new Promise<never>(() => {});
    setSharedDb({ ...db, all: never, get: never } as unknown as Db);
    const t0 = Date.now();
    await expect(displayName("p_x")).rejects.toThrow(/timed out/);
    expect(Date.now() - t0).toBeLessThan(4_000);
  });
});

describe("handleMentor without a database", () => {
  it("steps aside, so the app answers its own 404", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const { handleMentor } = await import("../src/web");
    const res = { headersSent: false, writeHead: vi.fn(), end: vi.fn(), setHeader: vi.fn() };
    expect(await handleMentor({ url: "/mentor/abc", method: "GET", headers: {} } as never, res as never)).toBe(false);
    expect(res.writeHead).not.toHaveBeenCalled();
  });
});

