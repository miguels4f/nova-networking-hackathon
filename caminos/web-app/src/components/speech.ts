// Browser voice for the text interview and the guide (old page: speak() and listen()).
// Web Speech API (Chrome, Edge, Safari); text always works as a fallback.
import { useCallback, useEffect, useRef, useState } from "react";

const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;
export const speechSupported = !!SR;

/** Read a line aloud in Spanish (the agent's interview lines). */
export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "es-ES";
  const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("es"));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
export const stopSpeaking = () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); };

/**
 * Recording keeps going through pauses until the seeker presses «■ Parar». If the browser ends a
 * session on its own (long silence), it restarts and keeps what was said. `onText` gets the running
 * transcript (with `base`, what was in the box before); `onStop` runs when the seeker stops (send the box),
 * not when the recording is dropped with `drop()` (the text was already sent).
 */
export function useSpeech(opts: { onText: (t: string) => void; onStop: () => void }) {
  const [recording, setRecording] = useState(false);
  const [denied, setDenied] = useState(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const rec = useRef<any>(null);
  const stopRequested = useRef(false);
  const dropped = useRef(false);

  const drop = useCallback(() => {
    if (rec.current) { stopRequested.current = true; dropped.current = true; rec.current.stop(); }
  }, []);

  const toggle = useCallback(() => {
    if (!SR) return;
    if (rec.current) { stopRequested.current = true; rec.current.stop(); return; }
    stopSpeaking();
    stopRequested.current = false; dropped.current = false;
    let said = "", current = "", blocked = false, deniedNow = false, empty = 0;
    setDenied(false); setRecording(true);
    const session = () => {
      const r = new SR();
      r.lang = "es-ES"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
      r.onresult = (e: any) => {
        if (stopRequested.current && dropped.current) return;
        empty = 0;
        current = Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(" ");
        optsRef.current.onText((said + " " + current).trim());
      };
      r.onerror = (e: any) => {
        if (["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"].includes(e.error)) blocked = deniedNow = true;
      };
      r.onend = () => {
        said = (said + " " + current).trim(); current = "";
        if (++empty > 3) blocked = true; // silence is fine, but never spin forever
        if (!stopRequested.current && !blocked) { rec.current = session(); try { rec.current.start(); return; } catch { /* fall through */ } }
        rec.current = null; setRecording(false);
        if (deniedNow) setDenied(true);
        if (dropped.current) { dropped.current = false; return; }
        optsRef.current.onStop();
      };
      return r;
    };
    rec.current = session();
    rec.current.start();
  }, []);

  useEffect(() => () => drop(), [drop]); // leaving the screen stops the mic
  return { supported: speechSupported, recording, denied, toggle, drop };
}
