// The store's side of the timer pushes (store.ts pushSeekers) on a real MySQL: only seekers with a device AND a booked call
// in the pass's window (pool_request, status 'accepted', scheduled, not cancelled, starting 25 hours ago to 24 hours ahead).
// Uses the pool tests' MySQL (POOL_TEST_DATABASE_URL, by default the local Docker one on 127.0.0.1:3307); skipped when none
// answers. The database is made with the server's default collation, as on Railway, so the join between push_subscriptions
// (default collation) and pool_request (utf8mb4_bin) is tested as it runs there.
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openDb, type Db } from "../../pool/src/db";
import { TEST_BASE, adminOptions, mysqlAnswers } from "../../pool/tests/mysql";

const HAS_DB = await mysqlAnswers();
const NAME = `caminos_push_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
const AT = new Date("2026-12-14T10:00:00.000Z"); // Monday 11:00 in Madrid (+01:00)
const P256DH = Buffer.alloc(65, 7).toString("base64url");
const AUTH = Buffer.alloc(16, 9).toString("base64url");

describe.skipIf(!HAS_DB)("pushSeekers: the seekers a timer pass looks at", () => {
  let pool: Db;
  let store: typeof import("../src/store");
  let n = 0;
  const device = (seekerId: string) => store.putPushSub(seekerId, { endpoint: `https://fcm.googleapis.com/fcm/send/${seekerId}-${n++}`, p256dh: P256DH, auth: AUTH });
  const call = async (seekerId: string, scheduledFor: string | null, o: { status?: string; cancelledAt?: string } = {}) => {
    const c = await mysql.createConnection({ ...adminOptions(), database: NAME });
    await c.query("SET FOREIGN_KEY_CHECKS = 0"); // no mentor rows: only the request matters here
    await c.query("INSERT INTO pool_request (id, seeker_id, mentor_id, status, created_at, scheduled_for, cancelled_at) VALUES (?, ?, 'm1', ?, '2026-12-01', ?, ?)", [
      `r_${n++}`, seekerId, o.status ?? "accepted", scheduledFor, o.cancelledAt ?? null,
    ]);
    await c.end();
  };

  beforeAll(async () => {
    const admin = await mysql.createConnection(adminOptions());
    await admin.query(`CREATE DATABASE \`${NAME}\``);
    await admin.end();
    pool = await openDb(`${TEST_BASE}/${NAME}`); // the pool's tables, from pool/src/schema.sql
    vi.stubEnv("DATABASE_URL", `${TEST_BASE}/${NAME}`);
    vi.stubEnv("DATABASE_SSL", "off");
    store = await import("../src/store");

    await device("g-soon"); // 23.5 hours ahead
    await call("g-soon", "2026-12-15T10:30:00+01:00");
    await device("g-ago"); // started 24 hours ago: the "Did <Name> join?" day
    await call("g-ago", "2026-12-13T11:00:00+01:00");
    await device("g-two"); // two devices and two calls: listed once
    await device("g-two");
    await call("g-two", "2026-12-14T12:00:00+01:00");
    await call("g-two", "2026-12-14T15:00:00.000Z");
    await device("g-far"); // three days ahead
    await call("g-far", "2026-12-17T10:00:00+01:00");
    await device("g-old"); // two days ago
    await call("g-old", "2026-12-12T10:00:00+01:00");
    await device("g-cancel"); // cancelled
    await call("g-cancel", "2026-12-14T18:00:00+01:00", { cancelledAt: "2026-12-13T10:00:00.000Z" });
    await device("g-sent"); // not accepted
    await call("g-sent", "2026-12-14T18:00:00+01:00", { status: "sent" });
    await device("g-picking"); // accepted, no time picked yet
    await call("g-picking", null);
    await call("g-nodevice", "2026-12-14T18:00:00+01:00"); // a call, but no device
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    await pool?.close();
    if (!HAS_DB) return;
    const admin = await mysql.createConnection(adminOptions());
    await admin.query(`DROP DATABASE IF EXISTS \`${NAME}\``);
    await admin.end();
  });

  it("only seekers with a device and an accepted, scheduled, not cancelled call in the window, each once", async () => {
    expect(await store.pushSeekers(2000, AT)).toEqual(["g-ago", "g-soon", "g-two"]);
  });

  it("the window moves with the pass's time", async () => {
    expect(await store.pushSeekers(2000, new Date("2026-12-16T12:00:00.000Z"))).toEqual(["g-far"]);
  });

  it("at the cap: no more than the limit, and one count line in the log without ids", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    expect(await store.pushSeekers(2, AT)).toHaveLength(2);
    const lines = log.mock.calls.map((c) => String(c[0]));
    log.mockRestore();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("capped at 2");
    expect(lines[0]).not.toMatch(/g-/);
  });
});
