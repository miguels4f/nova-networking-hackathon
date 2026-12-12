// Group "routes": side guide /api/ask (old: ask and the data-ask click handler; web/index.html lines 474-494).
// Questions about jobs and routes, one request at a time. A tapped job node arrives as `question`.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { Composer } from "../../components/Composer";
import { Msg } from "../../components/Msg";
import { Shell } from "../../components/Shell";
import { useNav } from "../../router";
import { useSession } from "../../session";

type Line = { role: "agent" | "seeker"; text: string; typing?: boolean };

export function AskScreen({ question }: { question?: string }) {
  const { back, replace } = useNav();
  const { intake, routes, sessionId, guide, setGuide } = useSession();
  // What this screen shows: the guide so far, plus failed questions with their error line.
  const [lines, setLines] = useState<Line[]>(() => guide.map((g) => ({ role: g.role === "user" ? "seeker" : "agent", text: g.text })));
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const guideRef = useRef(guide);
  guideRef.current = guide;

  const ask = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (!q || pending.current) return;
    pending.current = true;
    setBusy(true);
    setLines((l) => [...l, { role: "seeker", text: q }, { role: "agent", text: "…", typing: true }]);
    let reply: string;
    try {
      const r = await api.ask(q, guideRef.current, intake, routes ?? [], sessionId);
      reply = r.answer;
      const next = [...guideRef.current, { role: "user" as const, text: q }, { role: "guide" as const, text: r.answer }];
      guideRef.current = next;
      setGuide(next);
    } catch (e) {
      reply = "No he podido responder: " + (e as Error).message;
    }
    setLines((l) => [...l.slice(0, -1), { role: "agent", text: reply }]);
    pending.current = false;
    setBusy(false);
  }, [intake, routes, sessionId, setGuide]);

  // A question from a tapped job node is asked once. The screen then drops it from the history entry,
  // so a reload or a back/forward does not ask it again.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!question || asked.current === question) return;
    asked.current = question;
    replace({ name: "ask" });
    void ask(question);
  }, [question, ask, replace]);

  return (
    <Shell back={() => back({ name: "routes" })}>
      <div className="chat">
        {lines.map((l, k) => <Msg key={k} role={l.role} typing={l.typing}>{l.text}</Msg>)}
      </div>
      <Composer
        placeholder="Pregúntame lo que quieras: qué es un puesto, cómo se llega…"
        disabled={busy}
        onSend={(q) => void ask(q)}
      />
    </Shell>
  );
}
