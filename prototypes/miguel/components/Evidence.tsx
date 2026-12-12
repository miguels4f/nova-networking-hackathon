import { Chip } from "@/components/Chip";
import { evidence } from "@/lib/kit";

/** Survey figures with their base, counted live from the kit. */
export function Evidence() {
  return (
    <div className="card evidence">
      {evidence().map((e) => (
        <span key={e.label} className="stat">
          <b>
            {e.count} de {e.base}
          </b>{" "}
          {e.label} <span className="muted small">({e.source})</span>
        </span>
      ))}
      <span className="muted small">
        Encuesta del kit de la organización, contada en vivo
        <Chip kind="sintetico" />
      </span>
    </div>
  );
}
