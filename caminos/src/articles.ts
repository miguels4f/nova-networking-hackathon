import { inspectResource } from "./resourceReview";
import type { SkillRunReply } from "./claude";

export type ArticleHit = { title: string; url: string };
export type ArticleRequest = {
  goal: string; background: string; prompt: string; seen: string[];
};
type Reader = typeof inspectResource;
export type ArticleEditor = (input: unknown) => Promise<{ index: number; why: string }[]>;

// Primary accounts first. These are discovery seeds only: inspect the live page
// and review it against the current request just like any search result.
const fieldReports: ArticleHit[] = [
  { title: "What FDE means at OpenAI", url: "https://openai.com/index/forward-deployed-engineering-means/" },
  { title: "What I learned as a forward-deployed engineer working at an AI startup", url: "https://www.baseten.co/blog/what-i-learned-as-a-forward-deployed-engineer-working-at-an-ai-startup/" },
  { title: "Forward Deployed Engineering: Delivering Business Outcomes with AI", url: "https://www.databricks.com/blog/forward-deployed-engineering-delivering-business-outcomes-ai" },
  { title: "The Pulse: Forward deployed engineering heats up again", url: "https://blog.pragmaticengineer.com/the-pulse-forward-deployed-engineering-heats-up-again/" },
  { title: "Forward-deployed Job Titles", url: "https://a16z.com/forward-deployed-job-titles/" },
  { title: "Forward Deployed Engineer: AI’s Hottest New Career, or Consulting With a Better Title?", url: "https://www.kdnuggets.com/forward-deployed-engineer-ais-hottest-new-career-or-consulting-with-a-better-title" },
];

export function articleKey(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !url.pathname.slice(1)) return "";
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|ref$|trk$|gi$)/i.test(k)) url.searchParams.delete(k);
    return url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/+$/, "") + url.search;
  } catch { return ""; }
}

export function asksForArticle(prompt: string) {
  return /\b(find|suggest|share|recommend|another|send|busca(?:me)?|búscame|recomi[eé]nda(?:me)?|dame|otro|pásame)\b.{0,80}\b(articles?|artículos?|articulos?|blog posts?)\b/i.test(prompt);
}

export function fieldReading(goal: string) {
  return /\bfde\b|forward[ -]+deploy(?:ed|ment|ing)?\b/i.test(goal) ? fieldReports : [];
}

export async function pickArticle(request: ArticleRequest, hits: ArticleHit[], edit: ArticleEditor,
  read: Reader = inspectResource): Promise<SkillRunReply | undefined> {
  const keys = new Set(request.seen.map(articleKey));
  const pending = hits.filter(hit => {
    const key = articleKey(hit.url);
    if (!key || keys.has(key) || !hit.title || /(^jobs?\.|^careers?\.|\/(jobs?|careers?|apply)\/)/i.test(key)) return false;
    keys.add(key);
    return true;
  });
  const visited = new Set(request.seen.map(articleKey));
  // Bound concurrency and page text. Only server-side search hits or editorial
  // seeds reach the reader, never URLs taken from chat or client context.
  for (let offset = 0; offset < Math.min(pending.length, 12); offset += 6) {
    const batch = pending.slice(offset, offset + 6);
    const pages = await Promise.all(batch.map(hit => read(hit.url)));
    const candidates = pages.flatMap((page, index) => {
      if (!page) return [];
      const key = articleKey(page.url);
      if (!key || visited.has(key)) return [];
      visited.add(key);
      return [{ index, title: batch[index].title, page }];
    });
    if (!candidates.length) continue;
    const ranked = await edit({ goal: request.goal, background: request.background, request: request.prompt, candidates });
    for (const choice of ranked) {
      const match = candidates.find(c => c.index === choice.index);
      const why = choice.why?.trim();
      if (!match || !why || why.length > 420 || /https?:|www\./i.test(why)) continue;
      return { skillUsed: "radar", reply: why, resource: {
        kind: "article", title: match.title.slice(0, 155), url: match.page.url,
        source: new URL(match.page.url).hostname.replace(/^www\./, ""), why,
      } };
    }
  }
}

// Short courses the team has opened and checked by hand. Only used when the live check cannot run (the page does not
// answer from this server, or no search result passes the review): the chat then still gives a useful answer, and says so.
const vettedCourses: ArticleHit[] = [
  { title: "Generative AI with Large Language Models (DeepLearning.AI and AWS)", url: "https://www.coursera.org/learn/generative-ai-with-llms" },
  { title: "Short courses on building with LLMs (DeepLearning.AI)", url: "https://www.deeplearning.ai/short-courses/" },
  { title: "Python (Kaggle Learn)", url: "https://www.kaggle.com/learn/python" },
];

/** A curated answer when nothing could be verified live. Never a dead end; the reply says the page was not re-checked just now. */
export function curatedFallback(skill: "radar" | "course", goal: string, seen: string[]): SkillRunReply {
  const kind = skill === "course" ? "course" : "article";
  const pool = skill === "course" ? vettedCourses : fieldReading(goal);
  const keys = new Set(seen.map(articleKey));
  const hit = pool.find(h => !keys.has(articleKey(h.url))) ?? pool[0];
  if (!hit) {
    return { skillUsed: skill, reply: skill === "course"
      ? "I couldn't open a course page to check it just now, so I won't send a link I haven't verified. Tell me the skill you want to learn first and I'll look again, or ask me for a next step on your route instead."
      : "I couldn't open an article page to check it just now, so I won't send a link I haven't verified. Ask me again in a moment, or ask me for a next step on your route instead." } as SkillRunReply;
  }
  const why = kind === "course"
    ? "This is from the short list our team already checked by hand; I couldn't re-open the page just now. It fits where you are going and you can take it at your own pace."
    : "This is from the short list our team already checked by hand; I couldn't re-open the page just now. It is a first-hand account of the role you are aiming for.";
  return { skillUsed: skill, reply: why, resource: { kind, title: hit.title.slice(0, 155), url: hit.url, source: new URL(hit.url).hostname.replace(/^www\./, ""), why } } as SkillRunReply;
}
