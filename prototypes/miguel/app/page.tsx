import Link from "next/link";
import { Chip } from "@/components/Chip";
import { HEROES } from "@/lib/heroes";
import { getPersona } from "@/lib/kit";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <h1>¿Quién quiere hablar con alguien que ya hizo el salto?</h1>
      <p className="muted">
        Dos personas del kit de la organización. La que pase la puerta de datos del sábado será la protagonista de la demo.
      </p>
      <div className="cards">
        {HEROES.map((h) => {
          const p = getPersona(h.kitId);
          return (
            <Link key={h.id} href={`/persona/${h.id}`} className="card">
              <div>
                <strong>{p.name}</strong>
                <Chip kind="sintetico" title={`Encuesta del kit, ${h.kitId}`} />
              </div>
              <div className="muted small">
                {p.age} · {p.city} · {p.role}, {p.years} años
              </div>
              <p>
                <b>{h.jump}</b>
              </p>
              <blockquote>«{p.idealTool}»</blockquote>
              <div className="muted small">Respuesta P17 del kit ({h.kitId})</div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
