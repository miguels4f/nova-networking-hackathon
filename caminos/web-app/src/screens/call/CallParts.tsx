// Group "call": parts the call screens share (S1 call, S2 preparation, S3 feedback, live call).
// Style A (decision 670): no kicker line above the title («Charla reservada», «Después de la charla»…):
// the title already says it.
import { useState, type ReactNode } from "react";
import { api, failText } from "../../api";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import type { Meeting } from "../../types";
import type { MeetingState } from "./useMeeting";

/** «Volver con el agente»: back to the interview (the agent). */
export function ToAgentButton() {
  const { go } = useNav();
  return <button type="button" className="quiet" onClick={() => go({ name: "interview" })}>Volver con el agente</button>;
}

/** The frame of every call screen: title, time, buttons in one column. */
export function MeetCard({ children }: { children: ReactNode }) {
  return <div className="meet">{children}</div>;
}

/** The time of the call: big serif line + «30 minutos · <role>». */
export function When({ when, role }: { when: string; role?: string | null }) {
  return (
    <div className="whenbox">
      <div className="when">{when}</div>
      <div className="k">30 minutos{role ? ` · ${role}` : ""}</div>
    </div>
  );
}

/**
 * Shows the loading, error and unknown-call states; renders `children(meeting)` once the call is known.
 * Old page: the call card only showed when /api/meetings worked; here a direct link must explain itself.
 */
export function MeetingGate({ state, reload, children }: {
  state: MeetingState;
  reload: () => void;
  children: (m: Meeting) => ReactNode;
}) {
  if (state.status === "loading") return <p className="note">Busco tu charla…</p>;
  if (state.status === "error") {
    return (
      <>
        <p className="note">{state.text}</p>
        <div className="btns"><button type="button" className="primary" onClick={reload}>Reintentar</button><ToAgentButton /></div>
      </>
    );
  }
  if (state.status === "missing") {
    return (
      <MeetCard>
        <h2>No encuentro esta charla</h2>
        <p className="note">Puede que el enlace no sea tuyo o que la charla ya no exista.</p>
        <ToAgentButton />
      </MeetCard>
    );
  }
  return <>{children(state.meeting)}</>;
}

/** Accepted, no time yet (old meetingCard without `call`). */
/**
 * Accepted, no time yet. Main's flow: the mentor offered times when accepting and the seeker approves one
 * (POST /api/schedule); each side then gets an email with the time and the link. With `onBooked` (S1) the times
 * are buttons; elsewhere (S2, S3) the screen only says the time is not chosen yet.
 */
export function NoTimeYet({ m, onBooked }: { m: Meeting; onBooked?: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const approve = (when: string) => {
    setBusy(when); setError("");
    api.schedule(m.requestId, when)
      .then((r) => { if (r.ok) onBooked?.(); else setError(r.reason === "bad_slot" || r.reason === "already_scheduled" ? "Esa hora ya no está libre. Elige otra." : "No he podido reservar esa hora. Prueba otra vez."); })
      .catch((e) => setError(failText(e)))
      .finally(() => setBusy(""));
  };
  return (
    <MeetCard>
      <h2>{m.mentorName} ha aceptado hablar contigo</h2>
      {onBooked && m.slots.length > 0 ? (
        <>
          <p className="note">Elige una de las horas que te propone (30 minutos, hora de Madrid). Os llegará un email a los dos.</p>
          <div className="btns">
            {m.slots.map((s) => (
              <button type="button" key={s} disabled={busy !== ""} onClick={() => approve(s)}>
                {busy === s ? "Reservando…" : `Aprobar ${whenText(s)}`}
              </button>
            ))}
          </div>
          {error && <p className="note">{error}</p>}
        </>
      ) : (
        <p className="note">{m.slots.length ? "Aún no has elegido la hora: elígela en la charla." : "Todavía no hay hora. Te la enseñamos aquí."}</p>
      )}
      <ToAgentButton />
    </MeetCard>
  );
}
