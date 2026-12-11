const LABELS = {
  real: "REAL",
  sintetico: "SINTÉTICO",
  cache: "CACHÉ · NOVA RECRUITER",
  claude: "CLAUDE",
  plantilla: "PLANTILLA (SIN CLAUDE)",
} as const;

export type ChipKind = keyof typeof LABELS;

export function Chip({ kind, title }: { kind: ChipKind; title?: string }) {
  return (
    <span className={`chip chip-${kind}`} title={title}>
      {LABELS[kind]}
    </span>
  );
}
