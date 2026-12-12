import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { REPO_ROOT } from "./db";
import { handleMeeting, handleMentor } from "./web";

// A standalone server for working on the mentor pages alone: npm run dev:mentor -> http://127.0.0.1:5174
// (POOL_PORT / POOL_HOST override). In the app, caminos/src/server.ts calls handleMentor itself.
// Needs DATABASE_URL; set PUBLIC_URL=http://127.0.0.1:5174 so mentorLink() builds links to this server.

for (const file of [path.join(REPO_ROOT, ".env.local"), path.join(REPO_ROOT, "pool", ".env.local")]) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

const PORT = Number(process.env.POOL_PORT ?? 5174);
const HOST = process.env.POOL_HOST ?? "127.0.0.1";

http
  .createServer(async (req, res) => {
    if ((await handleMentor(req, res)) || (await handleMeeting(req, res))) return;
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("pool dev server: the pages are under /mentor/<token>, /reunion/<token>");
  })
  .listen(PORT, HOST, () => console.log(`pool mentor pages on http://${HOST}:${PORT}/mentor/<token> (make a link: npx tsx src/cli.ts link <personId>)`));
