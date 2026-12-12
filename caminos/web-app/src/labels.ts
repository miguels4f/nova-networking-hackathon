// Labels and formatters copied from the old page (web/index.html).
export const LABELS: Record<string, string> = {
  currentRole: "Hoy", sector: "Sector", education: "Estudios", city: "Ciudad", dislikes: "Lo que no le gusta", motivation: "Qué quiere cambiar",
  likes: "Le gusta", worries: "Lo que le frena", avoidSectors: "No quiere", constraints: "Limitaciones",
  destinationHint: "Destino en mente", question: "Su pregunta", insights: "Lo que importa",
};
export const DRIVER_LABELS: Record<string, string> = {
  personas: "Trato con gente", reto_intelectual: "Reto intelectual", construir: "Construir cosas",
  ayudar: "Ayudar a personas", creatividad: "Trabajo creativo", organizar: "Organizar", liderar: "Liderar",
  vender: "Vender y negociar", analizar: "Analizar datos", ensenar: "Enseñar", autonomia: "Autonomía", estabilidad: "Estabilidad",
};
/** "viernes, 13 de diciembre, 17:00" in Madrid time. */
export const whenText = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
