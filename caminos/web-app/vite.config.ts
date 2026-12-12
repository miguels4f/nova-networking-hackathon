// Vite config for the seeker web (React). Build: `npm run web:build` -> web-app/dist, served by src/server.ts.
// Live reload: `npm run dev` (server on 5173) + `npm run web:dev` (Vite on 5174, proxies the server routes).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const target = "http://127.0.0.1:5173";
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { port: 5174, proxy: { "/api": target, "/vendor": target, "/mentor": target, "/comunidad": target } },
});
