import Anthropic from "@anthropic-ai/sdk";
import { anthropic, MODEL } from "@/lib/claude";
import { SAMPLE_PROFILES } from "@/lib/sample-profiles";

// POST /api/match  { "goal": "what I want from my network" }
// Streams back plain text: the best introductions and why.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { goal?: unknown } | null;
  const goal = typeof body?.goal === "string" ? body.goal.trim() : "";
  if (!goal || goal.length > 2000) {
    return Response.json({ error: "Send a 'goal' between 1 and 2000 characters." }, { status: 400 });
  }

  const stream = anthropic.beta.messages.stream({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: "medium" },
    // If a safety classifier declines, the API retries on a recommended model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "You are a networking assistant for a professional community. Given a member's goal and a list of member profiles, " +
      "pick the 3 most valuable introductions. For each: name, why this match matters for the goal, and a one-line opener " +
      "the member could send. Only use facts present in the profiles. Be concise; plain text, no tables.",
    messages: [
      {
        role: "user",
        content: `Profiles (JSON):\n${JSON.stringify(SAMPLE_PROFILES)}\n\nMy goal: ${goal}`,
      },
    ],
  });

  const encoder = new TextEncoder();
  // Set when the browser goes away (reload, closed tab): stop paying for tokens.
  let clientGone = false;
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          clientGone = true;
        }
      };
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            send(event.delta.text);
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          send("\n\n[The model declined this request. Try rephrasing the goal.]");
        } else if (final.stop_reason === "max_tokens") {
          send("\n\n[Answer cut short: output limit reached.]");
        }
      } catch (error) {
        if (clientGone) return; // aborted on purpose in cancel()
        console.error("[/api/match]", error);
        const message =
          error instanceof Anthropic.AuthenticationError
            ? "Claude API key missing or invalid: set ANTHROPIC_API_KEY in .env.local."
            : error instanceof Anthropic.RateLimitError
              ? "Rate limited by the Claude API. Wait a few seconds and retry."
              : error instanceof Anthropic.APIError
                ? `Claude API error ${error.status ?? ""}: ${error.message}`
                : error instanceof Anthropic.AnthropicError
                  ? `Claude client not configured: ${error.message} (set ANTHROPIC_API_KEY in .env.local)`
                  : "Unexpected server error.";
        send(`\n\n[${message}]`);
      } finally {
        if (!clientGone) {
          try {
            controller.close();
          } catch {
            // stream already closed by the client
          }
        }
      }
    },
    cancel() {
      clientGone = true;
      stream.abort();
    },
  });

  return new Response(readable, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
