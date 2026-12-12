import { BLOCKS, DAYS } from "@/lib/format";

/** Weekly grid of 2-hour blocks the guide accepts. Nothing is ticked by default. */
export function SlotGrid() {
  return (
    <div className="grid-wrap">
    <table className="grid">
      <thead>
        <tr>
          <th />
          {DAYS.map((d) => (
            <th key={d}>{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {BLOCKS.map((b) => (
          <tr key={b.label}>
            <th>
              {b.label}
              <small>
                {b.start}–{b.end}
              </small>
            </th>
            {DAYS.map((d, i) => (
              <td key={d}>
                <input
                  type="checkbox"
                  name="slot"
                  value={`${i}|${b.start}|${b.end}`}
                  aria-label={`${d} ${b.label}`}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
