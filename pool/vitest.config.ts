import { defineConfig } from "vitest/config";
// POOL_NOW pins "today" for caps and recency; tests never call Claude. The DB suites talk to a real MySQL
// (see tests/helpers.ts): importing the 200 kit people takes a few seconds, so the timeouts are generous.
export default defineConfig({
  test: { globalSetup: ["./tests/global-setup.ts"], env: { POOL_NOW: "2026-12-12", POOL_SECRET: "test-secret" }, testTimeout: 60_000, hookTimeout: 60_000 },
});
