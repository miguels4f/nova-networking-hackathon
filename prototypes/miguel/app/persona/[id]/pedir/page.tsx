import Link from "next/link";
import { notFound } from "next/navigation";
import { bookCall } from "@/app/actions";
import { GuideChip, SourceChip } from "@/components/Chip";
import { SubmitButton } from "@/components/SubmitButton";
import { briefToShow, getGuide, nextSlot } from "@/lib/flow";
import { getPersona } from "@/lib/kit";
import { newId } from "@/lib/store";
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

  // Saved as shown: booking stores this same brief and never calls Claude again.
  const brief = await briefToShow(hero.id, route.id, guide.id);
  const slot = nextSlot(hero.id, guide.id);
  const p = getPersona(hero.kitId);

  return (
    <>
      <p className="muted small">
        <Link href={`/persona/${hero.id}`}>← Cambiar ruta o guía</Link>
      </p>
      <h1>
        Llamada de 20 minutos con {guide.firstName}
        <GuideChip kind={guide.kind} kitId={guide.kitId} />
      </h1>

      <h2>
        Brief para los dos
        <SourceChip source={brief.source} />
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
        <input type="hidden" name="formId" value={newId()} />
        <label className="field">
          <span>Tu pregunta para {guide.firstName}</span>
          <textarea name="question" defaultValue={brief.pregunta} required />
          <span className="muted small">
            {brief.source === "plantilla" ? "Es una propuesta" : "Claude la propone"}; tú la cambias para que suene a ti. Por qué esta: {brief.porQue}
          </span>
        </label>
        {p.answersWhen && (
          <p className="muted small">
            Qué le hace contestar a ella (P25 del kit): «{p.answersWhen}»
          </p>
        )}
        <label className="opt">
          <input type="checkbox" name="approved" />
          <span>La he revisado y la envío yo.</span>
        </label>
        <p className="muted small">
          {slot
            ? `Primer hueco común: ${when(slot)} (20 min).`
            : "No hay hueco común en las próximas dos semanas."}
        </p>
        <p className="muted small">
          {guide.kind === "kit"
            ? "Persona del kit: en la demo dice que sí sola (simulado)."
            : `Primero se lo preguntamos a ${guide.firstName} en privado. Si no puede, se lo pedimos a otra persona y tú no ves ningún «no».`}
        </p>
        <SubmitButton disabled={!slot} pending="Enviando…">
          Pedir la intro
        </SubmitButton>
      </form>
    </>
  );
}
