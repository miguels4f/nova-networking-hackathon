import { prewarmBriefs, resetCallsOnly, resetDemo, seedTestGuides, unlock } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { adminEnabled, isAdmin } from "@/lib/admin";
import { chainStats } from "@/lib/flow";
import { LIMIT_USD, budgetSpent, readSpend } from "@/lib/spend";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ error?: string; hecho?: string; n?: string }> };

const DONE: Record<string, string> = {
  llamadas: "Llamadas borradas. Los guías apuntados siguen.",
  todo: "Todo borrado.",
  briefs: "Briefs precalentados.",
};

export default async function AdminPage({ searchParams }: Props) {
  const { error, hecho, n } = await searchParams;

  if (!(await isAdmin())) {
    return (
      <>
        <h1>Preparar la demo</h1>
        {adminEnabled() ? (
          <form action={unlock}>
            {error === "token" && <p className="error">Código incorrecto.</p>}
            <label className="field">
              <span>Código de administración (ADMIN_TOKEN de .env.local)</span>
              <input type="password" name="token" required />
            </label>
            <button type="submit">Entrar</button>
          </form>
        ) : (
          <p className="card">
            /admin está apagado. Pon <code>ADMIN_TOKEN=…</code> en <code>prototypes/miguel/.env.local</code> y reinicia.
          </p>
        )}
      </>
    );
  }

  const s = chainStats();
  const spend = readSpend();
  return (
    <>
      <h1>Preparar la demo</h1>
      <p className="muted">
        {s.guides} guías apuntados ({s.realGuides} reales), {s.booked} llamadas reservadas. Los datos viven en
        data/proto-miguel/ (fuera de git).
      </p>
      <p className={budgetSpent() ? "error" : "card"}>
        Gasto estimado en Claude: <b>{spend.usd.toFixed(2)} de {LIMIT_USD} USD</b> ({spend.calls} llamadas).{" "}
        {budgetSpent()
          ? "Límite alcanzado: la app usa la plantilla."
          : "Al acercarse al límite, la app deja de llamar a Claude y usa la plantilla."}{" "}
        <span className="muted small">Estimado con el uso de cada respuesta; el límite real es el de la Console.</span>
      </p>
      {hecho && (
        <p className="card">
          {DONE[hecho] ?? "Hecho."}
          {hecho === "briefs" && n ? ` ${n} combinaciones (protagonista × ruta × guía).` : ""}
        </p>
      )}
      {error === "confirm" && <p className="error">Para borrar todo escribe BORRAR.</p>}

      <h2>Antes de cada ensayo</h2>
      <form action={resetCallsOnly}>
        <p>
          <SubmitButton>Borrar solo las llamadas</SubmitButton>
        </p>
        <p className="muted small">
          Conserva a los guías apuntados y les devuelve sus huecos. Quita los guías creados al «pasar el favor».
        </p>
      </form>

      <h2>Antes de la demo</h2>
      <form action={prewarmBriefs}>
        <p>
          <SubmitButton className="secondary" pending="Claude está escribiendo los briefs…">
            Precalentar briefs
          </SubmitButton>
        </p>
        <p className="muted small">
          Genera y guarda el brief de cada protagonista × ruta × guía ofrecido. Usa créditos de Claude: hazlo una vez, tras
          apuntarse los guías.
        </p>
      </form>
      <form action={seedTestGuides}>
        <p>
          <SubmitButton className="secondary">Añadir dos guías de prueba (sintéticas)</SubmitButton>
        </p>
      </form>

      <h2>Borrar todo</h2>
      <form action={resetDemo}>
        <label className="field">
          <span>Borra también a los guías reales. Escribe BORRAR para confirmar.</span>
          <input type="text" name="confirm" autoComplete="off" />
        </label>
        <SubmitButton>Borrar guías y llamadas</SubmitButton>
      </form>
    </>
  );
}
