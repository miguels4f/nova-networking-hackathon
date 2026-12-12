const LABELS = {
  real: "REAL",
  sintetico: "SINTÉTICO",
  cache: "CACHÉ · NOVA RECRUITER",
  claude: "CLAUDE",
  claudeGuardado: "CLAUDE · GUARDADO",
  inventado: "INVENTADO",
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

/** The chip for a brief or follow-up, by where its text came from. */
export function SourceChip({ source }: { source: "claude" | "cache" | "plantilla" }) {
  if (source === "cache") return <Chip kind="claudeGuardado" title="Texto de Claude guardado en disco en un ensayo" />;
  return <Chip kind={source === "claude" ? "claude" : "plantilla"} />;
}

/** The chip for a guide. */
export function GuideChip({ kind, kitId }: { kind: "real" | "synthetic" | "kit"; kitId?: string }) {
  if (kind === "real") return <Chip kind="real" title="Se apuntó en el local" />;
  if (kind === "kit") return <Chip kind="sintetico" title={`Persona del kit (${kitId}); sus huecos son inventados`} />;
  return <Chip kind="sintetico" />;
}
