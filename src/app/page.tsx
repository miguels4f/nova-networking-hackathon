"use client";

import { useState } from "react";

export default function Home() {
  const [goal, setGoal] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  async function findMatches(event: React.FormEvent) {
    event.preventDefault();
    setAnswer("");
    setLoading(true);
    try {
      const res = await fetch("/api/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        setAnswer(err.error ?? "Request failed.");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        setAnswer((prev) => prev + decoder.decode(value, { stream: true }));
      }
    } catch {
      setAnswer("Network error. Is the dev server running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-8">
      <header>
        <h1 className="text-3xl font-semibold">Reinventing Networking</h1>
        <p className="text-sm text-zinc-500">Starter app · Claude picks your best introductions (sample data)</p>
      </header>
      <form onSubmit={findMatches} className="flex flex-col gap-3">
        <label htmlFor="goal" className="text-sm font-medium">
          What do you want from your network right now?
        </label>
        <textarea
          id="goal"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={3}
          className="rounded-md border border-zinc-300 p-3 dark:border-zinc-700 dark:bg-zinc-900"
          placeholder="e.g. I need a technical co-founder for a climate startup"
        />
        <button
          type="submit"
          disabled={loading || !goal.trim()}
          className="self-start rounded-md bg-black px-4 py-2 text-white disabled:opacity-40 dark:bg-white dark:text-black"
        >
          {loading ? "Thinking…" : "Find introductions"}
        </button>
      </form>
      {answer && (
        <section aria-live="polite" className="whitespace-pre-wrap rounded-md bg-zinc-100 p-4 text-sm dark:bg-zinc-900">
          {answer}
        </section>
      )}
    </main>
  );
}
