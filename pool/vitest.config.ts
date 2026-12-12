import { defineConfig } from "vitest/config";
// POOL_NOW pins "today" for caps and recency; tests never call Claude.
export default defineConfig({ test: { env: { POOL_NOW: "2026-12-12", POOL_SECRET: "test-secret" } } });
