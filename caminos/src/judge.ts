import type { SkillRunReply, SkillRunKind, GeneratedResource } from "./claude";
import { inspectResource } from "./resourceReview";

export type Review = (input: unknown) => Promise<number[]>;
type Candidate = { resource?: GeneratedResource; reply?: string };
type Turn = { skill: SkillRunKind; prompt: string; history: {role:"user"|"guide";text:string}[]; context:string };

export async function reviewCandidates(items: Candidate[], context: unknown, review: Review) {
  const candidates = await Promise.all(items.map(async (item, index) => {
    const evidence = item.resource ? await inspectResource(item.resource.url) : undefined;
    if (item.resource && !evidence) return;
    if (/https?:\/\/|www\./i.test([item.reply, item.resource?.why, item.resource?.title].join(" "))) return;
    return { index, item, evidence };
  }));
  const valid = candidates.filter(c => c !== undefined);
  if (!valid.length) return new Set<number>();
  const accepted = await review({ context, candidates: valid });
  const result = new Set<number>();
  for (const { index, item, evidence } of valid) {
    if (!accepted.includes(index)) continue;
    if (item.resource && evidence) {
      item.resource = { ...item.resource, url: evidence.url, source: new URL(evidence.url).hostname.replace(/^www\./, "") };
    }
    result.add(index);
  }
  return result;
}

export async function reviewedTurn(turn: Turn, generate: (turn: Turn) => Promise<SkillRunReply>, review: Review) {
  let avoid = "";
  const previous = turn.history.filter(m => m.role === "guide").reverse().find(m => m.text.includes("https://"))?.text ?? "";
  const broken = /404|broken link|enlace roto|(?:link|url|enlace).{0,35}(?:broken|not open|n.t open|not work|n.t work|no abre|no funciona|roto)/i.test(turn.prompt)
    || (!!previous && /no (?:me )?(?:abre|funciona)|doesn.t (?:work|open)/i.test(turn.prompt));
  const deadline = Date.now() + 39000;
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await generate(attempt ? { ...turn, prompt: turn.prompt +
      "\nTry a different, directly accessible source. The previous answer failed review. Avoid " + avoid +
      ". Use web search for resources. Give one specific next step without unsupported claims." } : turn);
    const resource = answer.resource;
    const needsLink = broken || [turn.skill, answer.skillUsed].some(k => k === "course" || k === "radar");
    const wrongKind = (turn.skill === "course" && resource?.kind !== "course") ||
      (turn.skill === "radar" && resource?.kind !== "article");
    if ((!needsLink || resource) && !wrongKind && !(broken && resource && previous.includes(resource.url))) {
      const accepted = await reviewCandidates([answer], turn, review);
      if (accepted.has(0) && !(broken && answer.resource && previous.includes(answer.resource.url))) {
        // A report tells us the link failed for this person, not why it failed.
        if (broken && answer.resource) {
          answer.reply = /\b(enlace|abre|funciona|roto)\b/i.test(turn.prompt)
            ? "Prueba esta alternativa." : "Try this alternative instead.";
        }
        return answer;
      }
    }
    if (Date.now() > deadline) break;
    avoid = resource?.url ?? "unverified recommendations";
  }
  return undefined;
}
