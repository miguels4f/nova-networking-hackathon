import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { STORE_DIR } from "./paths";
import type { Brief, CallRequest, Guide } from "./types";

// A JSON file in the git-ignored data/ folder. Enough for one laptop running the demo.
// `shown` keeps the brief each seeker saw for a hero|route|guide, so booking stores that one.
type Db = { guides: Guide[]; requests: CallRequest[]; shown: Record<string, Brief> };

const file = () => path.join(STORE_DIR(), "store.json");

export function read(): Db {
  if (!fs.existsSync(file())) return { guides: [], requests: [], shown: {} };
  const db = JSON.parse(fs.readFileSync(file(), "utf8")) as Partial<Db>;
  return { guides: db.guides ?? [], requests: db.requests ?? [], shown: db.shown ?? {} };
}

function write(db: Db) {
  fs.mkdirSync(STORE_DIR(), { recursive: true });
  const tmp = `${file()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file());
}

export const newId = () => crypto.randomBytes(4).toString("hex");

export function update<T>(fn: (db: Db) => T): T {
  const db = read();
  const out = fn(db);
  write(db);
  return out;
}

/** Everything: guides, calls and shown briefs. */
export function reset() {
  write({ guides: [], requests: [], shown: {} });
}

/** Rehearsal reset: drop calls and the guides created by paying it forward; keep everyone who signed up. */
export function resetCalls() {
  update((db) => {
    db.requests = [];
    db.shown = {};
    db.guides = db.guides.filter((g) => !g.parentRequestId);
  });
}
