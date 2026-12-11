"use server";

import { redirect } from "next/navigation";
import { addGuide, book, closeCall, payForward } from "@/lib/flow";
import { parseWindows } from "@/lib/format";
import { reset, update, newId } from "@/lib/store";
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
  redirect(`/guia/${id}`);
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
  closeCall(id, str(form, "helped") === "si");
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

export async function resetDemo() {
  reset();
  redirect("/admin");
}

/** Two clearly synthetic guides so the flow can be tried before anyone signs up. */
export async function seedTestGuides() {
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
