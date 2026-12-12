import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import { get, now, run, type Db } from "./db";
import { assertNoContact } from "./guard";

// The pool's only Claude module. Model ids live here. Same call shape as caminos/src/claude.ts:
// beta messages with the server-side fallback, structured output, results cached as JSON files
// keyed by a sha256 of everything that shaped the request, kept in the pool_cache table (the container
// loses its files on every deploy). Without a `db` argument nothing is cached. Nothing here works
// without a key unless the answer is already cached; callers check hasKey() and keep a fallback.

export { assertNoContact, redactContact } from "./guard";

export const MODELS = { bulk: "claude-haiku-5-5", talk: "claude-sonnet-5-5" } as const;
export const EFFORT = { bulk: "low", talk: "medium" } as const;
export type Kind = keyof typeof MODELS;
export type ChatMessage = { role: "user" | "assistant"; content: string };

export const hasKey = (): boolean => !!process.env.ANTHROPIC_API_KEY;

const hash = (x: unknown) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

/** A missing or corrupt cache row is a miss: the call runs again and rewrites it. */
export async function cached<T>(db: Db, key: string): Promise<T | undefined> {
  const row = await get<{ value: string }>(db, "SELECT value FROM pool_cache WHERE cache_key = ?", key);
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return undefined;
  }
}

async function store(db: Db, key: string, kind: string, value: unknown): Promise<void> {
  await run(
    db,
    `INSERT INTO pool_cache (cache_key, kind, value, created_at) VALUES (?, ?, ?, ?) AS incoming
     ON DUPLICATE KEY UPDATE kind = incoming.kind, value = incoming.value, created_at = incoming.created_at`,
    key,
    kind,
    JSON.stringify(value),
    now(),
  );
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

/** One structured answer. `payload` must hold no name, email, phone or company name. Pass `db` to cache the answer. */
export async function askJson<T>(kind: Kind, system: string, payload: unknown, schema: Record<string, unknown>, db?: Db): Promise<T> {
  assertNoContact({ system, payload });
  const key = `${kind}-${hash({ m: MODELS[kind], e: EFFORT[kind], system, payload, schema })}`;
  const hit = db ? await cached<T>(db, key) : undefined;
  if (hit !== undefined) return hit;
  const out = JSON.parse(await complete(kind, system, [{ role: "user", content: JSON.stringify(payload) }], schema)) as T;
  if (db) await store(db, key, kind, out);
  return out;
}

/** The next line of a conversation, on the talk model. Plain text, cached per exact history. */
export async function chatTurn(system: string, messages: ChatMessage[], db?: Db): Promise<string> {
  assertNoContact({ system, messages });
  const key = `chat-${hash({ m: MODELS.talk, e: EFFORT.talk, system, messages })}`;
  const hit = db ? await cached<{ text: string }>(db, key) : undefined;
  if (hit) return hit.text;
  const text = (await complete("talk", system, messages)).trim();
  if (db) await store(db, key, "chat", { text });
  return text;
}
