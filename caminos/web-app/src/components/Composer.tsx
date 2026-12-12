// The bottom bar of a chat screen (old page: .composer): action buttons, mic + text box + Enviar, note line.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSpeech } from "./speech";

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
);

export function Composer({ onSend, disabled, placeholder = "Escribe aquí", note, actions }: {
  /** The seeker's text (typed or dictated). Empty text is never sent. */
  onSend: (text: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** The grey line under the box (mode, errors). */
  note?: string;
  /** Buttons above the box (Hablar con el agente, Terminar…). */
  actions?: ReactNode;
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
  const shownNote = speech.denied ? "No puedo usar el micrófono. Revisa el permiso del navegador o escribe tu respuesta."
    : !speech.supported && !note ? "Este navegador no reconoce voz: escribe las respuestas." : note;
  return (
    <div className="composer">
      <div className="actions">{actions}</div>
      <div className="bar">
        <button type="button" className={`mic${speech.recording ? " on" : ""}`} disabled={disabled || !speech.supported} aria-label={speech.recording ? "Parar" : "Hablar"} onClick={speech.toggle}>
          {speech.recording ? "■ Parar" : <MicIcon />}
        </button>
        <input type="text" value={text} placeholder={placeholder} disabled={disabled} maxLength={500}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} />
        <button type="button" className="primary" disabled={disabled} onClick={send}>Enviar</button>
      </div>
      {shownNote && <p className="note">{shownNote}</p>}
    </div>
  );
}
