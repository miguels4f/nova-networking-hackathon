// Group "interview": «Lo que sé de ti» (docs/REACT_SCREENS.md, "Profile"). Old page: the collapsible
// .profile panel, chips() and showProfile() (web/index.html lines 248-266, 495-497). Now its own screen.
// Data: intake from the session. After a reload on /perfil the intake is empty, so the screen asks the
// interview store to load the seeker (the same POST /api/seeker the interview screen makes, done once).
import { useEffect } from "react";
import { Shell } from "../../components/Shell";
import { DRIVER_LABELS, LABELS } from "../../labels";
import { useNav } from "../../router";
import { useSession } from "../../session";
import type { Intake, Rated } from "../../types";
import { bind, ensureLoaded, useInterview } from "./interviewStore";

function Chips({ items, label }: { items: Rated[]; label: (key: string) => string }) {
  return (
    <>
      {[...items].sort((a, b) => b.score - a.score).map((r) => (
        <span key={r.key} className={`chip ${r.score > 0 ? "pos" : "neg"}`} title={r.evidence}>
          {r.score > 0 ? "+".repeat(r.score) : "−".repeat(-r.score)} {label(r.key)}
        </span>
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
            <b>Personalidad laboral (pasa el ratón para ver sus palabras)</b>
            <Chips items={ws.drivers} label={(k) => DRIVER_LABELS[k] || k} />
            <Chips items={ws.disciplines} label={(k) => k} />
          </div>
        )}
        {list.map(([l, v]) => <div key={l}><b>{l}</b>{v}</div>)}
        {!hasStyle && !list.length && <p className="note">{loading ? "Cargando…" : "Aún nada."}</p>}
      </div>
    </Shell>
  );
}
