"use server";

import { redirect } from "next/navigation";
import { isMyGuide, rememberMyGuide, requireAdmin, unlockAdmin } from "@/lib/admin";
import {
  addGuide,
  answerIntro,
  book,
  briefToShow,
  closeCall,
  getRequest,
  guidesWithSlots,
  payForward,
  removeGuide,
  saveFollowUp,
} from "@/lib/flow";
import { parseWindows } from "@/lib/format";
import { HEROES } from "@/lib/heroes";
import { getRoutes } from "@/lib/recruiter";
import { reset, resetCalls, update, newId } from "@/lib/store";
import type { Tag } from "@/lib/types";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function joinAsGuide(form: FormData) {
  if (form.get("consent") !== "on") redirect("/guia?error=consent");
  let id: string;
  try {
    id = addGuide({
      firstName: str(form, "firstName"),
      jump: str(form, "jump"),
      tag: str(form, "tag") as Tag,
      windows: parseWindows(form.getAll("slot")),
      capPerMonth: Number(form.get("cap") ?? 1),
      kind: "real",
    }).id;
  } catch (e) {
    redirect(`/guia?error=${encodeURIComponent((e as Error).message)}`);
  }
  await rememberMyGuide(id);
  redirect(`/guia/${id}`);
}

export async function leaveAsGuide(form: FormData) {
  const id = str(form, "guideId");
  if (!(await isMyGuide(id))) redirect(`/guia/${id}`);
  removeGuide(id);
  redirect("/guia?borrado=1");
}

/** The guide's private answer to an intro. Only from their own phone (or the admin). */
export async function answerIntroAction(form: FormData) {
  const guideId = str(form, "guideId");
  if (await isMyGuide(guideId)) await answerIntro(str(form, "requestId"), str(form, "answer") === "si");
  redirect(`/guia/${guideId}`);
}

export async function bookCall(form: FormData) {
  const heroId = str(form, "heroId");
  const routeId = str(form, "routeId");
  const guideId = str(form, "guideId");
  let res: Awaited<ReturnType<typeof book>>;
  try {
    res = await book({
      heroId,
      routeId,
      guideId,
      question: str(form, "question"),
      approved: form.get("approved") === "on",
      formId: str(form, "formId") || undefined,
    });
  } catch (e) {
    res = { ok: false, error: (e as Error).message };
  }
  if (!res.ok) {
    const q = new URLSearchParams({ route: routeId, guide: guideId, error: res.error });
    redirect(`/persona/${heroId}/pedir?${q}`);
  }
  redirect(`/llamada/${res.request.id}`);
}

export async function markOutcome(form: FormData) {
  const id = str(form, "requestId");
  if (!getRequest(id)) redirect("/");
  closeCall(id, str(form, "helped") === "si"); // a second click on a closed call changes nothing
  redirect(`/llamada/${id}`);
}

export async function sendFollowUp(form: FormData) {
  const id = str(form, "requestId");
  saveFollowUp(id, str(form, "text"));
  redirect(`/llamada/${id}`);
}

export async function becomeGuide(form: FormData) {
  const id = str(form, "requestId");
  if (form.get("consent") !== "on") redirect(`/llamada/${id}?error=consent`);
  try {
    payForward(id, {
      firstName: str(form, "firstName"),
      windows: parseWindows(form.getAll("slot")),
      capPerMonth: Number(form.get("cap") ?? 1),
    });
  } catch (e) {
    redirect(`/llamada/${id}?error=${encodeURIComponent((e as Error).message)}`);
  }
  redirect("/cadena");
}

// ---------- /admin (guarded) ----------

export async function unlock(form: FormData) {
  const ok = await unlockAdmin(str(form, "token"));
  redirect(ok ? "/admin" : "/admin?error=token");
}

/** Rehearsal reset: calls go, signed-up guides stay. */
export async function resetCallsOnly() {
  await requireAdmin();
  resetCalls();
  redirect("/admin?hecho=llamadas");
}

export async function resetDemo(form: FormData) {
  await requireAdmin();
  if (str(form, "confirm") !== "BORRAR") redirect("/admin?error=confirm");
  reset();
  redirect("/admin?hecho=todo");
}

/**
 * Generates and saves the brief for every hero x route x guide offered with a slot, so the demo reads them from disk.
 * A guide who signs up during the demo is still a cold call: that is why the booking keeps the brief shown.
 */
export async function prewarmBriefs() {
  await requireAdmin();
  const jobs: (() => Promise<unknown>)[] = [];
  for (const h of HEROES) {
    const routes = getRoutes(h.targetTag)?.routes ?? [];
    for (const { guide: g } of guidesWithSlots(h.id).list.filter((x) => x.slot))
      for (const r of routes) jobs.push(() => briefToShow(h.id, r.id, g.id));
  }
  // Four at a time: enough to be quick without hitting rate limits.
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < jobs.length) await jobs[next++]();
    }),
  );
  redirect(`/admin?hecho=briefs&n=${jobs.length}`);
}

/** Two clearly synthetic guides so the flow can be tried before anyone signs up. */
export async function seedTestGuides() {
  await requireAdmin();
  const now = new Date().toISOString();
  update((db) => {
    db.guides.push(
      {
        id: newId(),
        firstName: "Lucía (prueba)",
        jump: "Enfermera de UCI a especialista clínica en una medtech",
        tag: "salud-digital",
        windows: [0, 1, 2, 3, 4].map((day) => ({ day, start: "15:00", end: "17:00" })).concat([{ day: 5, start: "10:00", end: "12:00" }]),
        capPerMonth: 2,
        consentAt: now,
        paused: false,
        kind: "synthetic",
      },
      {
        id: newId(),
        firstName: "Carmen (prueba)",
        jump: "Directora de oficina bancaria a office manager en una tecnológica",
        tag: "asistencia-direccion",
        windows: [0, 1, 2, 3].map((day) => ({ day, start: "19:00", end: "21:00" })).concat([{ day: 5, start: "10:00", end: "12:00" }]),
        capPerMonth: 2,
        consentAt: now,
        paused: false,
        kind: "synthetic",
      },
    );
  });
  redirect("/admin");
}
