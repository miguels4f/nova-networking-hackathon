import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { budgetSpent, costOf, readSpend, recordUsage } from "@/lib/spend";

beforeEach(() => {
  process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "proto-spend-"));
});

describe("Claude spend safety net", () => {
  it("prices Opus 5.5 usage: 4 USD in, 20 USD out per million tokens", () => {
    expect(costOf({ input_tokens: 1_000_000, output_tokens: 0 })).toBe(4);
    expect(costOf({ input_tokens: 2_000, output_tokens: 3_000 })).toBeCloseTo(0.068);
    expect(costOf({ cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.2);
  });

  it("keeps a running total and stops before the 100 USD limit", () => {
    expect(budgetSpent()).toBe(false);
    recordUsage({ output_tokens: 4_000_000 }); // 80 USD
    expect(readSpend()).toMatchObject({ usd: 80, calls: 1 });
    expect(budgetSpent()).toBe(false);
    recordUsage({ output_tokens: 750_000 }); // +15 USD = 95, inside the 5 USD margin
    expect(budgetSpent()).toBe(true);
  });
});
