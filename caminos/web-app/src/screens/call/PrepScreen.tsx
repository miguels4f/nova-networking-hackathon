// Group "call": S2 preparation (old: prepHtml and the .prepBtn handler; web/index.html lines 524-527, 552-559).
// Mario's review: own screen with «Volver» to the call; no grey «Plantilla del agente…» / «Escrito por el agente…» line.
import { useEffect, useRef, useState } from "react";
import { api, failText } from "../../api";
import { Shell } from "../../components/Shell";
import { useNav } from "../../router";
import type { Prep } from "../../types";
import { MeetCard, MeetingGate, NoTimeYet } from "./CallParts";
import { useMeeting } from "./useMeeting";

export function PrepScreen({ requestId }: { requestId: string }) {
  const { back } = useNav();
  const { state, reload, update } = useMeeting(requestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asked = useRef(false);

  const call = state.status === "ok" ? state.meeting.call : null;
  const needPrep = !!call && !call.prep;

  const loadPrep = () => {
    setBusy(true); setError("");
    api.prep(requestId)
      .then((p: Prep) => update((m) => (m.call ? { ...m, call: { ...m.call, prep: p } } : m)))
      .catch((e) => setError(failText(e)))
      .finally(() => setBusy(false));
  };
  // Ask the agent once when the screen opens and the brief is not stored yet.
  useEffect(() => {
    if (needPrep && !asked.current) { asked.current = true; loadPrep(); }
  }, [needPrep]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Shell back={() => back({ name: "call", requestId })}>
      <div className="chat">
        <MeetingGate state={state} reload={reload}>
          {(m) => {
            const c = m.call;
            if (!c) return <NoTimeYet m={m} />;
            return (
              <MeetCard kicker={`Tu charla con ${m.mentorName}`}>
                <h3>Preparar la llamada</h3>
                {c.prep ? (
                  <div className="prep">
                    <b>Qué contar de ti</b>{c.prep.about}
                    <b>3 preguntas</b>
                    <ol>{c.prep.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
                  </div>
                ) : busy ? (
                  <p className="note">El agente prepara tu llamada…</p>
                ) : error ? (
                  <>
                    <p className="note">{error}</p>
                    <div className="btns"><button type="button" className="primary" onClick={loadPrep}>Reintentar</button></div>
                  </>
                ) : (
                  <p className="note">El agente prepara tu llamada…</p>
                )}
              </MeetCard>
            );
          }}
        </MeetingGate>
      </div>
    </Shell>
  );
}
