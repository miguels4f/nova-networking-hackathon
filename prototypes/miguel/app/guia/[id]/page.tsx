import { notFound } from "next/navigation";
import { answerIntroAction, leaveAsGuide } from "@/app/actions";
import { GuideChip } from "@/components/Chip";
import { isMyGuide } from "@/lib/admin";
import { SubmitButton } from "@/components/SubmitButton";
import { getGuide, pendingIntros } from "@/lib/flow";
import { when, windowLabel } from "@/lib/format";
import { callsInMonth } from "@/lib/slots";
import { read } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function GuiaAgenda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = getGuide(id);
  if (!g) notFound();
  const mine = await isMyGuide(g.id);
  const intros = mine ? pendingIntros(g.id) : [];
  const calls = read()
    .requests.filter((r) => r.guideId === g.id && r.status !== "propuesta")
    .sort((a, b) => a.slotStart.localeCompare(b.slotStart));
  const thisMonth = callsInMonth(
    calls.map((c) => new Date(c.slotStart)),
    new Date(),
  );

  return (
    <>
      <h1>
        Agenda de {g.firstName}
        <GuideChip kind={g.kind} kitId={g.kitId} />
      </h1>
      <p className="muted">
        {g.jump}. Huecos: {g.windows.map(windowLabel).join(", ")}. Tope: {g.capPerMonth} al mes ({thisMonth} de{" "}
        {g.capPerMonth} usadas este mes).
      </p>
      {intros.length > 0 && <h2>Te piden una intro</h2>}
      {intros.map((c) => (
        <div key={c.id} className="card">
          <div className="muted small">Hueco propuesto, dentro de los que marcaste</div>
          <div className="big">{when(c.slotStart)}</div>
          <p>{c.brief.paraElGuia}</p>
          <ul>
            {c.brief.enComun.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <blockquote>«{c.question}»</blockquote>
          <form action={answerIntroAction} style={{ display: "flex", gap: ".6rem", alignItems: "center", flexWrap: "wrap" }}>
            <input type="hidden" name="guideId" value={g.id} />
            <input type="hidden" name="requestId" value={c.id} />
            <SubmitButton name="answer" value="si" pending="Guardando…">
              Sí, os presento
            </SubmitButton>
            <SubmitButton name="answer" value="no" className="secondary">
              Ahora no
            </SubmitButton>
            <span className="muted small">Ella no verá tu respuesta: si dices que no, se lo pedimos a otra persona.</span>
          </form>
        </div>
      ))}
      {g.kind !== "kit" && mine && (
        <form action={leaveAsGuide}>
          <input type="hidden" name="guideId" value={g.id} />
          <p>
            <SubmitButton className="secondary">Borrarme</SubmitButton>{" "}
            <span className="muted small">Quita tus datos y tus llamadas pendientes de este portátil.</span>
          </p>
        </form>
      )}
      {calls.length === 0 && <p className="card">Aún no tienes llamadas. Te avisaremos con un brief cuando alguien reserve.</p>}
      {calls.map((c) => (
        <div key={c.id} className="card">
          <div className="big">{when(c.slotStart)}</div>
          <p>{c.brief.paraElGuia}</p>
          <ul>
            {c.brief.enComun.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <blockquote>«{c.question}»</blockquote>
          <div className="muted small">Estado: {c.status}</div>
        </div>
      ))}
    </>
  );
}
