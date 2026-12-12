import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./db";
import { assertNoContact } from "./guard";

// The pool's only Claude module. Model ids live here. Same call shape as caminos/src/claude.ts:
// beta messages with the server-side fallback, structured output, results cached as JSON files
// keyed by a sha256 of everything that shaped the request. Nothing here works without a key unless
// the answer is already cached; callers check hasKey() and keep a fallback.

export { assertNoContact, redactContact } from "./guard";

export const MODELS = { bulk: "claude-haiku-5-5", talk: "claude-sonnet-5-5" } as const;
export const EFFORT = { bulk: "low", talk: "medium" } as const;
export type Kind = keyof typeof MODELS;
export type ChatMessage = { role: "user" | "assistant"; content: string };

export const hasKey = (): boolean => !!process.env.ANTHROPIC_API_KEY;

const cacheDir = () => process.env.POOL_CACHE ?? path.join(DATA_DIR, "cache", "pool");
const hash = (x: unknown) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

/** A missing, corrupt or half-written cache file is a miss: the call runs again and rewrites it. */
export function cached<T>(file: string): T | undefined {
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

function store(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function requireKey(): void {
  if (!hasKey()) throw new Error("Claude needs ANTHROPIC_API_KEY (set it in .env.local)");
}

async function complete(kind: Kind, system: string, messages: ChatMessage[], schema?: Record<string, unknown>): Promise<string> {
  requireKey();
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODELS[kind],
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: EFFORT[kind], ...(schema ? { format: { type: "json_schema", schema } } : {}) },
    system,
    messages,
  });
  if (res.stop_reason !== "end_turn") throw new Error(`Claude stopped with ${res.stop_reason}`);
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

/** One structured answer. `payload` must hold no name, email, phone or company name. */
export async function askJson<T>(kind: Kind, system: string, payload: unknown, schema: Record<string, unknown>): Promise<T> {
  assertNoContact({ system, payload });
  const file = path.join(cacheDir(), `${kind}-${hash({ m: MODELS[kind], e: EFFORT[kind], system, payload, schema })}.json`);
  const hit = cached<T>(file);
  if (hit !== undefined) return hit;
  const out = JSON.parse(await complete(kind, system, [{ role: "user", content: JSON.stringify(payload) }], schema)) as T;
  store(file, out);
  return out;
}

/** The next line of a conversation, on the talk model. Plain text, cached per exact history. */
export async function chatTurn(system: string, messages: ChatMessage[]): Promise<string> {
  assertNoContact({ system, messages });
  const file = path.join(cacheDir(), `chat-${hash({ m: MODELS.talk, e: EFFORT.talk, system, messages })}.json`);
  const hit = cached<{ text: string }>(file);
  if (hit) return hit.text;
  const text = (await complete("talk", system, messages)).trim();
  store(file, { text });
  return text;
}
