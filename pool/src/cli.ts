import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, openDb, type Db } from "./db";
import { hasKey } from "./claude";
import { importRows } from "./import";
import { generateMock } from "./mock";
import { normalizeStore } from "./normalize";
import { callCounts, dueCalls } from "./booking";
import { poolMentors } from "./mentors";
import { poolStatus } from "./report";
import { kitExists, kitRows } from "./sources/kit";
import { NOVA_COMMUNITY, NOVA_DIR, novaRows } from "./sources/nova";
import { availableMappings, readMapping } from "./sources/table";
import { optOut } from "./suppression";
import type { CommunityDef } from "./types";

// pool CLI: mock | ingest | status | calls | mentors [n] | optout <email>. It prints counts and ids only:
// never a name, an email or a phone number.

/** .env.local at the repo root or in pool/ (git-ignored); variables already set win. */
function loadEnv(): void {
  for (const file of [path.join(REPO_ROOT, ".env.local"), path.join(REPO_ROOT, "pool", ".env.local")]) {
    if (fs.existsSync(file)) process.loadEnvFile(file);
  }
}

function printStatus(db: Db): void {
  const s = poolStatus(db);
  const line = (label: string, obj: object) => `${label}: ${Object.entries(obj).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`;
  console.log(`people: ${s.people} (mentors: ${s.mentors})`);
  console.log(line("by source", s.bySource));
  console.log(line("by level", s.byLevel));
  console.log(line("missing", s.missing));
  console.log(`matchable: ${s.matchable}, contactable: ${s.contactable}, opted out: ${s.optedOut}`);
  const calls = callCounts(db);
  console.log(`calls booked: ${calls.booked}, due now: ${calls.due}`);
  console.log(line("communities (members)", Object.fromEntries(s.communities.map((c) => [c.id, `${c.members} (matchable ${c.matchable})`]))));
}

async function ingest(db: Db): Promise<void> {
  const communities: CommunityDef[] = [];
  const report = (label: string, c: ReturnType<typeof importRows>, extra = "") =>
    console.log(`${label}: ${c.imported} new, ${c.merged} merged, ${c.skippedOptedOut} opted out, ${c.conflicts} conflicts${c.pendingLink ? `, ${c.pendingLink} link pending` : ""}${extra}`);

  if (kitExists()) report("kit", importRows(db, kitRows()));
  else console.log("kit: not found, skipped");

  const { available, missing } = availableMappings(REPO_ROOT);
  for (const m of available) {
    const { rows, skipped } = readMapping(m, REPO_ROOT);
    communities.push(m.community);
    report(`community:${m.community.id}`, importRows(db, rows, [m.community]), skipped ? `, ${skipped} without key` : "");
  }
  for (const m of missing) console.log(`community:${m.community.id}: file ${m.file} not found, skipped`);

  if (fs.existsSync(NOVA_DIR)) report("nova", importRows(db, novaRows(), [NOVA_COMMUNITY]));

  const useClaude = hasKey();
  const n = await normalizeStore(db, { useClaude });
  console.log(useClaude ? `normalised: ${n.stages} stages, ${n.degrees} degrees, ${n.failed} failed, ${n.skipped} skipped` : "normalise: skipped (no ANTHROPIC_API_KEY)");
  printStatus(db);
}

function printMentors(db: Db, n: number): void {
  for (const m of poolMentors(db).slice(0, n)) {
    const current = m.stages.find((s) => s.to === null) ?? m.stages[m.stages.length - 1];
    const tag = [current?.area, current?.sector].filter(Boolean).join(" / ");
    console.log(`${m.id} ${m.source} ${m.city} | ${m.stages.length} stages | now: ${current?.title} (${tag}) | cap ${m.requestsThisMonth}/${m.capPerMonth}${m.optedOut ? " | opted out" : ""}`);
  }
}

/** Booked completion calls the dialer should start now: counts and ids only, never a phone. */
function printCalls(db: Db): void {
  const due = dueCalls(db);
  console.log(`calls due now: ${due.length}`);
  for (const c of due) console.log(`enrichment ${c.enrichmentId} person ${c.personId} ${c.channel} booked for ${c.scheduledFor}`);
}

async function main(): Promise<void> {
  loadEnv();
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "mock") {
    const r = generateMock(REPO_ROOT);
    console.log(`mock: wrote ${r.written.join(", ") || "nothing"}; kept ${r.kept.join(", ") || "nothing"}; rows ${Object.entries(r.rows).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    return;
  }
  const db = openDb();
  if (cmd === "ingest") await ingest(db);
  else if (cmd === "status") printStatus(db);
  else if (cmd === "calls") printCalls(db);
  else if (cmd === "mentors") printMentors(db, Number(arg) || 10);
  else if (cmd === "optout" && arg) console.log(`opted out: ${optOut(db, { email: arg }, "manual")} hash(es) added`);
  else {
    console.log("usage: cli.ts mock | ingest | status | calls | mentors [n] | optout <email>");
    process.exitCode = 1;
  }
}

main().catch((err: Error) => {
  console.error(`pool: ${err.message}`);
  process.exitCode = 1;
});
