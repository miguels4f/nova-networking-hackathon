import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";

export type Evidence = { url: string; title: string; excerpt: string };

export function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  return ip.range() === "unicast" && (ip.kind() === "ipv4" || ip.match(ipaddr.parseCIDR("2000::/3")));
}

export function evidenceFromHtml(url: string, html: string): Evidence | undefined {
  let ignore = 0, heading = 0;
  let title = "", body = "", description = "";
  const hidden = new Set(["script", "style", "noscript", "svg", "nav", "footer", "template"]);
  new Parser({
    onopentag(name, attrs) {
      if (hidden.has(name)) ignore++;
      if (name === "title" || name === "h1") heading++;
      if (name === "meta" && attrs.name === "description") description = attrs.content || "";
    },
    onclosetag(name) {
      if (hidden.has(name)) ignore--;
      if (name === "title" || name === "h1") heading--;
    },
    ontext(text) {
      if (ignore) return;
      if (heading) title += text + " ";
      else if (body.length < 24000) body += text.trim() + " ";
    },
  }).end(html);
  title = title.replace(/\s+/g, " ").trim().slice(0, 320);
  const excerpt = (description + " " + body).replace(/\s+/g, " ").trim().slice(0, 3200);
  const missing = /\b404\b|page (?:not found|doesn.t exist)|nothing was found at this location|couldn.t find (?:this|that) page|access denied|just a moment|verify you are human|página no encontrada/i;
  if (!title || excerpt.length < 90 || missing.test(title + " " + excerpt.slice(0, 900))) return;
  return { url, title, excerpt };
}

// Resolve and pin a public address for each hop. Never forward cookies or auth headers.
async function inspect(url: URL, signal: AbortSignal, hops = 0): Promise<Evidence | undefined> {
  if (hops > 3 || url.protocol !== "https:" || url.port || url.username || url.password ||
      !url.hostname.includes(".") || url.href.length > 2048) return;
  const { address, family } = await lookup(url.hostname, { family: 4 });
  if (signal.aborted || !publicAddress(address)) return;
  return new Promise((resolve, reject) => {
    get(url, {
      signal, agent: false, family,
      lookup: (_host, _opts, cb) => cb(null, address, family),
      headers: { Accept: "text/html", "Accept-Encoding": "identity", "User-Agent": "Routes/1.0 (resource check)" },
    }, res => {
      const code = res.statusCode ?? 0;
      const location = res.headers.location;
      if (code >= 300 && code < 400 && location) {
        res.destroy();
        try { resolve(inspect(new URL(location, url), signal, hops + 1)); } catch { resolve(undefined); }
        return;
      }
      if (code !== 200 || !res.headers["content-type"]?.includes("text/html")) {
        res.destroy();
        resolve(undefined);
        return;
      }
      let html = "";
      res.setEncoding("utf8");
      res.on("data", chunk => {
        html += chunk;
        if (html.length > 750000) {
          resolve(evidenceFromHtml(url.href, html.slice(0, 750000)));
          res.destroy();
        }
      });
      res.on("end", () => resolve(evidenceFromHtml(url.href, html)));
      res.on("error", reject);
    }).on("error", reject);
  });
}

const cache = new Map<string, { until: number; result: Promise<Evidence | undefined> }>();
export function inspectResource(raw: string): Promise<Evidence | undefined> {
  const prior = cache.get(raw);
  if (prior && prior.until > Date.now()) return prior.result;
  const signal = AbortSignal.timeout(5500);
  const result = Promise.race([
    Promise.resolve().then(() => inspect(new URL(raw), signal)).catch(() => undefined),
    new Promise<undefined>(resolve => signal.addEventListener("abort", () => resolve(undefined), { once: true })),
  ]);
  if (cache.size >= 256) cache.delete(cache.keys().next().value!);
  cache.set(raw, { result, until: Date.now() + 10 * 60000 });
  return result;
}
