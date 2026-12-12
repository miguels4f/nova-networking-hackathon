import Link from "next/link";
import { GuideChip } from "@/components/Chip";
import { chainGuides, chainStats } from "@/lib/flow";
import { getHero } from "@/lib/heroes";
import { getPersona } from "@/lib/kit";
import { read } from "@/lib/store";
import type { CallRequest, Guide } from "@/lib/types";

export const dynamic = "force-dynamic";

const STATUS = {
  propuesta: "esperando el sí del guía",
  buscando: "buscando guía",
  reservada: "reservada",
  ayudo: "le ayudó",
  "no-ayudo": "no le ayudó",
} as const;

function GuideNode({ g, guides, requests }: { g: Guide; guides: Guide[]; requests: CallRequest[] }) {
  const calls = requests.filter((r) => r.guideId === g.id);
  return (
    <li>
      <b>{g.firstName}</b>
      <GuideChip kind={g.kind} kitId={g.kitId} /> <span className="muted small">{g.jump}</span>
      {calls.length > 0 && (
        <ul className="tree">
          {calls.map((c) => {
            const seeker = getPersona(getHero(c.heroId).kitId).name.split(" ")[0];
            const child = guides.find((x) => x.id === c.paidForwardGuideId);
            return (
              <li key={c.id}>
                <Link href={`/llamada/${c.id}`}>
                  20 min con {seeker}: {STATUS[c.status]}
                </Link>
                {child && (
                  <ul className="tree">
                    <GuideNode g={child} guides={guides} requests={requests} />
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export default function CadenaPage() {
  const { requests } = read();
  const guides = chainGuides();
  const s = chainStats();
  // A guide whose parent call was deleted ("Borrarme") becomes a root rather than disappearing.
  const roots = guides.filter((g) => !g.parentRequestId || !requests.some((r) => r.id === g.parentRequestId));

  return (
    <>
      <h1>La cadena</h1>
      <p className="muted">Quién dio 20 minutos a quién, y quién se ofreció después.</p>
      <div className="card">
        <span className="stat">
          <b>{s.realGuides}</b> guías reales apuntados aquí <span className="muted small">(de {s.guides} guías en total)</span>
        </span>
        <span className="stat">
          <b>
            {s.helped} de {s.held}
          </b>{" "}
          llamadas hechas: «me ayudó»
        </span>
        <span className="stat">
          <b>
            {s.forward} de {s.helped}
          </b>{" "}
          se ofrecieron como guía después
        </span>
        <p className="muted small">
          Base: llamadas guardadas en este portátil durante el evento ({s.booked} reservadas). Sin datos de Nova Recruiter.
        </p>
      </div>
      {roots.length === 0 ? (
        <p className="card">
          Aún no hay guías. <Link href="/guia">Apúntate</Link>.
        </p>
      ) : (
        <ul className="tree">
          {roots.map((g) => (
            <GuideNode key={g.id} g={g} guides={guides} requests={requests} />
          ))}
        </ul>
      )}
    </>
  );
}
