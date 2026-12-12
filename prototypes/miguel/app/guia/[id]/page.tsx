import { notFound } from "next/navigation";
import { leaveAsGuide } from "@/app/actions";
import { GuideChip } from "@/components/Chip";
import { isMyGuide } from "@/lib/admin";
import { SubmitButton } from "@/components/SubmitButton";
import { getGuide } from "@/lib/flow";
import { when, windowLabel } from "@/lib/format";
import { callsInMonth } from "@/lib/slots";
import { read } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function GuiaAgenda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = getGuide(id);
  if (!g) notFound();
  const calls = read()
    .requests.filter((r) => r.guideId === g.id)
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
      {g.kind !== "kit" && (await isMyGuide(g.id)) && (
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
