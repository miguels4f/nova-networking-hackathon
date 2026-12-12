// Group "interview": the interview state outside React, so it lives across screens. A visit to /perfil
// unmounts the interview screen, but a live ElevenLabs call, a pending /api/turn and the voice
// transcript sync keep going here and update the shared session (session.tsx) through `bind()`.
// Old page: loadSeeker, turn, answer, explore, startVoice/syncVoice/finishVoice, «Nueva conversación»
// (web/index.html lines 268-305, 403-472, 495-520).
import { useSyncExternalStore } from "react";
import type { Conversation } from "@elevenlabs/client"; // loaded on the first voice call (keeps the first page small)
import { api, failText } from "../../api";
import { speak } from "../../components/speech";
import type { Router } from "../../router";
import type { Session } from "../../session";
import type { Turn } from "../../types";

export type InterviewState = {
  /** The interview session this state belongs to; another id (newSession) resets it. */
  sessionId: string | null;
  loading: boolean;
  loaded: boolean;
  /** Earlier sessions with more than one turn (returning seeker when > 0). */
  returning: number;
  /** The first agent bubble (not part of the transcript sent to the server). */
  greeting: string | null;
  /** The first agent turn was asked, the seeker typed, or the voice call started. */
  started: boolean;
  busy: boolean;
  /** The grey line under the box: mode, voice status, errors. */
  note: string;
  showEnd: boolean;
  showRoutesNow: boolean;
  showAgain: boolean;
  /** The interview is over (done, or ended with «Terminar»): the routes screen took over. */
  finished: boolean;
  voiceLive: boolean;
  /** «Terminar» was pressed in the text interview: the next /api/turn has end = true. */
  endNow: boolean;
};

const initial: InterviewState = {
  sessionId: null, loading: false, loaded: false, returning: 0, greeting: null, started: false, busy: false,
  note: "", showEnd: false, showRoutesNow: false, showAgain: false, finished: false, voiceLive: false, endNow: false,
};

let st: InterviewState = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<InterviewState>) {
  st = { ...st, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useInterview = () => useSyncExternalStore(subscribe, () => st);

// The latest session setters and router (set on every render of the screens of this group).
type Bound = Pick<Session, "sessionId" | "history" | "intake" | "setHistory" | "setIntake" | "setVoice" | "setRoutes" | "newSession">;
let ses: Bound | null = null;
let nav: Router | null = null;
let mounted = false;
/** The interview finished while another screen was open: open the routes on the next visit. */
let routesOnMount = false;
export function bind(s: Bound, r?: Router) { ses = s; if (r) nav = r; }
export function mountInterview() {
  mounted = true;
  if (routesOnMount && nav) { routesOnMount = false; nav.go({ name: "routes" }); }
  return () => { mounted = false; };
}

// The transcript (text or voice). Source of truth here; mirrored to the session for other screens.
let hist: Turn[] = [];
function setHist(h: Turn[]) { hist = h; ses?.setHistory(h); }

// The live ElevenLabs call (module level: survives a visit to /perfil).
type Conv = Awaited<ReturnType<typeof Conversation.startSession>>;
let conv: Conv | null = null;
let syncing: Promise<void> | null = null, syncAgain = false, endPending = false, finishing = false;

/** Reset for the session's interview id and load the greeting (POST /api/seeker), once per id. */
export function ensureLoaded(sessionId: string) {
  if (st.sessionId === sessionId) return;
  if (conv) { const c = conv; conv = null; void c.endSession(); } // a new session never keeps the old call
  hist = ses?.history ?? [];
  endPending = false; finishing = false; syncAgain = false;
  st = { ...initial, sessionId, loading: true };
  set({});
  void loadSeeker(sessionId);
}

async function loadSeeker(sid: string) {
  let voice = false;
  try {
    const f = await api.seeker();
    if (st.sessionId !== sid) return;
    const n = f.sessions.filter((s) => s.turns > 1).length;
    voice = !!f.voice;
    ses?.setVoice(voice);
    if (n) ses?.setIntake(f.profile);
    set({
      returning: n,
      showRoutesNow: n > 0,
      greeting: n
        ? `Hola de nuevo. Hemos hablado ${n} ${n === 1 ? "vez" : "veces"} y me acuerdo de lo que me contaste. ¿Seguimos hablando, o prefieres ver ya tus caminos?`
        : "Hola, soy tu agente de Routes. Te haré unas preguntas, sin prisa, para conocerte. Después te enseño los caminos reales de gente que empezó donde estás tú, y con quién hablar. Puedes preguntarme cualquier duda por el camino.",
    });
  } catch (e) {
    if (st.sessionId === sid) set({ note: failText(e) });
  }
  if (st.sessionId === sid) set({ loading: false, loaded: true });
  // No «Empezar» button (style A, decision 670): a new seeker without natural voice gets the first question
  // at once. With voice the seeker picks: «Hablar con el agente» or type. A returning seeker answers the greeting.
  // The agent's first turn greets too, so the local greeting goes: one greeting, not two.
  if (st.sessionId === sid && !st.returning && !st.note && !voice) { set({ greeting: null }); start(); }
}

/** The interview is over: show the routes (old explore()). The routes are searched again for the new profile. */
function finish() {
  set({ finished: true, busy: false, showEnd: false, showRoutesNow: false, showAgain: true, started: true });
  ses?.setRoutes(null);
  if (mounted && nav) nav.go({ name: "routes" });
  else routesOnMount = true;
}

async function turn() {
  const sid = st.sessionId;
  set({ busy: true });
  let r;
  try { r = await api.turn(sid!, hist, st.endNow); }
  catch (e) { if (st.sessionId === sid) set({ busy: false, note: failText(e) }); return; }
  if (st.sessionId !== sid) return; // «Nueva conversación» meanwhile
  setHist([...hist, { role: "agent", text: r.reply }]);
  speak(r.reply);
  ses?.setIntake(r.intake);
  // No mode line («Conversación con Claude · sesión N»): only errors and voice status show under the box.
  set({ busy: false, showEnd: true, showRoutesNow: false, note: "" });
  if (r.done) finish();
}

/** Ask the agent's first turn (automatic for a new seeker without voice). */
export function start() {
  if (st.started || st.busy) return;
  set({ started: true });
  void turn();
}

/** The seeker's text (typed, or dictated with the mic). */
export function answer(text: string) {
  const t = text.trim();
  if (!t || st.busy || st.finished || st.voiceLive) return;
  if (!st.started) set({ started: true }); // the first text starts the interview (no «Empezar»)
  setHist([...hist, { role: "seeker", text: t }]);
  void turn();
}

/** «Terminar y ver mis caminos»: ends the voice call, or asks the last text turn with end = true. */
export function end() {
  if (conv) { void conv.endSession(); return; }
  set({ endNow: true, showEnd: false });
  void turn();
}

/** «Ver mis caminos» (returning seeker, before talking again). */
export function routesNow() {
  set({ showRoutesNow: false });
  nav?.go({ name: "routes" });
}

/** «Nueva conversación»: new interview id, empty transcript, greeting again. */
export function again() {
  if (st.voiceLive) return;
  ses?.newSession(); // the screen sees the new id and calls ensureLoaded
}

// One extraction at a time; if a turn arrives meanwhile, run once more with the latest transcript.
async function syncVoice(endNow = false) {
  endPending ||= endNow;
  if (syncing) { syncAgain = true; return syncing; }
  const sid = st.sessionId!;
  syncing = (async () => {
    do {
      syncAgain = false;
      try {
        const r = await api.voiceTurns(sid, hist, endPending);
        ses?.setIntake(r.intake);
      } catch (e) { set({ note: failText(e) }); }
    } while (syncAgain);
  })();
  await syncing;
  syncing = null;
}

/** «🎙️ Hablar con el agente»: natural voice with ElevenLabs Agents; Claude is its brain. */
export async function startVoice() {
  if (st.voiceLive || st.busy) return;
  set({ started: true, busy: true, showRoutesNow: false, voiceLive: true, note: "Conectando… (el navegador te pedirá el micrófono)" });
  finishing = false; endPending = false;
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((t) => t.stop()); // only to ask for the permission; the client opens its own
    const s = await api.voiceStart();
    if (!s.ready) throw new Error("la voz natural no está configurada");
    const { Conversation: Conv11 } = await import("@elevenlabs/client");
    const c = await Conv11.startSession({
      signedUrl: s.signedUrl,
      dynamicVariables: s.dynamicVariables,
      onMessage: ({ role, message }) => {
        const who = role === "agent" ? "agent" : "seeker";
        setHist([...hist, { role: who, text: message }]);
        if (who === "agent" && hist.some((t) => t.role === "seeker")) void syncVoice();
      },
      // When interrupted, the agent only said part of its line: keep what was actually spoken.
      onAgentResponseCorrection: ({ original_agent_response, corrected_agent_response }) => {
        for (let i = hist.length - 1; i >= 0; i--) {
          if (hist[i].role === "agent" && hist[i].text === original_agent_response) {
            const h = hist.slice();
            h[i] = { role: "agent", text: corrected_agent_response };
            setHist(h);
            break;
          }
        }
      },
      onModeChange: ({ mode }) => set({ note: mode === "speaking" ? "El agente habla (puedes interrumpirle)" : "Te escucho…" }),
      onDisconnect: () => { void finishVoice(); },
      onError: (m) => set({ note: failText(new Error(String(m))) }),
    });
    if (st.voiceLive) { conv = c; set({ showEnd: true }); } else conv = null; // it may have dropped while connecting
  } catch (e) {
    set({ voiceLive: false, started: false, busy: false, note: failText(e), showRoutesNow: !!ses?.intake });
  }
}

async function finishVoice() {
  if (!st.voiceLive || finishing) return;
  finishing = true; conv = null;
  set({ voiceLive: false, showEnd: false, note: "Conversación terminada. Preparando tus caminos…" });
  await syncVoice(true);
  if (hist.some((t) => t.role === "seeker")) finish();
  else set({ showAgain: true, note: "La llamada se cortó antes de empezar. Pulsa «Nueva conversación» para volver a intentarlo." });
}
