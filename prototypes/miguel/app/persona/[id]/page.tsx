import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/Chip";
import { guidesFor } from "@/lib/flow";
import { HEROES } from "@/lib/heroes";
import { getPersona } from "@/lib/kit";
import { getRoutes } from "@/lib/recruiter";

export const dynamic = "force-dynamic";

export default async function PersonaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hero = HEROES.find((h) => h.id === id);
  if (!hero) notFound();
  const p = getPersona(hero.kitId);
  const rs = getRoutes(hero.targetTag);
  const guides = guidesFor(hero.targetTag);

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
        <div className="muted small">Disponible: {hero.availabilityNote}</div>
      </div>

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

        <h2>
          2. Con quién hablar
          <Chip kind="real" />
        </h2>
        <p className="muted small">
          Personas que se apuntaron como guía y ya hicieron un salto parecido. Solo se reserva en huecos que aceptaron.
        </p>
        {guides.length === 0 ? (
          <p className="card">
            Todavía no hay guías para este salto. <Link href="/guia">Apúntate como guía</Link> o carga guías de prueba en{" "}
            <Link href="/admin">/admin</Link>.
          </p>
        ) : (
          guides.map((g, i) => (
            <label key={g.id} className="opt">
              <input type="radio" name="guide" value={g.id} defaultChecked={i === 0} required />
              <span>
                <b>{g.firstName}</b>
                <Chip kind={g.kind === "real" ? "real" : "sintetico"} />
                <br />
                <span className="muted small">{g.jump}</span>
              </span>
            </label>
          ))
        )}
        {guides.length > 0 && rs && (
          <p>
            <button type="submit">Preparar la llamada</button>
          </p>
        )}
      </form>
    </>
  );
}
