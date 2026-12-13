import type http from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, run, type Db } from "../src/db";
import { importRows } from "../src/import";
import { attendLink, requestLink } from "../src/links";
import { recordRequest } from "../src/requests";
import { callbacksSettled, handleMentor, setOnMentorConfirmed, setOnRequestAccepted } from "../src/web";
import { dbDescribe, memdb, mentorRow } from "./helpers";

// The callbacks behind the seeker's push notifications (caminos/src/pushEvents.ts): "a mentor accepted" and "the mentor
// confirmed". They are fired, not awaited: callbacksSettled() waits for them in the tests.
beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "http://example.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setOnRequestAccepted(undefined);
  setOnMentorConfirmed(undefined);
});

// POOL_NOW in tests is 2026-12-12 (a Saturday, midnight UTC). Monday 14 Dec is CET (+01:00).
const MON_9 = "2026-12-14T09:00:00+01:00";
const TUE_9 = "2026-12-15T09:00:00+01:00";

type Reply = { status: number; body: string };
async function hit(db: Db, method: string, url: string, body = ""): Promise<Reply> {
  const req = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url, headers: { "content-type": "application/x-www-form-urlencoded" } }) as unknown as http.IncomingMessage;
  const out: Reply = { status: 0, body: "" };
  const res = {
    headersSent: false,
    writeHead(status: number) {
      out.status = status;
      res.headersSent = true;
    },
    end(b?: string) {
      out.body = b ?? "";
    },
  };
  await handleMentor(req, res as unknown as http.ServerResponse, db);
  return out;
}
const pathOf = (link: string) => new URL(link).pathname;
const form = (o: Record<string, string | string[]>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString();
const idOf = async (db: Db, name: string) => (await get<{ id: string }>(db, "SELECT id FROM pool_person WHERE name = ?", name))!.id;
const answer = (link: string) => `${pathOf(link)}/answer`;

dbDescribe("the accept callback (the seeker's push: a mentor said yes)", () => {
  it("is called once after a successful accept, with the request, the mentor and the seeker; the page does not wait on a failure", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const mentor = await idOf(db, "Person A");
    const r = await recordRequest(db, { seekerId: "g-77", mentorId: mentor });
    const cb = vi.fn(async () => undefined);
    setOnRequestAccepted(cb);
    const ok = await hit(db, "POST", answer(await requestLink(db, r, "accept")), form({ a: "accept", slot: MON_9 }));
    expect(ok.status).toBe(200);
    expect(ok.body).toContain("Thank you for accepting");
    await callbacksSettled();
    expect(cb).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledWith({ requestId: r, mentorId: mentor, seekerId: "g-77" });
    // a second press of the same button is not a second accept: no second callback
    await hit(db, "POST", answer(await requestLink(db, r, "accept")), form({ a: "accept", slot: MON_9 }));
    await callbacksSettled();
    expect(cb).toHaveBeenCalledOnce();
  });

  it("is not called for a decline, for a refused time or when nobody registered one", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A"), mentorRow("B")]);
    const a = await idOf(db, "Person A");
    const b = await idOf(db, "Person B");
    const declined = await recordRequest(db, { seekerId: "g-1", mentorId: a });
    const refused = await recordRequest(db, { seekerId: "g-2", mentorId: b });
    const cb = vi.fn(async () => undefined);
    setOnRequestAccepted(cb);
    await hit(db, "POST", answer(await requestLink(db, declined, "decline")), form({ a: "decline" }));
    const bad = await hit(db, "POST", answer(await requestLink(db, refused, "accept")), form({ a: "accept" })); // no time ticked
    expect(bad.status).toBe(200);
    await callbacksSettled();
    expect(cb).not.toHaveBeenCalled();
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", refused)).toMatchObject({ status: "sent" });
    setOnRequestAccepted(undefined);
    expect((await hit(db, "POST", answer(await requestLink(db, refused, "accept")), form({ a: "accept", slot: MON_9 }))).status).toBe(200); // no callback: nothing breaks
  });

  it("a callback that fails is logged by its code only and does not undo the accept or fail the page", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const mentor = await idOf(db, "Person A");
    const r = await recordRequest(db, { seekerId: "g-77", mentorId: mentor });
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setOnRequestAccepted(async () => {
      throw Object.assign(new Error("push to https://push.example/ana@example.com failed"), { code: "EPUSH" });
    });
    const ok = await hit(db, "POST", answer(await requestLink(db, r, "accept")), form({ a: "accept", slot: MON_9 }));
    expect(ok.body).toContain("Thank you for accepting");
    expect(await get(db, "SELECT status FROM pool_request WHERE id = ?", r)).toMatchObject({ status: "accepted" });
    await callbacksSettled();
    expect(err).toHaveBeenCalledOnce();
    expect(String(err.mock.calls[0][0])).toBe("[mentor] accept_callback EPUSH");
    err.mockRestore();
  });

  it("the mentor's page never waits for the callback: it answers while the push is still on its way", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const mentor = await idOf(db, "Person A");
    const r = await recordRequest(db, { seekerId: "g-77", mentorId: mentor });
    let finish!: () => void;
    let done = false;
    setOnRequestAccepted(() => new Promise<void>((ok) => (finish = () => ((done = true), ok()))));
    const ok = await hit(db, "POST", answer(await requestLink(db, r, "accept")), form({ a: "accept", slot: MON_9 }));
    expect(ok.body).toContain("Thank you for accepting");
    expect(done).toBe(false); // the page is out, the push is not
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    finish();
    await callbacksSettled();
    expect(done).toBe(true);
  });
});

dbDescribe("the confirmed callback (the seeker's push: the mentor will be there)", () => {
  const booked = async (db: Db, mentor: string) => {
    const id = "r_push1";
    await run(db, "INSERT INTO pool_request (id, seeker_id, mentor_id, message, status, created_at, answered_at, scheduled_for, scheduled_at) VALUES (?, 's1', ?, 'Hi', 'accepted', '2026-12-12', '2026-12-12', ?, ?)", id, mentor, TUE_9, "2026-12-01T00:00:00.000Z");
    return id;
  };

  it("fires on the mentor's first 'I'll be there' only, never on the seeker's or on a repeat", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const mentor = await idOf(db, "Person A");
    const r = await booked(db, mentor);
    const cb = vi.fn(async () => undefined);
    setOnMentorConfirmed(cb);
    await hit(db, "POST", pathOf(await attendLink(db, r, "seeker")));
    await callbacksSettled();
    expect(cb).not.toHaveBeenCalled();
    expect((await hit(db, "POST", pathOf(await attendLink(db, r, "mentor")))).status).toBe(200);
    await callbacksSettled();
    expect(cb).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledWith({ requestId: r, mentorId: mentor, seekerId: "s1", scheduledFor: TUE_9 });
    await hit(db, "POST", pathOf(await attendLink(db, r, "mentor")));
    await callbacksSettled();
    expect(cb).toHaveBeenCalledOnce();
  });

  it("the attendance page answers without waiting for a slow callback", async () => {
    const db = await memdb();
    await importRows(db, [mentorRow("A")]);
    const mentor = await idOf(db, "Person A");
    const r = await booked(db, mentor);
    let finish: (() => void) | undefined;
    setOnMentorConfirmed(() => new Promise<void>((ok) => (finish = ok)));
    expect((await hit(db, "POST", pathOf(await attendLink(db, r, "mentor")))).status).toBe(200);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function")); // started, still pending
    finish!();
    await callbacksSettled();
  });
});
