import fs from "node:fs";
import path from "node:path";
import { STORE_DIR } from "./paths";

// In-app safety net for Claude spend. The hard limit is the Console workspace spend limit;
// this keeps a running estimate from each response's usage and stops calling Claude
// (the app falls back to the template) before the estimate reaches the limit.

// claude-opus-5-5, USD per million tokens (Anthropic first-party rates, cached 2026-11-03).
// Cache writes at 1.25x input. Thinking tokens are billed as output and are included in output_tokens.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };

export const LIMIT_USD = Number(process.env.CLAUDE_SPEND_LIMIT_USD ?? 100);
// Stop a little before the limit: several calls can be in flight at once (prewarm runs four).
const MARGIN_USD = 5;

type Usage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};
type Ledger = { usd: number; calls: number; since: string };

const file = () => path.join(STORE_DIR(), "spend.json");

export function readSpend(): Ledger {
  if (!fs.existsSync(file())) return { usd: 0, calls: 0, since: new Date().toISOString() };
  return JSON.parse(fs.readFileSync(file(), "utf8")) as Ledger;
}

export function costOf(u: Usage): number {
  const n = (x?: number | null) => x ?? 0;
  return (
    (n(u.input_tokens) * PRICE.input +
      n(u.output_tokens) * PRICE.output +
      n(u.cache_creation_input_tokens) * PRICE.cacheWrite +
      n(u.cache_read_input_tokens) * PRICE.cacheRead) /
    1_000_000
  );
}

export function recordUsage(u: Usage) {
  const l = readSpend();
  const next = { ...l, usd: l.usd + costOf(u), calls: l.calls + 1 };
  fs.mkdirSync(STORE_DIR(), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(next, null, 2));
}

/** True when the estimate is close enough to the limit that no new call should start. */
export const budgetSpent = () => readSpend().usd >= LIMIT_USD - MARGIN_USD;
