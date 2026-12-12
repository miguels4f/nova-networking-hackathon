// Group "interview": «Lo que sé de ti» (docs/REACT_SCREENS.md, "Profile"). Old page: the collapsible
// .profile panel, chips() and showProfile() (web/index.html lines 248-266, 495-497). Now its own screen.
// Data: intake from the session. After a reload on /perfil the intake is empty, so the screen asks the
// interview store to load the seeker (the same POST /api/seeker the interview screen makes, done once).
import { useEffect, useState } from "react";
import { Shell } from "../../components/Shell";
import { DRIVER_LABELS, LABELS } from "../../labels";
import { useNav } from "../../router";
import { useSession } from "../../session";
import type { Intake, Rated } from "../../types";
import { bind, ensureLoaded, useInterview } from "./interviewStore";

/** Work-style chips. A tap shows the seeker's own words under the chips (a hover title does not work on a phone). */
function Chips({ items, label, onPick }: { items: Rated[]; label: (key: string) => string; onPick: (evidence: string) => void }) {
  return (
    <>
      {[...items].sort((a, b) => b.score - a.score).map((r) => (
        <button type="button" key={r.key} className={`chip ${r.score > 0 ? "pos" : "neg"}`} title={r.evidence} onClick={() => onPick(r.evidence)}>
          {r.score > 0 ? "+".repeat(r.score) : "−".repeat(-r.score)} {label(r.key)}
        </button>
      ))}
    </>
  );
}

function rows(p: Intake): [string, string][] {
  return Object.entries(LABELS)
    .map(([k, label]): [string, string] => {
      const v = (p as Record<string, unknown>)[k];
      return [label, Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : ""];
    })
    .filter(([, v]) => v);
}

export function ProfileScreen() {
  const session = useSession();
  const { back } = useNav();
  const st = useInterview();
  const [quote, setQuote] = useState("");
  bind(session);
  useEffect(() => { if (!session.intake) ensureLoaded(session.sessionId); }, [session.intake, session.sessionId]);

  const p = session.intake;
  const ws = p?.workStyle ?? { drivers: [], disciplines: [] };
  const list = p ? rows(p) : [];
  const hasStyle = ws.drivers.length + ws.disciplines.length > 0;
  const loading = !p && st.sessionId === session.sessionId && st.loading;

  return (
    <Shell back={() => back()}>
      <div className="profile" style={{ flex: 1, maxHeight: "none", borderBottom: 0 }}>
        {hasStyle && (
          <div>
            <b>Personalidad laboral</b>
            <Chips items={ws.drivers} label={(k) => DRIVER_LABELS[k] || k} onPick={setQuote} />
            <Chips items={ws.disciplines} label={(k) => k} onPick={setQuote} />
            {quote && <p className="chip-quote">«{quote}»</p>}
          </div>
        )}
        {list.map(([l, v]) => <div key={l}><b>{l}</b>{v}</div>)}
        {!hasStyle && !list.length && <p className="note">{loading ? "Cargando…" : "Aún nada."}</p>}
      </div>
    </Shell>
  );
}
