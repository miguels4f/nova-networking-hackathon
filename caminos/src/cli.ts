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
console.log(`\n${me.firstName} (${id}, kit sintético): ${me.role}`);
console.log(`Origen: ${seeker.origin.title} · ${seeker.origin.area} · ${seeker.origin.education}\n`);

const its = discover(seeker, pool);
if (its.length === 0) {
  console.log("Nadie del pool salió de este origen.");
  process.exit(0);
}
console.log(`CAMINOS (${its[0].base} personas del pool empezaron donde estás tú)`);
for (const [n, it] of its.entries()) {
  const bridge = it.bridge ? `puesto puente: ${it.bridge.title} (${it.bridge.count} de ${it.count})` : `${it.directJumps} de ${it.count} saltaron directamente`;
  console.log(`${n + 1}. ${it.destination}: ${it.count} de ${it.base} · ${bridge} · de dejar tu puesto a llegar: ${it.medianYearsToMove} años (mediana) · ${it.recentCount} llegaron en los últimos 3 años`);
  console.log(`   Hoy: ${it.currentTitles.slice(0, 3).join(" | ")}`);
}

const chosen = its[0].destination;
const bridge = flag("puente");
const matches = await matchMentors(seeker, pool, { destination: chosen, bridge, useClaude: args.includes("--claude"), limit: 5 });
console.log(`\nMENTORES para «${chosen}»${bridge ? ` pasando por «${bridge}»` : ""} (${matches[0]?.rankedBy ?? "-"})`);
for (const [n, mt] of matches.entries()) {
  const p = kitProfile(mt.mentorId);
  const path = [mt.story.origin, ...mt.story.bridges, mt.story.current].map((s) => s.title).join(" → ");
  console.log(`${n + 1}. ${p.firstName} (${mt.mentorId}) · puntos ${mt.score} · hace ${years(mt.story.monthsSinceArrival)} años`);
  console.log(`   ${path}`);
  for (const r of mt.reasons) console.log(`   - ${r.text}  [${r.field}]`);
}
