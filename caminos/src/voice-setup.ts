// npm run voice:setup -> creates (or updates) the ElevenLabs voice agent with our interviewer prompt.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setupCli } from "./voice";

const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env.local");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
setupCli(envFile).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
