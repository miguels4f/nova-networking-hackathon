import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("web-push", () => ({ sendNotification: vi.fn() }));

import * as webpush from "web-push";
import type { Db } from "../../pool/src/db";
import type { SeekerFile } from "../src/interview";
import type { PushDeps } from "../src/push";
import { JOIN_PUSH_HOURS, onCancelledPush, onMentorConfirmedPush, onRequestAccepted, runPushPass, type EventDeps } from "../src/pushEvents";
import type { UpdateView } from "../src/outreach";

const sendNotification = vi.mocked(webpush.sendNotification);
const db = {} as Db;
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/EVENT-SECRET", p256dh: Buffer.alloc(65, 1).toString("base64url"), auth: Buffer.alloc(16, 2).toString("base64url") };
const HOUR = 3_600_000;
const AT = new Date("2026-12-14T10:00:00.000Z");
const iso = (hours: number) => new Date(AT.getTime() + hours * HOUR).toISOString();

const update = (o: Partial<UpdateView> = {}): UpdateView => ({
  requestId: "r_1", mentorFirstName: "Lucia", slots: [], proposal: null, scheduledFor: iso(5), meetingUrl: "https://app.test/reunion/TOK", cancelledBy: null,
  answeredAt: "2026-12-12", scheduledAt: iso(-48), cancelledAt: null, mentorConfirmedAt: null, ...o,
});
const file = (requests: Partial<SeekerFile["requests"] extends (infer R)[] | undefined ? R : never>[] = [], joinAnswered?: unknown): SeekerFile =>
  ({ id: "g-1", profile: {}, sessions: [], requests, ...(joinAnswered ? { joinAnswered } : {}) }) as unknown as SeekerFile;

function fakes(o: { views?: Record<string, UpdateView[]>; files?: Record<string, SeekerFile>; seekers?: string[]; mentorName?: string | null; feedback?: string[] } = {}) {
  const log = vi.fn();
  const marks = new Set<string>();
  const push: PushDeps = {
    config: () => ({ publicKey: "PUB", privateKey: "PRIV", subject: "https://caminos.test" }),
    list: vi.fn(async () => [SUB]),
    put: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    claim: vi.fn(async (s: string, id: string) => (marks.has(`${s}|${id}`) ? false : (marks.add(`${s}|${id}`), true))),
    release: vi.fn(async (s: string, id: string) => void marks.delete(`${s}|${id}`)),
    send: sendNotification as unknown as PushDeps["send"],
    log,
  };
  const views = o.views ?? { "g-1": [update()] };
  const deps: EventDeps = {
    push,
    mentorName: vi.fn(async () => (o.mentorName === undefined ? "Lucia" : o.mentorName)),
    pushSeekers: vi.fn(async () => o.seekers ?? Object.keys(views)),
    callHadFeedback: vi.fn(async (_db: Db, requestId: string) => (o.feedback ?? []).includes(requestId)),
    seekerUpdatesView: vi.fn(async (_db: Db, id: string) => views[id] ?? []),
    getSeeker: vi.fn(async (id: string) => o.files?.[id] ?? file()),
    log,
  };
  return { deps, push, log, marks };
}
/** What went out, as the phone would read it. */
const pushed = () => sendNotification.mock.calls.map((c) => JSON.parse(c[1] as string) as { title: string; body: string; url: string; tag: string });
const logged = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map((c) => String(c[0])).join("\n");

beforeEach(() => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201, body: "", headers: {} });
});

describe("the callbacks of the mentor's pages", () => {
  it("a mentor accepted: '<Name> accepted to talk with you. Pick a time.', once, to the app", async () => {
    const { deps } = fakes();
    const a = { requestId: "r_1", mentorId: "m1", seekerId: "g-1" };
    await onRequestAccepted(a, { ...deps, db });
    await onRequestAccepted(a, { ...deps, db }); // a repeat is not pushed again
    expect(pushed()).toEqual([{ title: "Routes", body: "Lucia accepted to talk with you. Pick a time.", url: "/comunidad/", tag: "r_1:accepted" }]);
  });

  it("a Nova profile (no name for the seeker) or an unknown name is 'A mentor' or 'Your mentor', never a name", async () => {
    await onRequestAccepted({ requestId: "r_1", mentorId: "m1", seekerId: "g-1" }, { ...fakes({ mentorName: null }).deps, db });
    expect(pushed()[0].body).toBe("A mentor accepted to talk with you. Pick a time.");
    const broken = fakes();
    broken.deps.mentorName = vi.fn(async () => { throw Object.assign(new Error("db"), { code: "ECONNRESET" }); });
    await onRequestAccepted({ requestId: "r_2", mentorId: "m1", seekerId: "g-1" }, { ...broken.deps, db });
    expect(pushed()[1].body).toBe("A mentor accepted to talk with you. Pick a time.");
  });

  it("the mentor confirmed: '<Name> confirmed for <time> (Madrid time).'", async () => {
    await onMentorConfirmedPush({ requestId: "r_1", mentorId: "m1", seekerId: "g-1", scheduledFor: "2026-12-15T08:30:00.000Z" }, { ...fakes().deps, db });
    expect(pushed()).toEqual([{ title: "Routes", body: "Lucia confirmed for Tuesday 15 December, 09:30 (Madrid time).", url: "/comunidad/", tag: "r_1:confirmed" }]);
  });

  it("the mentor cancelled: pushed; the seeker's own cancel is not news and pushes nothing", async () => {
    const { deps } = fakes();
    await onCancelledPush({ requestId: "r_1", mentorId: "m1", seekerId: "g-1", by: "seeker" }, { ...deps, db });
    expect(sendNotification).not.toHaveBeenCalled();
    expect(deps.mentorName).not.toHaveBeenCalled();
    await onCancelledPush({ requestId: "r_1", mentorId: "m1", seekerId: "g-1", by: "mentor" }, { ...deps, db });
    expect(pushed()).toEqual([{ title: "Routes", body: "Lucia can't make it to your chat. You can talk to someone else on your route.", url: "/comunidad/", tag: "r_1:cancelled" }]);
  });

  it("demo and test seekers never get one, and nothing is looked up for them", async () => {
    const { deps, push } = fakes();
    for (const seekerId of ["demo-abc", "demo-test-abc"]) {
      await onRequestAccepted({ requestId: "r_1", mentorId: "m1", seekerId }, { ...deps, db });
      await onCancelledPush({ requestId: "r_1", mentorId: "m1", seekerId, by: "mentor" }, { ...deps, db });
      await onMentorConfirmedPush({ requestId: "r_1", mentorId: "m1", seekerId, scheduledFor: iso(5) }, { ...deps, db });
    }
    expect(sendNotification).not.toHaveBeenCalled();
    expect(push.list).not.toHaveBeenCalled();
    expect(deps.mentorName).not.toHaveBeenCalled();
  });

  it("with push off (no keys) every callback is a dry run and nothing breaks", async () => {
    const { deps, log } = fakes();
    deps.push = { ...deps.push, config: () => null };
    await onRequestAccepted({ requestId: "r_1", mentorId: "m1", seekerId: "g-1" }, { ...deps, db });
    await onMentorConfirmedPush({ requestId: "r_1", mentorId: "m1", seekerId: "g-1", scheduledFor: iso(5) }, { ...deps, db });
    expect(sendNotification).not.toHaveBeenCalled();
    expect(logged(log)).toContain("dry run");
  });
});

describe("the timer pass: 'Coming up' and 'Did <Name> join your chat?'", () => {
  it("pushes 'Coming up' for a call within 24 hours, once however many passes run", async () => {
    const { deps } = fakes({ views: { "g-1": [update({ scheduledFor: "2026-12-15T09:30:00.000Z" })] } }); // 23.5 h ahead
    expect(await runPushPass(db, deps, AT)).toEqual({ upcoming: 1, joinQuestion: 0, skipped: 0, failed: 0 });
    expect(pushed()).toEqual([{ title: "Routes", body: "Coming up: your chat with Lucia at Tuesday 15 December, 10:30 (Madrid time).", url: "/comunidad/", tag: "r_1:upcoming" }]);
    const again = await runPushPass(db, deps, new Date(AT.getTime() + 15 * 60_000));
    expect(again).toMatchObject({ upcoming: 0, skipped: 1 });
    expect(sendNotification).toHaveBeenCalledOnce();
  });

  it("not before the 24 hour window, and not for a call that already started", async () => {
    const { deps } = fakes({ views: { "g-1": [update({ requestId: "r_far", scheduledFor: iso(24.5) }), update({ requestId: "r_edge", scheduledFor: iso(24) }), update({ requestId: "r_started", scheduledFor: iso(-0.1) })] } });
    await runPushPass(db, deps, AT);
    expect(pushed().map((p) => p.tag)).toEqual(["r_edge:upcoming"]);
  });

  it("asks 'Did <Name> join your chat?' once the 30 minute slot is over, not before, and not after the first day", async () => {
    const views = { "g-1": [update({ requestId: "r_early", scheduledFor: iso(-0.4) }), update({ requestId: "r_due", scheduledFor: iso(-0.6) }), update({ requestId: "r_old", scheduledFor: iso(-0.5 - JOIN_PUSH_HOURS - 1) })] };
    const { deps } = fakes({ views });
    const c = await runPushPass(db, deps, AT);
    expect(c).toMatchObject({ upcoming: 0, joinQuestion: 1 });
    expect(pushed()).toEqual([{ title: "Routes", body: "Did Lucia join your chat?", url: "/comunidad/", tag: "r_due:joined_question" }]);
    await runPushPass(db, deps, new Date(AT.getTime() + 3 * 60_000)); // the next pass (r_early is not over yet): once only
    expect(sendNotification).toHaveBeenCalledOnce();
  });

  it("does not ask when the seeker already answered, or when their record shows the call happened", async () => {
    const answered = { requestId: "r_a", joined: true, at: iso(-1) };
    const views = { "g-1": [update({ requestId: "r_a", scheduledFor: iso(-2) }), update({ requestId: "r_b", scheduledFor: iso(-2) }), update({ requestId: "r_c", scheduledFor: iso(-2) })] };
    const files = {
      "g-1": file(
        [
          { poolRequestId: "r_b", via: "pool", meeting: { metAt: iso(-1), feedback: [{ role: "seeker", text: "It went well" }] } },
          { poolRequestId: "r_c", via: "pool", mentorSide: { interview: [], feedback: [], feedbackDone: true } },
        ],
        [answered],
      ),
    };
    const { deps } = fakes({ views, files });
    await runPushPass(db, deps, AT);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("does not ask when the pool shows the call happened (feedback from either side, as recordNoShow), even with an empty seeker file", async () => {
    const views = { "g-1": [update({ requestId: "r_fb", scheduledFor: iso(-2) }), update({ requestId: "r_none", scheduledFor: iso(-2) })] };
    const { deps } = fakes({ views, feedback: ["r_fb"] });
    expect(await runPushPass(db, deps, AT)).toMatchObject({ joinQuestion: 1 });
    expect(pushed().map((p) => p.tag)).toEqual(["r_none:joined_question"]);
    expect(deps.callHadFeedback).toHaveBeenCalledWith(db, "r_fb");
  });

  it("a pool lookup that fails counts as a failure for that seeker, and nothing is pushed on a guess", async () => {
    const views = { "g-1": [update({ requestId: "r_x", scheduledFor: iso(-2) })] };
    const { deps } = fakes({ views });
    deps.callHadFeedback = vi.fn(async () => { throw Object.assign(new Error("db"), { code: "ECONNRESET" }); });
    expect(await runPushPass(db, deps, AT)).toMatchObject({ joinQuestion: 0, failed: 1 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("asks the store only for the seekers of this pass, at the pass's time", async () => {
    const { deps } = fakes();
    await runPushPass(db, deps, AT);
    expect(deps.pushSeekers).toHaveBeenCalledWith(expect.any(Number), AT);
  });

  it("a cancelled call, an accepted request still waiting for a time, and a demo call get nothing", async () => {
    const views = {
      "g-1": [
        update({ requestId: "r_cancelled", scheduledFor: null, cancelledBy: "mentor", cancelledAt: iso(-3) }), // the cancel was pushed by the callback
        update({ requestId: "r_picking", scheduledFor: null, slots: [iso(30), iso(50)], proposal: iso(30) }), // accepted, the seeker has not picked: the accept push was the callback's
        update({ requestId: "demo_1", scheduledFor: iso(5) }),
      ],
    };
    const { deps } = fakes({ views });
    expect(await runPushPass(db, deps, AT)).toEqual({ upcoming: 0, joinQuestion: 0, skipped: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("looks only at seekers with a device, never at a demo seeker, and a failure for one does not stop the others", async () => {
    const views = { "g-1": [update()], "g-2": [update({ requestId: "r_2" })], "demo-x": [update({ requestId: "r_3" })] };
    const { deps, log } = fakes({ views, seekers: ["g-1", "demo-x", "g-2"] });
    deps.seekerUpdatesView = vi.fn(async (_db: Db, id: string) => {
      if (id === "g-1") throw Object.assign(new Error("mysql://u:p@db.example"), { code: "ECONNRESET" });
      return views[id as keyof typeof views];
    });
    expect(await runPushPass(db, deps, AT)).toEqual({ upcoming: 1, joinQuestion: 0, skipped: 0, failed: 1 });
    expect(pushed().map((p) => p.tag)).toEqual(["r_2:upcoming"]);
    expect(deps.seekerUpdatesView).not.toHaveBeenCalledWith(db, "demo-x");
    expect(logged(log)).toContain("ECONNRESET");
    expect(logged(log)).not.toContain("db.example");
  });

  it("with push off the pass is a dry run: the store is never marked", async () => {
    const { deps, push } = fakes();
    deps.push = { ...push, config: () => null };
    const c = await runPushPass(db, deps, AT);
    expect(c.upcoming).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
    expect(push.claim).not.toHaveBeenCalled();
  });
});

describe("what a push may say", () => {
  it("never mentions a waiting or declined request, a count, or a contact, whatever the events are", async () => {
    const views = { "g-1": [update({ requestId: "r_1", scheduledFor: iso(5) }), update({ requestId: "r_2", scheduledFor: iso(-1) })] };
    const { deps, log } = fakes({ views });
    await onRequestAccepted({ requestId: "r_3", mentorId: "m1", seekerId: "g-1" }, { ...deps, db });
    await onMentorConfirmedPush({ requestId: "r_1", mentorId: "m1", seekerId: "g-1", scheduledFor: iso(5) }, { ...deps, db });
    await onCancelledPush({ requestId: "r_4", mentorId: "m1", seekerId: "g-1", by: "mentor" }, { ...deps, db });
    await runPushPass(db, deps, AT);
    const all = pushed();
    expect(all.map((p) => p.tag).sort()).toEqual(["r_1:confirmed", "r_1:upcoming", "r_2:joined_question", "r_3:accepted", "r_4:cancelled"]);
    for (const p of all) {
      expect(p.title).toBe("Routes");
      expect(p.url).toBe("/comunidad/");
      expect(`${p.title} ${p.body}`).not.toMatch(/waiting|pending|declin|reject|expired|no reply|\d+ (requests|people|mentors|profiles)|@|mailto|tel:|https?:|\+\d{6,}/i);
    }
    // logs: counts and codes only
    const out = logged(log);
    for (const secret of ["EVENT-SECRET", "https://", "Lucia", "g-1", "r_1", "PRIV"]) expect(out, secret).not.toContain(secret);
  });
});
