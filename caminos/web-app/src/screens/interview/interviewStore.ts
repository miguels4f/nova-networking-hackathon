// Group "interview": the interview state outside React, so a pending /api/turn and the voice transcript
// sync keep going while another screen (/perfil) is open; it updates the shared session (session.tsx)
// through `bind()`. Same behaviour as the Routes tab of the community app (community/routes.js, main 720ada2):
// - the agent opens the conversation, no buttons («Empezar», «Terminar», «Ver mis caminos» are gone);
//   a returning seeker whose profile is complete goes straight to the routes;
// - the routes open only when the agent has the whole profile (`complete` from the server, 323e227);
// - the mic in the interview is the ElevenLabs natural voice when the server has it: it continues after
//   the text opener, ends when the seeker leaves the interview screen, and says so when the save failed.
//   Without natural voice (and after the interview) the mic is the browser's dictation (Composer).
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
  /** The agent's first turn was asked (it opens the conversation). */
  started: boolean;
  busy: boolean;
  /** The grey line under the box: voice status and errors. */
  note: string;
  /** A line of the agent shown after the transcript, not sent to the server (voice saved / not saved). */
  aside: string | null;
  /** The interview is over (the profile is complete): the routes screen took over. */
  finished: boolean;
  voiceLive: boolean;
  voiceMode: "" | "connecting" | "listening" | "speaking";
};

const initial: InterviewState = {
  sessionId: null, loading: false, loaded: false, started: false, busy: false, note: "", aside: null,
  finished: false, voiceLive: false, voiceMode: "",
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
/** The interview screen mounts; leaving it ends a live voice call (as leaving the Routes tab does on main). */
export function mountInterview() {
  mounted = true;
  if (routesOnMount && nav) { routesOnMount = false; nav.go({ name: "routes" }); }
  return () => { mounted = false; stopVoice(); };
}

// The transcript (text or voice). Source of truth here; mirrored to the session for other screens.
let hist: Turn[] = [];
function setHist(h: Turn[]) { hist = h; ses?.setHistory(h); }

// The live ElevenLabs call.
type Conv = Awaited<ReturnType<typeof Conversation.startSession>>;
let conv: Conv | null = null;
let syncing: Promise<boolean> | null = null, syncAgain = false, endPending = false;

/** Reset for the session's interview id and load the seeker (POST /api/seeker), once per id. */
export function ensureLoaded(sessionId: string) {
  if (st.sessionId === sessionId) return;
  if (conv) { const c = conv; conv = null; void c.endSession(); } // a new session never keeps the old call
  // A second id in the same page load is «Nueva conversación»: talk again, even with a complete profile.
  const fresh = st.sessionId !== null;
  hist = ses?.history ?? [];
  endPending = false; syncAgain = false;
  st = { ...initial, sessionId, loading: true };
  set({});
  void loadSeeker(sessionId, fresh);
}

async function loadSeeker(sid: string, fresh: boolean) {
  let complete = false, returning = false;
  try {
    const f = await api.seeker();
    if (st.sessionId !== sid) return;
    returning = f.sessions.some((s) => s.turns > 1);
    complete = !!f.complete;
    ses?.setVoice(!!f.voice);
    if (returning) ses?.setIntake(f.profile);
  } catch (e) {
    if (st.sessionId === sid) set({ note: failText(e), loading: false, loaded: true });
    return;
  }
  if (st.sessionId !== sid) return;
  set({ loading: false, loaded: true });
  if (hist.length) return; // back on the screen with a transcript: nothing to open
  // A returning seeker whose profile is complete: straight to the routes (not after «Nueva conversación»).
  // Otherwise the agent opens the conversation (on a return, it asks only for what is missing).
  if (returning && complete && !fresh) finish();
  else start();
}

/** The interview is over: show the routes. The routes are searched again for the new profile. */
function finish() {
  set({ finished: true, busy: false, started: true });
  ses?.setRoutes(null);
  if (mounted && nav) nav.go({ name: "routes" });
  else routesOnMount = true;
}

async function turn() {
  const sid = st.sessionId;
  set({ busy: true, aside: null });
  let r;
  try { r = await api.turn(sid!, hist, false); }
  catch (e) { if (st.sessionId === sid) set({ busy: false, note: failText(e) + " Envíalo otra vez." }); return; }
  if (st.sessionId !== sid) return; // «Nueva conversación» meanwhile
  setHist([...hist, { role: "agent", text: r.reply }]);
  speak(r.reply);
  ses?.setIntake(r.intake);
  set({ busy: false, note: "" });
  if (r.done && r.complete) finish();
}

/** The agent's opening turn (automatic when the screen loads). */
export function start() {
  if (st.started || st.busy) return;
  set({ started: true });
  void turn();
}

/** The seeker's text (typed, or dictated with the browser mic). */
export function answer(text: string) {
  const t = text.trim();
  if (!t || st.busy || st.finished || st.voiceLive) return;
  if (!st.started) set({ started: true });
  setHist([...hist, { role: "seeker", text: t }]);
  void turn();
}

/** «Nueva conversación» (top-bar menu): new interview id, empty transcript, the agent opens again. */
export function again() {
  stopVoice();
  ses?.newSession(); // the screen sees the new id and calls ensureLoaded
}

// One profile extraction at a time; if a turn arrives meanwhile, run once more with the latest talk.
// Returns false when the transcript could not be saved.
async function syncVoice(endNow = false): Promise<boolean> {
  endPending ||= endNow;
  if (syncing) { syncAgain = true; return syncing; }
  const sid = st.sessionId!;
  syncing = (async () => {
    let ok = false;
    do {
      syncAgain = false;
      try {
        const r = await api.voiceTurns(sid, hist.slice(-300), endPending);
        ses?.setIntake(r.intake);
        lastComplete = !!r.complete;
        ok = true;
      } catch { ok = false; }
    } while (syncAgain);
    // Cleared here, in the same tick as the last check of syncAgain: a call that comes after this starts a new sync.
    syncing = null;
    return ok;
  })();
  return syncing;
}
let lastComplete = false;

/** The mic during the interview when natural voice is on: start or stop the ElevenLabs call. */
export function toggleVoice() {
  if (st.voiceLive) stopVoice();
  else void startVoice();
}

async function startVoice() {
  if (st.voiceLive || st.busy) return;
  set({ voiceLive: true, voiceMode: "connecting", aside: null, note: "" });
  endPending = false;
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((t) => t.stop()); // only to ask for the permission; the client opens its own
    const s = await api.voiceStart();
    if (!s.ready) throw new Error("la voz natural no está configurada");
    if (!st.voiceLive) return; // stopped while connecting
    const { Conversation: Conv11 } = await import("@elevenlabs/client");
    const c = await Conv11.startSession({
      signedUrl: s.signedUrl,
      // After the text opener the spoken agent does not greet again: it just listens (main 720ada2).
      dynamicVariables: hist.length ? { ...s.dynamicVariables, primer_mensaje: "I’m listening. Go ahead." } : s.dynamicVariables,
      onMessage: ({ role, message }) => {
        const who = role === "agent" ? "agent" : "seeker";
        setHist([...hist, { role: who, text: String(message).slice(0, 2000) }]);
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
      onModeChange: ({ mode }) => set({ voiceMode: mode === "speaking" ? "speaking" : "listening" }),
      onDisconnect: () => { void endVoice(); },
      onError: (m) => set({ note: "Voz: " + String(m) }),
    });
    if (!st.voiceLive) { void c.endSession(); return; }
    conv = c;
    set({ voiceMode: "listening", started: true });
  } catch (e) {
    conv = null;
    set({
      voiceLive: false, voiceMode: "",
      aside: (e as Error)?.name === "NotAllowedError"
        ? "Necesito el micrófono para hablar contigo. Permítelo para esta web, o escribe."
        : `No he podido empezar la conversación por voz (${(e as Error)?.message || e}). Puedes escribir.`,
    });
  }
}

/** Stop the voice call (mic again, leaving the screen, «Nueva conversación»). */
export function stopVoice() {
  if (!st.voiceLive) return;
  if (conv) void conv.endSession(); // onDisconnect -> endVoice
  else void endVoice();
}

async function endVoice() {
  if (!st.voiceLive) return;
  conv = null;
  set({ voiceLive: false, voiceMode: "" });
  if (!hist.some((t) => t.role === "seeker")) return;
  set({ busy: true, aside: "Un momento…" });
  const ok = await syncVoice(true);
  set({ busy: false });
  if (!ok) set({ aside: "Se cortó la conexión antes de guardar lo que dijiste. Pulsa el micro otra vez, o escribe." });
  else if (lastComplete) { set({ aside: "Gracias, ya tengo lo que necesito. Busco a gente que empezó donde estás tú." }); finish(); }
  else set({ aside: "Gracias. Aún me faltan un par de cosas antes de buscar a gente para ti. Pulsa el micro otra vez, o escribe." });
}
