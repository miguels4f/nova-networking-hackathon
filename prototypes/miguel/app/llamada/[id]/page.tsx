import Link from "next/link";
import { notFound } from "next/navigation";
import { becomeGuide, markOutcome, sendFollowUp } from "@/app/actions";
import { GuideChip, SourceChip } from "@/components/Chip";
import { SlotGrid } from "@/components/SlotGrid";
import { SubmitButton } from "@/components/SubmitButton";
import { getGuide, getRequest, prepareFollowUp } from "@/lib/flow";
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
  const guideName = guide?.firstName ?? "su guía";
  const followUp = r.status === "ayudo" ? await prepareFollowUp(r.id) : null;

  if (r.status === "propuesta" || r.status === "buscando") {
    // Double opt-in: until a guide says yes she sees neither the guide nor any "no".
    return (
      <>
        <h1>Intro pedida</h1>
        <div className="card">
          <p>
            {r.status === "propuesta"
              ? "Le hemos preguntado en privado a alguien que ya hizo tu salto si le encaja hablar contigo. Solo te lo presentamos si dice que sí."
              : "Seguimos buscando a la persona adecuada para tu salto. Te avisamos en cuanto alguien diga que sí."}
          </p>
          <div className="muted small">Tu pregunta {r.questionEdited ? "(editada por ti)" : ""}</div>
          <blockquote>«{r.question}»</blockquote>
          <p className="muted small">Nunca verás un «no»: si alguien no puede, se lo pedimos a otra persona sin decírtelo.</p>
        </div>
        <p className="small">
          <a href={`/llamada/${r.id}`}>Actualizar</a>
        </p>
      </>
    );
  }

  return (
    <>
      {r.acceptedAt && (
        <p className="card">
          <b>{guideName} ha dicho que sí.</b> Os presentamos: aquí tenéis la hora y el brief.
        </p>
      )}
      <div className="card receipt">
        <div className="muted small">
          Reservada en un hueco que {guideName} aceptó
          {guide && <GuideChip kind={guide.kind} kitId={guide.kitId} />}
        </div>
        <div className="big">{when(r.slotStart)}</div>
        <div>
          {r.durationMin} minutos · {firstName} y {guideName}
        </div>
        <p className="small">
          <a href={`/llamada/${r.id}/ics`}>Añadir al calendario (.ics)</a>
        </p>
      </div>

      <h2>Lo que recibe {guideName}</h2>
      <div className="card">
        <div className="muted small">
          Brief
          <SourceChip source={r.brief.source} />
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
            <SubmitButton name="helped" value="si" pending="Guardando…">
              Me ayudó
            </SubmitButton>
            <SubmitButton name="helped" value="no" className="secondary">
              No me ayudó
            </SubmitButton>
          </form>
        </>
      )}

      {r.status === "no-ayudo" && <p className="card">Gracias. Esta llamada cuenta en la base de la cadena, no en los aciertos.</p>}

      {followUp && (
        <>
          <h2>
            Tu mensaje para {guideName}
            <SourceChip source={followUp.source} />
          </h2>
          {followUp.sent ? (
            <div className="card">
              <div className="muted small">Enviado</div>
              <blockquote>«{followUp.sent}»</blockquote>
            </div>
          ) : (
            <form action={sendFollowUp}>
              <input type="hidden" name="requestId" value={r.id} />
              <label className="field">
                <span>Gracias y siguiente paso</span>
                <textarea name="text" defaultValue={`${followUp.gracias}\n\n${followUp.siguientePaso}`} rows={5} required />
                <span className="muted small">
                  {followUp.source === "plantilla" ? "Es una propuesta" : "Claude lo propone"}; tú lo cambias antes de enviarlo.
                </span>
              </label>
              <SubmitButton className="secondary">Enviar</SubmitButton>
            </form>
          )}
        </>
      )}

      {r.status === "ayudo" && !r.paidForwardGuideId && (
        <>
          <h2>¿Te ofreces tú para la siguiente persona?</h2>
          <p className="muted">
            {guideName} te dio 20 minutos. Si quieres, tú puedes dar 20 a alguien que está donde tú estabas.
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
              <span>
                Acepto que me reserven llamadas de 20 minutos solo en esos huecos, hasta ese tope y con 12 horas de antelación como
                mínimo. Ofrezco lo que puse en la encuesta: «{p.canHelpWith}».
              </span>
            </label>
            <SubmitButton pending="Guardando…">Me ofrezco como guía</SubmitButton>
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
