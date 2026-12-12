// One route row on the routes screen (old: the .card template in showCaminos; web/index.html lines 320-340).
// Tap the row: mentors for this destination. Tap a job: ask the guide what that job is.
// Style A (decision 670): plain text rows; no «Desde, como tú» / «Destino sugerido» / «Hoy» labels, no start
// chip, no per-person «encaja contigo» tag, no median line.
import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Route, RoutePath } from "../../types";

/** The question the old page asked when a job node was tapped (data-ask). */
export const askAbout = (job: string) => `¿Qué es «${job}»? ¿Cómo se llega ahí desde donde estoy?`;

type AskFn = (job: string) => void;

/** A job name that asks the guide when tapped; the tap does not open the row. */
function Job({ job, onAsk, children }: { job: string; onAsk: AskFn; children?: ReactNode }) {
  const ask = (e: MouseEvent | KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); onAsk(job); };
  return (
    <span className="job" role="button" tabIndex={0} title={`¿Qué es «${job}»?`} onClick={ask}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") ask(e); }}>
      {children ?? job}
    </span>
  );
}

function PathRow({ p, onAsk }: { p: RoutePath; onAsk: AskFn }) {
  return (
    <li>
      <b>{p.firstName}</b>{" "}
      <span className="k">
        · {p.yearsToMove < 1 ? "llegó en menos de un año" : `tardó ${p.yearsToMove} años`}
        {" · lleva "}{p.yearsSinceArrival < 1 ? "menos de un año" : `${p.yearsSinceArrival} años`} allí
        {p.companyKind ? ` · hoy en ${p.companyKind}` : ""}
      </span>
      <div className="steps">
        {p.steps.map((t, i) => (
          <Fragment key={i}>{i > 0 && " → "}<Job job={t} onAsk={onAsk} /></Fragment>
        ))}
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
      <h3><span className="from">{fromRole || "Tu puesto"} → </span><Job job={it.destination} onAsk={onAsk} /></h3>
      <div className="count"><b>{it.count} de {it.base}</b> personas que empezaron donde estás tú acabaron aquí</div>
      {it.fit && it.fit.why.length > 0 && <div className="fit">Encaja contigo: {it.fit.why.join(" · ")}</div>}
      <ul className="paths">
        {paths.map((p, i) => <PathRow key={i} p={p} onAsk={onAsk} />)}
      </ul>
      {it.count > paths.length && <div className="k">y {it.count - paths.length} más</div>}
      <div className="open">Ver con quién hablar ›</div>
    </div>
  );
}
