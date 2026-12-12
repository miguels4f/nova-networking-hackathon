import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip, GuideChip } from "@/components/Chip";
import { Evidence } from "@/components/Evidence";
import { guidesWithSlots } from "@/lib/flow";
import { when } from "@/lib/format";
import { HEROES } from "@/lib/heroes";
import { getPersona, leaversOf } from "@/lib/kit";
import { getRoutes } from "@/lib/recruiter";

export const dynamic = "force-dynamic";

export default async function PersonaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hero = HEROES.find((h) => h.id === id);
  if (!hero) notFound();
  const p = getPersona(hero.kitId);
  const rs = getRoutes(hero.targetTag);
  const { list, kitTotal } = guidesWithSlots(hero.id);
  const leftArea = leaversOf(hero.originArea).length;
  const firstBookable = list.findIndex((x) => x.slot);
  const kitShown = list.filter((x) => x.guide.kind === "kit").length;

  return (
    <>
      <p className="muted small">
        <Link href="/">← Volver</Link>
      </p>
      <h1>
        {p.name}: {hero.jump.toLowerCase()}
        <Chip kind="sintetico" />
      </h1>
      <div className="card">
        <div className="muted small">Su reto (P09)</div>
        <blockquote>«{p.challenge}»</blockquote>
        <div className="muted small">A quién busca (P11)</div>
        <blockquote>«{p.wantsToMeet}»</blockquote>
        <div className="muted small">
          Disponible: {hero.availabilityNote}
          <Chip kind="inventado" title="Horario inventado para la demo" />
        </div>
      </div>
      <Evidence />

      <form action={`/persona/${hero.id}/pedir`} method="get">
        <h2>
          1. Por dónde salieron otros
          <Chip kind="cache" title={`Búsqueda ${rs?.searchId}`} />
        </h2>
        {rs ? (
          <>
            <p className="muted small">
              «{rs.query}». Muestra de {rs.sample} de {rs.total} perfiles, clasificados a mano por su puesto actual. Sin nombres.
            </p>
            {rs.routes.map((r, i) => (
              <label key={r.id} className="opt">
                <input type="radio" name="route" value={r.id} defaultChecked={i === 0} required />
                <span>
                  <span className="count">
                    {r.count} de {rs.sample}
                  </span>{" "}
                  · {r.role}
                  <br />
                  <span className="muted small">{r.why}</span>
                </span>
              </label>
            ))}
            <p className="muted small">
              {rs.stillInPrevious.count} de {rs.sample}: {rs.stillInPrevious.label.toLowerCase()}.
            </p>
          </>
        ) : (
          <p>Sin rutas para este salto.</p>
        )}

        <h2>2. Con quién hablar</h2>
        <p className="muted small">
          Primero, quien se apuntó como guía aquí <Chip kind="real" />. Después, personas del kit que ya salieron de «
          {hero.originArea}» ({leftArea} de 200 en el historial laboral; aquí, las {kitShown} de {kitTotal} cuyo salto más se parece al suyo) <Chip kind="sintetico" />: sus huecos son inventados. Solo se reserva en huecos del guía, con{" "}
          12 horas de antelación como mínimo.
        </p>
        {list.length === 0 ? (
          <p className="card">
            Todavía no hay guías para este salto. <Link href="/guia">Apúntate como guía</Link>.
          </p>
        ) : (
          list.map(({ guide: g, slot }, i) => (
            <label key={g.id} className={`opt${slot ? "" : " off"}`}>
              <input
                type="radio"
                name="guide"
                value={g.id}
                defaultChecked={i === firstBookable}
                disabled={!slot}
                required
              />
              <span>
                <b>{g.firstName}</b>
                <GuideChip kind={g.kind} kitId={g.kitId} />
                <br />
                <span className="muted small">{g.jump}</span>
                <br />
                <span className="small slot">
                  {slot ? `Primer hueco común: ${when(slot)}` : "Sin hueco común en dos semanas o tope alcanzado"}
                </span>
              </span>
            </label>
          ))
        )}
        {firstBookable >= 0 && rs && (
          <p>
            <button type="submit">Preparar la llamada</button>
          </p>
        )}
      </form>
    </>
  );
}
