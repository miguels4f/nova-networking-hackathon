import { getHero } from "./heroes";
import { getPersona } from "./kit";
import { getRoute } from "./recruiter";
import { generateBrief, type BriefInput } from "./claude";
import { findSlot, CALL_MINUTES } from "./slots";
import { read, update, newId } from "./store";
import type { CallRequest, Guide, Tag, Window } from "./types";

// Product rules. Pages call these functions, never the sources directly.

export const MAX_OPEN_REQUESTS = 3;

export function guidesFor(tag: Tag): Guide[] {
  return read().guides.filter((g) => g.tag === tag && !g.paused);
}

export function getGuide(id: string): Guide | undefined {
  return read().guides.find((g) => g.id === id);
}

export function getRequest(id: string): CallRequest | undefined {
  return read().requests.find((r) => r.id === id);
}

const TAGS: Tag[] = ["salud-digital", "asistencia-direccion", "otro"];

export function addGuide(g: Omit<Guide, "id" | "consentAt" | "paused">): Guide {
  g = { ...g, firstName: g.firstName.trim().slice(0, 40), jump: g.jump.trim().slice(0, 200) };
  if (!g.firstName) throw new Error("Falta el nombre");
  if (!g.jump) throw new Error("Falta tu salto");
  if (!TAGS.includes(g.tag)) throw new Error("Elige a quién puedes ayudar");
  if (g.windows.length === 0) throw new Error("Marca al menos un hueco");
  if (![1, 2, 3].includes(g.capPerMonth)) throw new Error("El tope es de 1 a 3 llamadas al mes");
  const guide: Guide = { ...g, id: newId(), consentAt: new Date().toISOString(), paused: false };
  update((db) => db.guides.push(guide));
  return guide;
}

function briefInput(heroId: string, routeId: string, guide: Guide): BriefInput {
  const hero = getHero(heroId);
  const p = getPersona(hero.kitId);
  const route = getRoute(hero.targetTag, routeId);
  if (!route) throw new Error(`Ruta ${routeId} desconocida`);
  return {
    seeker: {
      role: p.role,
      years: p.years,
      city: p.city,
      path: p.path,
      challenge: p.challenge,
      wantsToMeet: p.wantsToMeet,
      frustration: p.frustration,
      stages: p.stages.map((s) => `${s.title} (${s.from}–${s.to})`),
    },
    guide: { firstName: guide.firstName, jump: guide.jump },
    route: { role: route.role, why: route.why },
  };
}

export async function prepareBrief(heroId: string, routeId: string, guideId: string) {
  const guide = getGuide(guideId);
  if (!guide) throw new Error("Guía no encontrado");
  return generateBrief(briefInput(heroId, routeId, guide));
}

const bookedFor = (guideId: string) =>
  read()
    .requests.filter((r) => r.guideId === guideId)
    .map((r) => new Date(r.slotStart));

export function nextSlot(heroId: string, guideId: string, from = new Date()): Date | null {
  const guide = getGuide(guideId);
  if (!guide) return null;
  return findSlot({
    guideWindows: guide.windows,
    seekerWindows: getHero(heroId).windows,
    booked: bookedFor(guideId),
    capPerMonth: guide.capPerMonth,
    from,
  });
}

export type BookResult = { ok: true; request: CallRequest } | { ok: false; error: string };

export async function book(input: {
  heroId: string;
  routeId: string;
  guideId: string;
  question: string;
  approved: boolean;
}): Promise<BookResult> {
  if (!input.approved) return { ok: false, error: "Revisa la pregunta y confirma que la envías tú." };
  const question = input.question.trim();
  if (question.length < 10) return { ok: false, error: "La pregunta es demasiado corta." };

  const open = read().requests.filter((r) => r.heroId === input.heroId && r.status === "reservada");
  if (open.length >= MAX_OPEN_REQUESTS)
    return { ok: false, error: `Ya tienes ${MAX_OPEN_REQUESTS} llamadas pendientes. Cierra una antes de pedir otra.` };

  const noSlot = "No hay hueco común en las próximas dos semanas o el guía llegó a su tope.";
  if (!nextSlot(input.heroId, input.guideId)) return { ok: false, error: noSlot };

  const brief = await prepareBrief(input.heroId, input.routeId, input.guideId); // may take seconds
  // Pick the slot again now: another booking may have landed while Claude was writing.
  const slot = nextSlot(input.heroId, input.guideId);
  if (!slot) return { ok: false, error: noSlot };
  const request: CallRequest = {
    id: newId(),
    heroId: input.heroId,
    routeId: input.routeId,
    guideId: input.guideId,
    brief,
    question,
    questionEdited: question !== brief.pregunta.trim(),
    slotStart: slot.toISOString(),
    durationMin: CALL_MINUTES,
    status: "reservada",
    createdAt: new Date().toISOString(),
  };
  update((db) => db.requests.push(request));
  return { ok: true, request };
}

export function closeCall(requestId: string, helped: boolean) {
  update((db) => {
    const r = db.requests.find((x) => x.id === requestId);
    if (!r) throw new Error("Llamada no encontrada");
    r.status = helped ? "ayudo" : "no-ayudo";
    r.closedAt = new Date().toISOString();
  });
}

export function payForward(requestId: string, g: { firstName: string; windows: Window[]; capPerMonth: number }) {
  const r = getRequest(requestId);
  if (!r || r.status !== "ayudo") throw new Error("Solo se ofrece como guía quien cerró una llamada que le ayudó");
  const hero = getHero(r.heroId);
  const guide = addGuide({
    firstName: g.firstName,
    jump: `${hero.jump} (en curso)`,
    tag: hero.targetTag,
    windows: g.windows,
    capPerMonth: g.capPerMonth,
    kind: "synthetic",
    parentRequestId: requestId,
  });
  update((db) => {
    const x = db.requests.find((y) => y.id === requestId);
    if (x) x.paidForwardGuideId = guide.id;
  });
  return guide;
}

/** Figures for the chain screen, each with its base. */
export function chainStats() {
  const { guides, requests } = read();
  const held = requests.filter((r) => r.status !== "reservada");
  const helped = held.filter((r) => r.status === "ayudo");
  const forward = helped.filter((r) => r.paidForwardGuideId);
  return {
    guides: guides.length,
    realGuides: guides.filter((g) => g.kind === "real").length,
    booked: requests.length,
    held: held.length,
    helped: helped.length,
    forward: forward.length,
  };
}
