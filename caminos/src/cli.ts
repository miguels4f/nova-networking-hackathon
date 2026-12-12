// Demo: npm run demo -- R034 [--destino "Tecnología"] [--puente "Account executive"]
//                            [--pregunta "¿Cómo...?"] [--claude]
// Prints the destinations reached by people who started where the kit respondent is,
// then the mentors for the chosen (or first) destination.
import { discover, kitMentors, kitProfile, kitSeeker, matchMentors } from "./index";
import { years } from "./text";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const id = args.find((a) => /^R\d{3}$/.test(a)) ?? "R034";

const pool = kitMentors();
const seeker = kitSeeker(id, { question: flag("pregunta"), destinationHint: flag("destino") });
const me = kitProfile(id);
console.log(`\n${me.firstName} (${id}, synthetic kit): ${me.role}`);
console.log(`Origin: ${seeker.origin.title} · ${seeker.origin.area} · ${seeker.origin.education}\n`);

const its = discover(seeker, pool);
if (its.length === 0) {
  console.log("Nobody in the pool left this origin.");
  process.exit(0);
}
console.log(`ROUTES (${its[0].base} people in the pool started where you are)`);
for (const [n, it] of its.entries()) {
  const bridge = it.bridge ? `bridge role: ${it.bridge.title} (${it.bridge.count} of ${it.count})` : `${it.directJumps} of ${it.count} jumped directly`;
  console.log(`${n + 1}. ${it.destination}: ${it.count} of ${it.base} · ${bridge} · from leaving your job to arriving: ${it.medianYearsToMove} years (median) · ${it.recentCount} arrived in the last 3 years`);
  console.log(`   Today: ${it.currentTitles.slice(0, 3).join(" | ")}`);
}

const chosen = its[0].destination;
const bridge = flag("puente");
const matches = await matchMentors(seeker, pool, { destination: chosen, bridge, useClaude: args.includes("--claude"), limit: 5 });
console.log(`\nMENTORS for «${chosen}»${bridge ? ` via «${bridge}»` : ""} (${matches[0]?.rankedBy ?? "-"})`);
for (const [n, mt] of matches.entries()) {
  const p = kitProfile(mt.mentorId);
  const path = [mt.story.origin, ...mt.story.bridges, mt.story.current].map((s) => s.title).join(" → ");
  console.log(`${n + 1}. ${p.firstName} (${mt.mentorId}) · score ${mt.score} · ${years(mt.story.monthsSinceArrival)} years ago`);
  console.log(`   ${path}`);
  for (const r of mt.reasons) console.log(`   - ${r.text}  [${r.field}]`);
}
