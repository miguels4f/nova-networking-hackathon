// The bottom bar of a chat screen (old page: .composer): mic + text box + Enviar, note line.
// The mic is the browser's dictation (tap, talk, tap again or a silence: it is sent). In the interview, when the
// server has natural voice, the screen passes `voice` and the mic starts and stops the ElevenLabs call instead
// (community/routes.js rtMic, main 720ada2).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSpeech } from "./speech";

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
);

export type VoiceMic = { live: boolean; mode: "" | "connecting" | "listening" | "speaking"; toggle: () => void };

export function Composer({ onSend, disabled, placeholder = "Pulsa el micro y habla, o escribe aquí", note, actions, voice }: {
  /** The seeker's text (typed or dictated). Empty text is never sent. */
  onSend: (text: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** The grey line under the box (errors). */
  note?: string;
  /** Quiet links above the box (Pregúntame…). */
  actions?: ReactNode;
  /** Natural voice (interview only): the mic toggles the ElevenLabs call. */
  voice?: VoiceMic;
}) {
  const [text, setTextState] = useState("");
  const textRef = useRef("");
  const setText = (t: string) => { textRef.current = t; setTextState(t); };
  const send = () => {
    const v = textRef.current.trim();
    if (!v || disabled) return;
    speech.drop();
    setText("");
    onSend(v);
  };
  // When the seeker stops the mic, send what is in the box: the transcript plus any edits typed meanwhile.
  const speech = useSpeech({ onText: setText, onStop: send });
  useEffect(() => { if (disabled) speech.drop(); }, [disabled, speech.drop]);

  const live = voice?.live ?? false;
  const on = live || speech.recording;
  const hint = live
    ? voice!.mode === "connecting" ? "Conectando… permite el micrófono"
      : voice!.mode === "speaking" ? "El agente habla… puedes interrumpirle"
      : "Te escucho… pulsa el micro cuando acabes"
    : speech.recording ? "Te escucho… pulsa el micro para enviar" : placeholder;
  const shownNote = speech.denied ? "No puedo usar el micrófono. Revisa el permiso del navegador o escribe tu respuesta."
    : !voice && !speech.supported && !note ? "Este navegador no reconoce voz: escribe las respuestas." : note;
  return (
    <div className="composer">
      <div className="actions">{actions}</div>
      <div className="bar">
        <button type="button" className={`mic${on ? " on" : ""}${live ? " live" : ""}`}
          disabled={voice ? (!live && !!disabled) : (disabled || !speech.supported)}
          aria-label={on ? "Parar el micrófono" : "Hablar con el agente"} aria-pressed={on}
          onClick={voice ? voice.toggle : speech.toggle}>
          {speech.recording ? "■ Parar" : <MicIcon />}
        </button>
        <input type="text" value={text} placeholder={hint} disabled={disabled || live} maxLength={500}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} />
        <button type="button" className="primary" disabled={disabled || live || !text.trim()} onClick={send}>Enviar</button>
      </div>
      {shownNote && <p className="note">{shownNote}</p>}
    </div>
  );
}
