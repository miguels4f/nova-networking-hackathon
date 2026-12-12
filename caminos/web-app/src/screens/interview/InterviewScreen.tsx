// Group "interview": the interview by text and voice (docs/REACT_SCREENS.md, "Group interview").
// Old page: the main chat and its composer (web/index.html lines 130-154, 268-305, 403-472, 495-520).
// The state lives in interviewStore.ts so a live voice call survives a visit to /perfil.
// A booked call is one button to its own screen (S1), never a card in this chat.
import { useEffect } from "react";
import { Composer } from "../../components/Composer";
import { Msg } from "../../components/Msg";
import { Shell } from "../../components/Shell";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { useSession } from "../../session";
import type { Meeting } from "../../types";
import { again, answer, bind, end, ensureLoaded, mountInterview, routesNow, start, startVoice, useInterview } from "./interviewStore";

/** The call to show: the soonest booked call without feedback, else one still without a time, else the latest call. */
function pickMeeting(ms: Meeting[] | null): Meeting | null {
  if (!ms?.length) return null;
  const booked = ms.filter((m) => m.call).sort((a, b) => a.call!.when.localeCompare(b.call!.when));
  return booked.find((m) => !m.call!.feedbackGiven) ?? ms.find((m) => !m.call) ?? booked[booked.length - 1] ?? null;
}

export function InterviewScreen() {
  const session = useSession();
  const router = useNav();
  const st = useInterview();
  bind(session, router);
  useEffect(() => mountInterview(), []);
  useEffect(() => { ensureLoaded(session.sessionId); }, [session.sessionId]);

  const ready = st.sessionId === session.sessionId;
  const meeting = pickMeeting(session.meetings);
  const showStart = ready && st.loaded && !st.started && !st.finished;
  const showVoice = ready && session.voice && !st.started && !st.finished && !st.voiceLive;
  const disabled = !ready || !st.started || st.busy || st.finished || st.voiceLive;

  const actions = (
    <>
      {showStart && <button type="button" className="primary" onClick={start}>{st.returning ? "Seguir hablando" : "Empezar"}</button>}
      {showVoice && <button type="button" className="primary" title="Conversación por voz con ElevenLabs y Claude" onClick={() => void startVoice()}>🎙️ Hablar con el agente</button>}
      {(st.showRoutesNow || st.finished) && <button type="button" onClick={routesNow}>Ver mis caminos</button>}
      {st.showEnd && !st.finished && <button type="button" onClick={end}>Terminar y ver mis caminos</button>}
      {st.showAgain && !st.voiceLive && <button type="button" onClick={again}>Nueva conversación</button>}
    </>
  );

  return (
    <Shell>
      <div className="chat" aria-live="polite">
        {meeting && (
          <div className="controls" style={{ marginTop: 0 }}>
            <button type="button" className="primary" style={{ flex: 1 }} onClick={() => router.go({ name: "call", requestId: meeting.requestId })}>
              Tu charla con {meeting.mentorName} · {meeting.call ? whenText(meeting.call.when) : "está eligiendo la hora"}
            </button>
          </div>
        )}
        {ready && st.greeting && <Msg role="agent">{st.greeting}</Msg>}
        {ready && session.history.map((t, i) => <Msg key={i} role={t.role}>{t.text}</Msg>)}
        {ready && st.busy && !st.voiceLive && st.started && <Msg role="agent" typing>…</Msg>}
      </div>
      <Composer onSend={answer} disabled={disabled} note={st.note} actions={actions} />
    </Shell>
  );
}
