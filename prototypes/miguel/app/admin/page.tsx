import { resetDemo, seedTestGuides } from "@/app/actions";
import { chainStats } from "@/lib/flow";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  const s = chainStats();
  return (
    <>
      <h1>Preparar la demo</h1>
      <p className="muted">
        {s.guides} guías ({s.realGuides} reales), {s.booked} llamadas reservadas. Los datos viven en data/proto-miguel/ (fuera de
        git).
      </p>
      <form action={seedTestGuides}>
        <p>
          <button type="submit" className="secondary">
            Añadir dos guías de prueba (sintéticas)
          </button>
        </p>
      </form>
      <form action={resetDemo}>
        <p>
          <button type="submit">Borrar guías y llamadas</button>
        </p>
      </form>
    </>
  );
}
