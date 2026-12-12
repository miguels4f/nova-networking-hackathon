import { getHero, HEROES, type Hero } from "./heroes";
import { getPersona, leaversOf } from "./kit";
import { getRoute } from "./recruiter";
import { generateBrief, generateFollowUp, type BriefInput } from "./claude";
import { findSlot, CALL_MINUTES, MIN_LEAD_HOURS } from "./slots";
import { read, update, newId } from "./store";
import type { Brief, CallRequest, Guide, Tag, Window } from "./types";

// Product rules. Pages call these functions, never the sources directly.

export const MAX_OPEN_REQUESTS = 3;
const OPEN: CallRequest["status"][] = ["propuesta", "buscando", "reservada"];
/** How many kit guides to offer next to the real ones. */
export const KIT_GUIDES_SHOWN = 5;
const KIT_PREFIX = "kit-";

// ---------- Guides ----------

const lcFirst = (t: string) => (/^[A-ZÁÉÍÓÚ][a-záéíóúñ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** How many of the hero's keywords appear in the guide's jump: a rough "how close is this to her". */
export const closeness = (hero: Hero, g: Guide) =>
  hero.kitGuideKeywords.filter((k) => g.jump.toLowerCase().includes(k.toLowerCase())).length;

/**
 * Kit personas who already left the hero's area, as guides with invented windows.
 * They are never stored: the id `kit-R170` is enough to rebuild them, and their calls are stored like any other.
 * Each one gets the hero's windows minus one (a different one per guide), so they do not all share one slot.
 */
export function kitGuidesFor(hero: Hero): Guide[] {
  const heroKitIds = new Set(HEROES.map((h) => h.kitId));
  return leaversOf(hero.originArea)
    .filter((l) => !heroKitIds.has(l.kitId) && l.now)
    .map((l, i) => {
      const skip = hero.windows.length > 1 ? i % hero.windows.length : -1;
      return {
        id: KIT_PREFIX + l.kitId,
        firstName: l.firstName,
        jump: `De ${lcFirst(l.from)} a ${lcFirst(l.now)}`,
        tag: hero.targetTag,
        windows: hero.windows.filter((_, j) => j !== skip),
        capPerMonth: 2,
        consentAt: "",
        paused: false,
        kind: "kit" as const,
        kitId: l.kitId,
      };
    });
}

/** Guides the hero may book: signed-up ones first, then kit ones. Never herself (after paying it forward). */
export function guidesFor(heroId: string): Guide[] {
  const hero = getHero(heroId);
  const { guides, requests } = read();
  const own = requests.filter((r) => r.heroId === heroId);
  const ownRequestIds = new Set(own.map((r) => r.id));
  // A guide who said "ahora no" to her is not offered to her again.
  const declined = new Set(own.flatMap((r) => r.declinedBy ?? []));
  const stored = guides.filter(
    (g) =>
      g.tag === hero.targetTag &&
      !g.paused &&
      !declined.has(g.id) &&
      !(g.parentRequestId && ownRequestIds.has(g.parentRequestId)),
  );
  return [...stored, ...kitGuidesFor(hero)];
}

export function getGuide(id: string): Guide | undefined {
  if (id.startsWith(KIT_PREFIX)) {
    for (const h of HEROES) {
      const g = kitGuidesFor(h).find((x) => x.id === id);
      if (g) return g;
    }
    return undefined;
  }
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

/** "Borrarme": the guide leaves, with their pending calls. Calls already held stay, without the guide's name. */
export function removeGuide(guideId: string) {
  update((db) => {
    db.guides = db.guides.filter((g) => g.id !== guideId);
    db.requests = db.requests.filter((r) => !(r.guideId === guideId && OPEN.includes(r.status)));
    for (const k of Object.keys(db.shown)) if (k.endsWith(`|${guideId}`)) delete db.shown[k];
  });
}

// ---------- Briefs ----------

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
      answersWhen: p.answersWhen,
      stages: p.stages.map((s) => `${s.title} (${s.from}–${s.to})`),
    },
    guide: { jump: guide.jump },
    route: { role: route.role, why: route.why },
  };
}

export async function prepareBrief(heroId: string, routeId: string, guideId: string) {
  const guide = getGuide(guideId);
  if (!guide) throw new Error("Guía no encontrado");
  return generateBrief(briefInput(heroId, routeId, guide), guide.firstName);
}

const shownKey = (heroId: string, routeId: string, guideId: string) => `${heroId}|${routeId}|${guideId}`;

/**
 * The brief for the booking screen. Reuses the one she already saw unless it came from the template
 * (then Claude gets another try). Whatever is returned is saved, and book() stores exactly that one.
 */
export async function briefToShow(heroId: string, routeId: string, guideId: string): Promise<Brief> {
  const key = shownKey(heroId, routeId, guideId);
  const seen = read().shown[key];
  if (seen && seen.source !== "plantilla") return seen;
  const brief = await prepareBrief(heroId, routeId, guideId);
  update((db) => {
    db.shown[key] = brief;
  });
  return brief;
}

// ---------- Slots and booking ----------

const bookedFor = (guideId: string) =>
  read()
    .requests.filter((r) => r.guideId === guideId)
    .map((r) => new Date(r.slotStart));

/** First common slot at least MIN_LEAD_HOURS from now. */
export function nextSlot(heroId: string, guideId: string, now = new Date()): Date | null {
  const guide = getGuide(guideId);
  if (!guide) return null;
  return findSlot({
    guideWindows: guide.windows,
    seekerWindows: getHero(heroId).windows,
    booked: bookedFor(guideId),
    capPerMonth: guide.capPerMonth,
    from: new Date(now.getTime() + MIN_LEAD_HOURS * 3_600_000),
  });
}

/**
 * Guides for the hero with their first common slot. Signed-up guides first, earliest slot first;
 * then the kit guides closest to her jump (bookable ones before full ones).
 */
export function guidesWithSlots(heroId: string, now = new Date()) {
  const hero = getHero(heroId);
  const all = guidesFor(heroId).map((g) => ({ guide: g, slot: nextSlot(heroId, g.id, now) }));
  const time = (x: { slot: Date | null }) => x.slot?.getTime() ?? Infinity;
  const real = all.filter((x) => x.guide.kind !== "kit").sort((a, b) => time(a) - time(b));
  const kit = all
    .filter((x) => x.guide.kind === "kit")
    .sort((a, b) => Number(!a.slot) - Number(!b.slot) || closeness(hero, b.guide) - closeness(hero, a.guide) || time(a) - time(b))
    .slice(0, KIT_GUIDES_SHOWN);
  return { list: [...real, ...kit], kitTotal: all.length - real.length };
}

export type BookResult = { ok: true; request: CallRequest } | { ok: false; error: string };

export async function book(input: {
  heroId: string;
  routeId: string;
  guideId: string;
  question: string;
  approved: boolean;
  formId?: string;
  now?: Date;
}): Promise<BookResult> {
  // Double submit: the same form books once.
  if (input.formId) {
    const dup = read().requests.find((r) => r.formId === input.formId);
    if (dup) return { ok: true, request: dup };
  }
  if (!input.approved) return { ok: false, error: "Revisa la pregunta y confirma que la envías tú." };
  const question = input.question.trim().slice(0, 500);
  if (question.length < 10) return { ok: false, error: "La pregunta es demasiado corta." };

  const guide = getGuide(input.guideId);
  if (!guide || !guidesFor(input.heroId).some((g) => g.id === guide.id))
    return { ok: false, error: "Este guía no está disponible para ti." };

  const open = read().requests.filter((r) => r.heroId === input.heroId && OPEN.includes(r.status));
  if (open.length >= MAX_OPEN_REQUESTS)
    return { ok: false, error: `Ya tienes ${MAX_OPEN_REQUESTS} llamadas pendientes. Cierra una antes de pedir otra.` };

  const slot = nextSlot(input.heroId, input.guideId, input.now);
  if (!slot) return { ok: false, error: "No hay hueco común en las próximas dos semanas o el guía llegó a su tope." };

  // The brief she saw on screen. Only if there is none (she never opened the screen) is one prepared now.
  const brief =
    read().shown[shownKey(input.heroId, input.routeId, input.guideId)] ??
    (await prepareBrief(input.heroId, input.routeId, input.guideId));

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
    // Double opt-in: a person is asked privately first. Kit guides are simulated and say yes on their own.
    status: guide.kind === "kit" ? "reservada" : "propuesta",
    createdAt: new Date().toISOString(),
    formId: input.formId,
  };
  update((db) => db.requests.push(request));
  return { ok: true, request };
}

/**
 * The guide answers privately. Yes: the intro is made and the call is booked.
 * "Ahora no": she is not told; the same request moves to the next guide with a slot, or waits ("buscando").
 */
export async function answerIntro(requestId: string, accept: boolean): Promise<boolean> {
  const r = getRequest(requestId);
  if (!r || r.status !== "propuesta") return false;
  if (accept) {
    update((db) => {
      const x = db.requests.find((y) => y.id === requestId);
      if (x && x.status === "propuesta") {
        x.status = "reservada";
        x.acceptedAt = new Date().toISOString();
      }
    });
    return true;
  }
  const declined = [...(r.declinedBy ?? []), r.guideId];
  const next = guidesWithSlots(r.heroId).list.find((x) => x.slot && !declined.includes(x.guide.id));
  const brief = next ? await briefToShow(r.heroId, r.routeId, next.guide.id) : null;
  update((db) => {
    const x = db.requests.find((y) => y.id === requestId);
    if (!x || x.status !== "propuesta") return;
    x.declinedBy = declined;
    if (next?.slot && brief) {
      x.guideId = next.guide.id;
      x.slotStart = next.slot.toISOString();
      x.brief = brief;
      x.status = next.guide.kind === "kit" ? "reservada" : "propuesta";
    } else {
      x.status = "buscando";
    }
  });
  return true;
}

/** Intros waiting for this guide's private answer. */
export const pendingIntros = (guideId: string) =>
  read().requests.filter((r) => r.guideId === guideId && r.status === "propuesta");

/** Only a booked call can be closed, once. Unknown ids return false instead of throwing. */
export function closeCall(requestId: string, helped: boolean): boolean {
  return update((db) => {
    const r = db.requests.find((x) => x.id === requestId);
    if (!r || r.status !== "reservada") return false;
    r.status = helped ? "ayudo" : "no-ayudo";
    r.closedAt = new Date().toISOString();
    return true;
  });
}

/** Claude drafts a thank-you and a next step; she edits it on the call page. Prepared once per call. */
export async function prepareFollowUp(requestId: string) {
  const r = getRequest(requestId);
  if (!r || r.status !== "ayudo") return null;
  if (r.followUp) return r.followUp;
  const hero = getHero(r.heroId);
  const route = getRoute(hero.targetTag, r.routeId);
  const followUp = await generateFollowUp({
    seekerRole: getPersona(hero.kitId).role,
    guideJump: getGuide(r.guideId)?.jump ?? "",
    question: r.question,
    route: route?.role ?? "",
  });
  update((db) => {
    const x = db.requests.find((y) => y.id === requestId);
    if (x && !x.followUp) x.followUp = followUp;
  });
  return getRequest(requestId)?.followUp ?? followUp;
}

export function saveFollowUp(requestId: string, text: string) {
  update((db) => {
    const r = db.requests.find((y) => y.id === requestId);
    if (r?.followUp) r.followUp.sent = text.trim().slice(0, 1000);
  });
}

export function payForward(requestId: string, g: { firstName: string; windows: Window[]; capPerMonth: number }) {
  const r = getRequest(requestId);
  if (!r || r.status !== "ayudo") throw new Error("Solo se ofrece como guía quien cerró una llamada que le ayudó");
  // Double submit: one guide per helped call.
  if (r.paidForwardGuideId) {
    const existing = getGuide(r.paidForwardGuideId);
    if (existing) return existing;
  }
  const hero = getHero(r.heroId);
  const p = getPersona(hero.kitId);
  const guide = addGuide({
    firstName: g.firstName,
    // What she can offer, in her own words from the kit (P22).
    jump: p.canHelpWith || `${hero.jump} (en curso)`,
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

// ---------- Chain ----------

/** Stored guides plus the kit guides that have calls, for the chain screen. */
export function chainGuides(): Guide[] {
  const { guides, requests } = read();
  const kitIds = [...new Set(requests.map((r) => r.guideId).filter((id) => id.startsWith(KIT_PREFIX)))];
  return [...guides, ...kitIds.flatMap((id) => getGuide(id) ?? [])];
}

/** Figures for the chain screen, each with its base. */
export function chainStats() {
  const { guides, requests } = read();
  const held = requests.filter((r) => r.status === "ayudo" || r.status === "no-ayudo");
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
