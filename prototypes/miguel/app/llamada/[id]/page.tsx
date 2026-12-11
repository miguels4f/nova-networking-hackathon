import Link from "next/link";
import { notFound } from "next/navigation";
import { becomeGuide, markOutcome } from "@/app/actions";
import { Chip } from "@/components/Chip";
import { SlotGrid } from "@/components/SlotGrid";
import { getGuide, getRequest } from "@/lib/flow";
import { when } from "@/lib/format";
import { getHero } from "@/lib/heroes";
import { getPersona } from "@/lib/kit";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> };

export default async function LlamadaPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { error } = await searchParams;
  const r = getRequest(id);
  if (!r) notFound();
  const guide = getGuide(r.guideId);
  const hero = getHero(r.heroId);
  const p = getPersona(hero.kitId);
  const firstName = p.name.split(" ")[0];

  return (
    <>
      <div className="card receipt">
        <div className="muted small">Reservada en un hueco que {guide?.firstName} aceptó</div>
        <div className="big">{when(r.slotStart)}</div>
        <div>
          {r.durationMin} minutos · {firstName} y {guide?.firstName}
        </div>
      </div>

      <h2>Lo que recibe {guide?.firstName}</h2>
      <div className="card">
        <div className="muted small">
          Brief
          <Chip kind={r.brief.source === "plantilla" ? "plantilla" : "claude"} />
        </div>
        <p>{r.brief.paraElGuia}</p>
        <ul>
          {r.brief.enComun.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <div className="muted small">Pregunta de {firstName} {r.questionEdited ? "(editada por ella)" : "(sin editar)"}</div>
        <blockquote>«{r.question}»</blockquote>
      </div>

      {error && <p className="error">{error === "consent" ? "Falta marcar el consentimiento." : error}</p>}

      {r.status === "reservada" && (
        <>
          <h2>Después de la llamada</h2>
          <p className="muted small">En la demo pulsamos esto como si la llamada ya hubiera pasado.</p>
          <form action={markOutcome} style={{ display: "flex", gap: ".6rem" }}>
            <input type="hidden" name="requestId" value={r.id} />
            <button name="helped" value="si">
              Me ayudó
            </button>
            <button name="helped" value="no" className="secondary">
              No me ayudó
            </button>
          </form>
        </>
      )}

      {r.status === "no-ayudo" && <p className="card">Gracias. Esta llamada cuenta en la base de la cadena, no en los aciertos.</p>}

      {r.status === "ayudo" && !r.paidForwardGuideId && (
        <>
          <h2>¿Te ofreces tú para la siguiente persona?</h2>
          <p className="muted">
            {guide?.firstName} te dio 20 minutos. Si quieres, tú puedes dar 20 a alguien que está donde tú estabas.
          </p>
          <form action={becomeGuide}>
            <input type="hidden" name="requestId" value={r.id} />
            <label className="field">
              <span>Tu nombre</span>
              <input type="text" name="firstName" defaultValue={firstName} required />
            </label>
            <div className="field">
              <span>Huecos que aceptas</span>
              <SlotGrid />
            </div>
            <label className="field">
              <span>Máximo de llamadas al mes</span>
              <select name="cap" defaultValue="1">
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
              </select>
            </label>
            <label className="opt">
              <input type="checkbox" name="consent" />
              <span>Acepto que me reserven llamadas de 20 minutos solo en esos huecos y hasta ese tope.</span>
            </label>
            <button type="submit">Me ofrezco como guía</button>
          </form>
        </>
      )}

      {r.paidForwardGuideId && (
        <p className="card">
          {firstName} ya es guía. <Link href="/cadena">Ver la cadena</Link>
        </p>
      )}
    </>
  );
}
