// Group "call": parts the three call screens share (S1 call, S2 preparation, S3 feedback).
import type { ReactNode } from "react";
import { useNav } from "../../router";
import type { Meeting } from "../../types";
import type { MeetingState } from "./useMeeting";

/** «Volver con el agente»: back to the interview (the agent). */
export function ToAgentButton() {
  const { go } = useNav();
  return <button type="button" onClick={() => go({ name: "interview" })}>Volver con el agente</button>;
}

/** The card frame of every call screen. `.card` is clickable elsewhere (routes); here it is not. */
export function MeetCard({ kicker, children }: { kicker?: string; children: ReactNode }) {
  return (
    <div className="card meet">
      {kicker && <div className="k">{kicker}</div>}
      {children}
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
        <h3>No encuentro esta charla</h3>
        <p className="note">Puede que el enlace no sea tuyo o que la charla ya no exista.</p>
        <div className="btns"><ToAgentButton /></div>
      </MeetCard>
    );
  }
  return <>{children(state.meeting)}</>;
}

/** Accepted, no time yet (old meetingCard without `call`). */
export function NoTimeYet({ m }: { m: Meeting }) {
  return (
    <MeetCard kicker="Charla aceptada">
      <h3>{m.mentorName} ha aceptado hablar contigo</h3>
      <div className="k">Está eligiendo la hora. Te la enseñamos aquí.</div>
      <div className="btns"><ToAgentButton /></div>
    </MeetCard>
  );
}
