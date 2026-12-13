import { beforeEach, describe, expect, it, vi } from "vitest";

// web-push is mocked: no request ever leaves the test. The store (MySQL) is faked through the module's deps.
vi.mock("web-push", () => ({ sendNotification: vi.fn() }));

import * as webpush from "web-push";
import { BadRequest } from "../src/errors";
import { checkEndpoint, checkSubscription, publicKeyFor, sendPush, sendPushOnce, subscribe, vapidConfig, type PushDeps } from "../src/push";

const sendNotification = vi.mocked(webpush.sendNotification);
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc-endpoint-SECRET-1";
const ENDPOINT_2 = "https://web.push.apple.com/QWERTY-endpoint-SECRET-2";
const P256DH = Buffer.alloc(65, 7).toString("base64url");
const AUTH = Buffer.alloc(16, 9).toString("base64url");
const sub = (endpoint = ENDPOINT) => ({ endpoint, p256dh: P256DH, auth: AUTH });
const PAYLOAD = { title: "Routes", body: "Lucia accepted to talk with you. Pick a time.", url: "/comunidad/", tag: "r_1:accepted" };
const KEYS = { VAPID_PUBLIC_KEY: "PUB-KEY-xyz", VAPID_PRIVATE_KEY: "PRIVATE-KEY-do-not-log", DATABASE_URL: "mysql://x" };

function fakes(subs = [sub()], over: Partial<PushDeps> = {}) {
  const log = vi.fn();
  const marks = new Set<string>();
  const deps: PushDeps = {
    config: () => ({ publicKey: KEYS.VAPID_PUBLIC_KEY, privateKey: KEYS.VAPID_PRIVATE_KEY, subject: "https://caminos.test" }),
    list: vi.fn(async () => subs),
    put: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    claim: vi.fn(async (s: string, id: string) => (marks.has(`${s}|${id}`) ? false : (marks.add(`${s}|${id}`), true))),
    release: vi.fn(async (s: string, id: string) => void marks.delete(`${s}|${id}`)),
    send: sendNotification as unknown as PushDeps["send"],
    log,
    ...over,
  };
  return { deps, log, marks };
}
const logged = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map((c) => String(c[0])).join("\n");
const failure = (statusCode: number) => Object.assign(new Error(`push service said ${ENDPOINT}`), { statusCode });

beforeEach(() => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
});

describe("the subscription the browser sends", () => {
  const good = { endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: AUTH } };

  it("accepts a real PushSubscription shape and returns only endpoint and keys", () => {
    expect(checkSubscription({ ...good, expirationTime: null, extra: "dropped" })).toEqual(sub());
    for (const e of [ENDPOINT_2, "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc", "https://web.push.apple.com/abc"]) {
      expect(checkSubscription({ ...good, endpoint: e }).endpoint).toBe(e);
    }
  });

  it("refuses anything that is not an https endpoint of a push service", () => {
    const bad: unknown[] = [
      "http://fcm.googleapis.com/fcm/send/abc", // not https
      "https://evil.example.com/hook", // not a push service
      "https://fcm.googleapis.com.evil.com/x", // look-alike host
      "https://127.0.0.1/x", "https://localhost/x", "https://mysql.railway.internal/x", "https://169.254.169.254/latest",
      "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x",
      "javascript:alert(1)", "not a url", "", null, 42, {}, "https://fcm.googleapis.com/" + "a".repeat(700),
    ];
    for (const e of bad) expect(() => checkEndpoint(e), String(e).slice(0, 50)).toThrow(BadRequest);
  });

  it("refuses a missing or malformed shape and keys of the wrong size", () => {
    for (const s of [null, undefined, "x", [], {}, { endpoint: ENDPOINT }, { endpoint: ENDPOINT, keys: {} }, { endpoint: ENDPOINT, keys: { p256dh: P256DH } },
      { endpoint: ENDPOINT, keys: { p256dh: AUTH, auth: AUTH } }, // 16 bytes where 65 are needed
      { endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: P256DH } },
      { endpoint: ENDPOINT, keys: { p256dh: "not base64url!!", auth: AUTH } },
      { endpoint: ENDPOINT, keys: { p256dh: 5, auth: AUTH } }]) {
      expect(() => checkSubscription(s), JSON.stringify(s)?.slice(0, 60)).toThrow(BadRequest);
    }
  });
});

describe("push is off without keys or a database, and never for demo seekers", () => {
  it("needs both VAPID keys and DATABASE_URL; the subject defaults to the live URL", () => {
    expect(vapidConfig({})).toBeNull();
    expect(vapidConfig({ ...KEYS, VAPID_PRIVATE_KEY: "" })).toBeNull();
    expect(vapidConfig({ ...KEYS, DATABASE_URL: "" })).toBeNull();
    expect(vapidConfig(KEYS)).toEqual({ publicKey: "PUB-KEY-xyz", privateKey: "PRIVATE-KEY-do-not-log", subject: "https://caminos-production.up.railway.app" });
    expect(vapidConfig({ ...KEYS, VAPID_SUBJECT: "mailto:team@example.com" })?.subject).toBe("mailto:team@example.com");
  });

  it("the public key is given to a real seeker only", () => {
    expect(publicKeyFor("g-1", KEYS)).toBe("PUB-KEY-xyz");
    expect(publicKeyFor("g-1", {})).toBeNull();
    expect(publicKeyFor("demo-abc", KEYS)).toBeNull();
    expect(publicKeyFor("demo-test-abc", KEYS)).toBeNull();
  });

  it("without keys: a dry-run line, nothing sent, nothing read, nothing breaks", async () => {
    const { deps, log } = fakes([sub()], { config: () => null });
    expect(await sendPush("g-1", PAYLOAD, deps)).toEqual({ sent: 0, removed: 0, failed: 0, skipped: "off" });
    expect(await sendPushOnce("g-1", "r_1:accepted", PAYLOAD, deps)).toMatchObject({ skipped: "off" });
    expect(sendNotification).not.toHaveBeenCalled();
    expect(deps.list).not.toHaveBeenCalled();
    expect(deps.claim).not.toHaveBeenCalled();
    expect(logged(log)).toContain("dry run");
    expect(await subscribe("g-1", sub(), deps)).toEqual({ ok: false, reason: "off" });
    expect(deps.put).not.toHaveBeenCalled();
  });

  it("a demo or test seeker never gets a push, is never marked and never stores a subscription", async () => {
    const { deps } = fakes();
    for (const id of ["demo-abc123", "demo-test-abc123"]) {
      expect(await sendPush(id, PAYLOAD, deps)).toMatchObject({ sent: 0, skipped: "demo" });
      expect(await sendPushOnce(id, "r_1:accepted", PAYLOAD, deps)).toMatchObject({ sent: 0, skipped: "demo" });
      expect(await subscribe(id, sub(), deps)).toEqual({ ok: false, reason: "demo" });
    }
    expect(sendNotification).not.toHaveBeenCalled();
    expect(deps.list).not.toHaveBeenCalled();
    expect(deps.claim).not.toHaveBeenCalled();
    expect(deps.put).not.toHaveBeenCalled();
  });

  it("stores a subscription for a real seeker when push is on", async () => {
    const { deps } = fakes();
    expect(await subscribe("g-1", sub(), deps)).toEqual({ ok: true });
    expect(deps.put).toHaveBeenCalledWith("g-1", sub());
  });
});

describe("sendPush", () => {
  it("sends the payload to every device with the VAPID details, and reports counts", async () => {
    const { deps } = fakes([sub(), sub(ENDPOINT_2)]);
    expect(await sendPush("g-1", PAYLOAD, deps)).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const [target, body, options] = sendNotification.mock.calls[0] as [any, string, any];
    expect(target).toEqual({ endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: AUTH } });
    expect(JSON.parse(body)).toEqual(PAYLOAD);
    expect(options).toMatchObject({ vapidDetails: { subject: "https://caminos.test", publicKey: "PUB-KEY-xyz", privateKey: "PRIVATE-KEY-do-not-log" }, TTL: expect.any(Number), timeout: expect.any(Number) });
    expect(sendNotification.mock.calls[1][0]).toMatchObject({ endpoint: ENDPOINT_2 });
  });

  it("sends to every device at once: a slow push service does not hold up the others", async () => {
    let slowDone!: () => void;
    sendNotification.mockReset();
    sendNotification
      .mockImplementationOnce(() => new Promise((ok) => (slowDone = () => ok({ statusCode: 201, body: "", headers: {} }))))
      .mockResolvedValueOnce({ statusCode: 201, body: "", headers: {} });
    const { deps } = fakes([sub(), sub(ENDPOINT_2)]);
    const p = sendPush("g-1", PAYLOAD, deps);
    await vi.waitFor(() => expect(sendNotification).toHaveBeenCalledTimes(2)); // the second started while the first is pending
    slowDone();
    expect(await p).toEqual({ sent: 2, removed: 0, failed: 0 });
  });

  it("a 410 or a 404 deletes that subscription and only that one; the other device still gets the push", async () => {
    for (const code of [410, 404]) {
      sendNotification.mockReset();
      sendNotification.mockRejectedValueOnce(failure(code)).mockResolvedValueOnce({ statusCode: 201, body: "", headers: {} });
      const { deps } = fakes([sub(), sub(ENDPOINT_2)]);
      expect(await sendPush("g-1", PAYLOAD, deps)).toEqual({ sent: 1, removed: 1, failed: 0 });
      expect(deps.remove).toHaveBeenCalledOnce();
      expect(deps.remove).toHaveBeenCalledWith(ENDPOINT);
    }
  });

  it("another failure (a 500, a timeout) keeps the subscription and counts as failed", async () => {
    sendNotification.mockRejectedValueOnce(failure(503)).mockRejectedValueOnce(Object.assign(new Error("socket"), { code: "ETIMEDOUT" }));
    const { deps } = fakes([sub(), sub(ENDPOINT_2)]);
    expect(await sendPush("g-1", PAYLOAD, deps)).toEqual({ sent: 0, removed: 0, failed: 2 });
    expect(deps.remove).not.toHaveBeenCalled();
  });

  it("a seeker with no device is skipped without calling the push service; a failing store never throws", async () => {
    expect(await sendPush("g-1", PAYLOAD, fakes([]).deps)).toMatchObject({ sent: 0, skipped: "none" });
    const { deps, log } = fakes([], { list: vi.fn(async () => { throw Object.assign(new Error("mysql down at db.example"), { code: "ECONNREFUSED" }); }) });
    expect(await sendPush("g-1", PAYLOAD, deps)).toMatchObject({ failed: 1 });
    expect(logged(log)).toContain("ECONNREFUSED");
    expect(logged(log)).not.toContain("db.example");
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("logs hold counts and status codes only: no endpoint, no key, no text of the notification, no seeker id", async () => {
    sendNotification.mockRejectedValueOnce(failure(410)).mockRejectedValueOnce(failure(500)).mockResolvedValueOnce({ statusCode: 201, body: "", headers: {} });
    const { deps, log } = fakes([sub(), sub(ENDPOINT_2), sub("https://updates.push.services.mozilla.com/wpush/v2/THIRD-SECRET")]);
    await sendPush("g-secret-seeker", PAYLOAD, deps);
    const out = logged(log);
    expect(out).toContain("sent 1, removed 1, failed 1");
    expect(out).toContain("500");
    for (const secret of ["SECRET", "https://", P256DH, AUTH, "PRIVATE-KEY", "PUB-KEY", "accepted", "Lucia", "g-secret-seeker", "r_1"]) expect(out, secret).not.toContain(secret);
  });

  it("a payload is clipped and its url can only point inside the app", async () => {
    const { deps } = fakes();
    await sendPush("g-1", { title: "T".repeat(300), body: "B".repeat(900), url: "https://evil.example/phish", tag: "x".repeat(500) }, deps);
    const body = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(body.title.length).toBeLessThanOrEqual(60);
    expect(body.body.length).toBeLessThanOrEqual(200);
    expect(body.tag.length).toBeLessThanOrEqual(100);
    expect(body.url).toBe("/comunidad/");
  });
});

describe("sendPushOnce: each notification goes out once", () => {
  it("the second call for the same id sends nothing; another id still goes out", async () => {
    const { deps } = fakes();
    expect(await sendPushOnce("g-1", "r_1:accepted", PAYLOAD, deps)).toMatchObject({ sent: 1 });
    expect(await sendPushOnce("g-1", "r_1:accepted", PAYLOAD, deps)).toMatchObject({ sent: 0, skipped: "duplicate" });
    expect(await sendPushOnce("g-1", "r_1:upcoming", PAYLOAD, deps)).toMatchObject({ sent: 1 });
    expect(await sendPushOnce("g-2", "r_1:accepted", PAYLOAD, deps)).toMatchObject({ sent: 1 });
    expect(sendNotification).toHaveBeenCalledTimes(3);
  });

  it("two runs at once push once (the mark is claimed before the send)", async () => {
    const { deps } = fakes();
    const out = await Promise.all([1, 2, 3].map(() => sendPushOnce("g-1", "r_9:upcoming", PAYLOAD, deps)));
    expect(out.filter((o) => o.sent === 1)).toHaveLength(1);
    expect(sendNotification).toHaveBeenCalledOnce();
  });

  it("a seeker with no device is not marked (a device added later still gets what is news); a total failure releases the mark", async () => {
    const none = fakes([]);
    expect(await sendPushOnce("g-1", "r_1:accepted", PAYLOAD, none.deps)).toMatchObject({ skipped: "none" });
    expect(none.deps.claim).not.toHaveBeenCalled();

    sendNotification.mockRejectedValue(failure(503));
    const bad = fakes();
    expect(await sendPushOnce("g-1", "r_1:upcoming", PAYLOAD, bad.deps)).toMatchObject({ sent: 0, failed: 1 });
    expect(bad.marks.size).toBe(0); // released: the next pass tries again
    sendNotification.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
    expect(await sendPushOnce("g-1", "r_1:upcoming", PAYLOAD, bad.deps)).toMatchObject({ sent: 1 });

    // a subscription that is gone (410) is not a failure to retry: nothing is left to send to
    sendNotification.mockReset();
    sendNotification.mockRejectedValue(failure(410));
    const gone = fakes();
    await sendPushOnce("g-1", "r_2:upcoming", PAYLOAD, gone.deps);
    expect(gone.marks.size).toBe(1);
  });
});
