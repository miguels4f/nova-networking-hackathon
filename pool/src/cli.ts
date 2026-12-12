import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, openDb, type Db } from "./db";
import { hasKey } from "./claude";
import { importRows } from "./import";
import { generateMock } from "./mock";
import { normalizeStore } from "./normalize";
import { callCounts, dueCalls } from "./booking";
import { poolMentors } from "./mentors";
import { mentorLink, requestLink } from "./links";
import { recordRequest } from "./requests";
import { poolStatus } from "./report";
import { kitExists, kitRows } from "./sources/kit";
import { NOVA_COMMUNITY, NOVA_DIR, novaRows } from "./sources/nova";
import { novaCsvExists, novaCsvRows } from "./sources/novaCsv";
import { availableMappings, readMapping } from "./sources/table";
import { optOut } from "./suppression";
import type { CommunityDef } from "./types";

// pool CLI: mock | ingest | status | calls | mentors [n] | link <personId> | request <seekerId> <mentorId> | optout <email>. It prints counts and ids only:
// never a name, an email or a phone number.

/** .env.local at the repo root or in pool/ (git-ignored); variables already set win. */
function loadEnv(): void {
  for (const file of [path.join(REPO_ROOT, ".env.local"), path.join(REPO_ROOT, "pool", ".env.local")]) {
    if (fs.existsSync(file)) process.loadEnvFile(file);
  }
}

async function printStatus(db: Db): Promise<void> {
  const s = await poolStatus(db);
  const line = (label: string, obj: object) => `${label}: ${Object.entries(obj).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`;
  console.log(`people: ${s.people} (mentors: ${s.mentors})`);
  console.log(line("by source", s.bySource));
  console.log(line("by level", s.byLevel));
  console.log(line("missing", s.missing));
  console.log(`matchable: ${s.matchable}, contactable: ${s.contactable}, opted out: ${s.optedOut}`);
  const calls = await callCounts(db);
  console.log(`calls booked: ${calls.booked}, due now: ${calls.due}`);
  console.log(line("communities (members)", Object.fromEntries(s.communities.map((c) => [c.id, `${c.members} (matchable ${c.matchable})`]))));
}

async function ingest(db: Db): Promise<void> {
  const communities: CommunityDef[] = [];
  const report = (label: string, c: Awaited<ReturnType<typeof importRows>>, extra = "") =>
    console.log(`${label}: ${c.imported} new, ${c.merged} merged, ${c.skippedOptedOut} opted out, ${c.conflicts} conflicts${c.pendingLink ? `, ${c.pendingLink} link pending` : ""}${extra}`);

  if (kitExists()) report("kit", await importRows(db, kitRows()));
  else console.log("kit: not found, skipped");

  const { available, missing } = availableMappings(REPO_ROOT);
  for (const m of available) {
    const { rows, skipped } = readMapping(m, REPO_ROOT);
    communities.push(m.community);
    report(`community:${m.community.id}`, await importRows(db, rows, [m.community]), skipped ? `, ${skipped} without key` : "");
  }
  for (const m of missing) console.log(`community:${m.community.id}: file ${m.file} not found, skipped`);

  // A profile in both the saved JSON and the CSV (same profile_id) is imported once, from the CSV: importing both would
  // rewrite the person's education with each reader's wording on every ingest and undo its normalisation.
  const csv = novaCsvExists() ? novaCsvRows() : null;
  const inCsv = new Set((csv?.rows ?? []).map((r) => r.sourceKey));
  if (fs.existsSync(NOVA_DIR)) {
    const json = novaRows();
    const onlyJson = json.filter((r) => !inCsv.has(r.sourceKey));
    report("nova", await importRows(db, onlyJson, [NOVA_COMMUNITY]), json.length > onlyJson.length ? `, ${json.length - onlyJson.length} left to the CSV` : "");
  }
  if (csv) {
    // The CSV goes after the saved JSON; a profile in both (same profile_id) merges into one person.
    const { noId, duplicateId } = csv.skipped;
    const skips = [noId && `${noId} without profile_id`, duplicateId && `${duplicateId} duplicate profile_id`].filter(Boolean).join(", ");
    report("nova csv", await importRows(db, csv.rows, [NOVA_COMMUNITY]), `, ${csv.read} read, ${skips ? `skipped ${skips}` : "none skipped"}, ${csv.noStages} without stages, ${csv.noEducation} without education`);
  }

  const useClaude = hasKey();
  const n = await normalizeStore(db, { useClaude });
  console.log(useClaude ? `normalised: ${n.stages} stages, ${n.degrees} degrees, ${n.failed} failed, ${n.skipped} skipped` : "normalise: skipped (no ANTHROPIC_API_KEY)");
  await printStatus(db);
}

async function printMentors(db: Db, n: number): Promise<void> {
  for (const m of (await poolMentors(db)).slice(0, n)) {
    const current = m.stages.find((s) => s.to === null) ?? m.stages[m.stages.length - 1];
    const tag = [current?.area, current?.sector].filter(Boolean).join(" / ");
    console.log(`${m.id} ${m.source} ${m.city} | ${m.stages.length} stages | now: ${current?.title} (${tag}) | cap ${m.requestsThisMonth}/${m.capPerMonth}${m.optedOut ? " | opted out" : ""}`);
  }
}

/** Booked completion calls the dialer should start now: counts and ids only, never a phone. */
async function printCalls(db: Db): Promise<void> {
  const due = await dueCalls(db);
  console.log(`calls due now: ${due.length}`);
  for (const c of due) console.log(`enrichment ${c.enrichmentId} person ${c.personId} ${c.channel} booked for ${c.scheduledFor}`);
}

async function main(): Promise<void> {
  loadEnv();
  const [cmd, arg, arg2] = process.argv.slice(2);
  if (cmd === "mock") {
    const r = generateMock(REPO_ROOT);
    console.log(`mock: wrote ${r.written.join(", ") || "nothing"}; kept ${r.kept.join(", ") || "nothing"}; rows ${Object.entries(r.rows).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    return;
  }
  if (!["ingest", "status", "calls", "mentors", "link", "request", "optout"].includes(cmd ?? "") || (["optout", "link", "request"].includes(cmd ?? "") && !arg) || (cmd === "request" && !arg2)) {
    console.log("usage: cli.ts mock | ingest | status | calls | mentors [n] | link <personId> | request <seekerId> <mentorId> | optout <email>");
    process.exitCode = 1;
    return;
  }
  const db = await openDb();
  try {
    if (cmd === "ingest") await ingest(db);
    else if (cmd === "status") await printStatus(db);
    else if (cmd === "calls") await printCalls(db);
    else if (cmd === "mentors") await printMentors(db, Number(arg) || 10);
    else if (cmd === "link") console.log(await mentorLink(db, arg!)); // the mentor's own page: a secret link, do not paste it anywhere public
    // A request without email (the demo): prints the accept link a mentor email would carry. A secret link, do not paste it anywhere public.
    else if (cmd === "request") console.log(await requestLink(db, await recordRequest(db, { seekerId: arg!, mentorId: arg2! }), "accept"));
    else console.log(`opted out: ${await optOut(db, { email: arg }, "manual")} hash(es) added`);
  } finally {
    await db.close();
  }
}

main().catch((err: Error) => {
  console.error(`pool: ${err.message}`);
  process.exitCode = 1;
});
