// One route card on the routes screen (old: the .card template in showCaminos; web/index.html lines 320-340).
// Tap the card: mentors for this destination. Tap a job node or step: ask the guide what that job is.
import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Route, RoutePath } from "../../types";

/** The question the old page asked when a job node was tapped (data-ask). */
export const askAbout = (job: string) => `¿Qué es «${job}»? ¿Cómo se llega ahí desde donde estoy?`;

type AskFn = (job: string) => void;

/** A job node or step that asks the guide when tapped; the tap does not open the card. */
function AskSpan({ job, className, onAsk, children }: { job: string; className: string; onAsk: AskFn; children: ReactNode }) {
  const ask = (e: MouseEvent | KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); onAsk(job); };
  return (
    <span className={className} role="button" tabIndex={0} title={`¿Qué es «${job}»?`} onClick={ask}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") ask(e); }}>
      {children}
    </span>
  );
}

function PathRow({ p, onAsk }: { p: RoutePath; onAsk: AskFn }) {
  const first = p.steps[0];
  const last = p.steps[p.steps.length - 1];
  return (
    <li>
      <b>{p.firstName}</b>{" "}
      <span className="k">
        {p.yearsToMove < 1 ? "llegó en menos de un año" : `tardó ${p.yearsToMove} años en llegar`}
        {" · lleva "}{p.yearsSinceArrival < 1 ? "menos de un año" : `${p.yearsSinceArrival} años`} allí
        {p.companyKind ? ` · hoy en ${p.companyKind}` : ""}
      </span>
      {p.fit > 0 && <span className="fits">encaja contigo</span>}
      <div className="route">
        {first !== undefined && (
          <AskSpan job={first} className={`node ${p.start.startsWith("mismo sector") ? "far" : "from"}`} onAsk={onAsk}>
            <small>{p.start}</small>{first}
          </AskSpan>
        )}
        {p.steps.slice(1, -1).map((t, i) => (
          <Fragment key={i}>
            <span className="arrow">→</span>
            <AskSpan job={t} className="mid" onAsk={onAsk}>{t}</AskSpan>
          </Fragment>
        ))}
        {p.steps.length > 1 && (
          <>
            <span className="arrow">➜</span>
            <AskSpan job={last} className="node to" onAsk={onAsk}><small>Hoy</small>{last}</AskSpan>
          </>
        )}
      </div>
    </li>
  );
}

export function RouteCard({ route: it, fromRole, onOpen, onAsk }: {
  route: Route;
  /** intake.currentRole */
  fromRole?: string;
  onOpen: () => void;
  onAsk: AskFn;
}) {
  const paths = (it.paths || []).slice(0, 6); // the server sends at most 6
  return (
    <div className="card" role="button" tabIndex={0} onClick={onOpen}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(); } }}>
      <div className="route-head">
        <span className="node from"><small>Desde, como tú</small>{fromRole || "tu puesto"}</span>
        <span className="arrow">➜</span>
        <AskSpan job={it.destination} className="node to" onAsk={onAsk}><small>Destino sugerido</small>{it.destination}</AskSpan>
      </div>
      <div><b>{it.count} de {it.base}</b> <span className="k">personas que empezaron donde estás tú acabaron aquí, cada una por su camino</span></div>
      {it.fit && it.fit.why.length > 0 && <div className="fit">Encaja contigo: {it.fit.why.join(" · ")}</div>}
      <ul className="paths">
        {paths.map((p, i) => <PathRow key={i} p={p} onAsk={onAsk} />)}
      </ul>
      {it.count > paths.length && <div className="k">y {it.count - paths.length} más</div>}
      <div className="k" style={{ marginTop: 6 }}>
        Mediana: {it.medianYearsToMove} años de transición · {it.directJumps} de {it.count} sin pasos intermedios · {it.recentCount} en los últimos 3 años. Pulsa para ver con quién hablar.
      </div>
    </div>
  );
}
