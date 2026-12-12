// Demo accounts never spend Claude credits on answers we already have. Every Claude request made while
// serving a demo account goes through replayFetch: the exact request (URL + body) is looked up among the
// recorded answers and replayed. The first time a request is seen, Claude answers it and the answer is kept,
// so each demo answer is paid once (decided by Miguel, Sat 12 Dec). With DEMO_REPLAY=only nothing is ever
// recorded: a miss fails at once (HTTP 400, no retry) and the route uses its usual fallback (the fixed
// script, the rules order, the template), so nothing is billed. Demo sign-in is public, so recording stops
// at DEMO_REPLAY_MAX answers (default 1500): past it, demo misses also fail closed and cost nothing.
// Real (Google) accounts are untouched: outside a demo scope this is the plain fetch.
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import { countReplays, getReplay, putReplay } from "./store";

const scope = new AsyncLocalStorage<boolean>();

/** Run fn as a demo account's request (demo = true) or a real one. */
export const inDemo = <T>(demo: boolean, fn: () => Promise<T>) => scope.run(demo, fn);
export const recording = () => process.env.DEMO_REPLAY !== "only";

const stats = { hits: 0, misses: 0, recorded: 0 };
let inFlight = 0;
export const replayStats = () => ({ ...stats });

export const replayFetch: typeof fetch = async (input, init) => {
  if (!scope.getStore()) return fetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const body = typeof init?.body === "string" ? init.body : "";
  const key = crypto.createHash("sha256").update(url + "\n" + body).digest("hex");
  const saved = await getReplay(key).catch(() => null);
  if (saved) {
    stats.hits++;
    return new Response(saved.body, { status: 200, headers: { "content-type": saved.contentType } });
  }
  const max = Number(process.env.DEMO_REPLAY_MAX) || 1500;
  const miss = () => {
    stats.misses++;
    console.warn(`[caminos] demo: no recorded Claude answer (${key.slice(0, 8)}), using the fallback`);
    return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "demo: no recorded answer" } }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  };
  // Reserve a slot before any await (one server process on Railway): at most 8 calls in flight, and calls in
  // flight count against the cap too.
  if (!recording() || inFlight >= 8) return miss();
  inFlight++;
  try {
    if ((await countReplays().catch(() => max)) + inFlight > max) return miss();
    const res = await fetch(input, init);
    if (!res.ok) return res;
    const text = await res.text();
    const contentType = res.headers.get("content-type") ?? "application/json";
    await putReplay(key, contentType, text).then(() => stats.recorded++, (err) => console.warn(`[caminos] demo: could not record an answer: ${(err as Error).message}`));
    return new Response(text, { status: res.status, headers: { "content-type": contentType, "request-id": res.headers.get("request-id") ?? "" } });
  } finally {
    inFlight--;
  }
};
