import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { STORE_DIR } from "./paths";
import type { CallRequest, Guide } from "./types";

// A JSON file in the git-ignored data/ folder. Enough for one laptop running the demo.
type Db = { guides: Guide[]; requests: CallRequest[] };

const file = path.join(STORE_DIR, "store.json");

export function read(): Db {
  if (!fs.existsSync(file)) return { guides: [], requests: [] };
  return JSON.parse(fs.readFileSync(file, "utf8")) as Db;
}

function write(db: Db) {
  fs.mkdirSync(STORE_DIR, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}

export const newId = () => crypto.randomBytes(4).toString("hex");

export function update<T>(fn: (db: Db) => T): T {
  const db = read();
  const out = fn(db);
  write(db);
  return out;
}

export function reset() {
  write({ guides: [], requests: [] });
}
