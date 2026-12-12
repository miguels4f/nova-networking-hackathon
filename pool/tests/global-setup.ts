import { mysqlAnswers, serverLabel } from "./mysql";

// Runs once, before the test files: say it loudly when the DB suites will be skipped.
export default async function setup(): Promise<void> {
  if (await mysqlAnswers()) console.log(`[pool tests] MySQL answers at ${serverLabel}: the DB suites run.`);
  else console.warn(`\n[pool tests] No MySQL answers at ${serverLabel}: the DB suites are SKIPPED. Start one with "npm run db:local" (needs Docker).\n`);
}
