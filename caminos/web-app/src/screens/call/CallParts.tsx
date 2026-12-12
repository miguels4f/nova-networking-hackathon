// Group "call": parts the call screens share (S1 call, S2 preparation, S3 feedback, live call).
// Style A (decision 670): no kicker line above the title («Charla reservada», «Después de la charla»…):
// the title already says it.
import type { ReactNode } from "react";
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
export function NoTimeYet({ m }: { m: Meeting }) {
  return (
    <MeetCard>
      <h2>{m.mentorName} ha aceptado hablar contigo</h2>
      <p className="note">Está eligiendo la hora. Te la enseñamos aquí.</p>
      <ToAgentButton />
    </MeetCard>
  );
}
