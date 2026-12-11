import Link from "next/link";
import { notFound } from "next/navigation";
import { bookCall } from "@/app/actions";
import { Chip } from "@/components/Chip";
import { getGuide, nextSlot, prepareBrief } from "@/lib/flow";
import { when } from "@/lib/format";
import { HEROES } from "@/lib/heroes";
import { getRoute } from "@/lib/recruiter";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ route?: string; guide?: string; error?: string }>;
};

export default async function PedirPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { route: routeId = "", guide: guideId = "", error } = await searchParams;
  const hero = HEROES.find((h) => h.id === id);
  const guide = getGuide(guideId);
  const route = hero ? getRoute(hero.targetTag, routeId) : null;
  if (!hero || !guide || !route) notFound();

  const brief = await prepareBrief(hero.id, route.id, guide.id);
  const slot = nextSlot(hero.id, guide.id);

  return (
    <>
      <p className="muted small">
        <Link href={`/persona/${hero.id}`}>← Cambiar ruta o guía</Link>
      </p>
      <h1>Llamada de 20 minutos con {guide.firstName}</h1>

      <h2>
        Brief para los dos
        <Chip kind={brief.source === "plantilla" ? "plantilla" : "claude"} />
        {brief.source === "cache" && <Chip kind="cache" title="Respuesta de Claude guardada" />}
      </h2>
      <div className="card">
        <div className="muted small">Lo que tenéis en común</div>
        <ul>
          {brief.enComun.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <div className="muted small">Para {guide.firstName}</div>
        <p>{brief.paraElGuia}</p>
      </div>

      {error && <p className="error">{error}</p>}

      <form action={bookCall}>
        <input type="hidden" name="heroId" value={hero.id} />
        <input type="hidden" name="routeId" value={route.id} />
        <input type="hidden" name="guideId" value={guide.id} />
        <label className="field">
          <span>Tu pregunta para {guide.firstName}</span>
          <textarea name="question" defaultValue={brief.pregunta} required />
          <span className="muted small">
            {brief.source === "plantilla" ? "Es una propuesta" : "Claude la propone"}; tú la cambias para que suene a ti. Por qué esta: {brief.porQue}
          </span>
        </label>
        <label className="opt">
          <input type="checkbox" name="approved" />
          <span>La he revisado y la envío yo.</span>
        </label>
        <p className="muted small">
          {slot
            ? `Primer hueco común: ${when(slot)} (20 min).`
            : "No hay hueco común en las próximas dos semanas."}
        </p>
        <button type="submit" disabled={!slot}>
          Reservar
        </button>
      </form>
    </>
  );
}
