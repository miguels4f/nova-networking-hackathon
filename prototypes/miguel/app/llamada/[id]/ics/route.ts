import { getGuide, getRequest } from "@/lib/flow";

// "Añadir al calendario": a one-event .ics for the booked call.
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = getRequest(id);
  if (!r) return new Response("Llamada no encontrada", { status: 404 });
  const start = new Date(r.slotStart);
  const end = new Date(start.getTime() + r.durationMin * 60_000);
  const guide = getGuide(r.guideId)?.firstName ?? "tu guía";
  // RFC 5545 escaping; any line break becomes a literal \n so the text cannot add lines.
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//nova-hackathon//llamada-20-min//ES",
    "BEGIN:VEVENT",
    `UID:${r.id}@llamada-20-min`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(`Llamada de 20 minutos con ${guide}`)}`,
    `DESCRIPTION:${text(`Tu pregunta: ${r.question}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="llamada-${r.id}.ics"` },
  });
}
