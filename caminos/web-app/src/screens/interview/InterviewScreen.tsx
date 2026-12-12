// Group "interview": the interview by text and voice (docs/REACT_SCREENS.md, "Group interview").
// The state lives in interviewStore.ts. Same behaviour as the Routes tab of the community app (main 720ada2):
// the agent opens the conversation, no buttons; the mic is the natural voice when the server has it.
// A booked call is one button to its own screen (S1), never a card in this chat.
import { useEffect } from "react";
import { Composer } from "../../components/Composer";
import { Msg } from "../../components/Msg";
import { Shell } from "../../components/Shell";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { useSession } from "../../session";
import type { Meeting } from "../../types";
import { answer, bind, ensureLoaded, mountInterview, toggleVoice, useInterview } from "./interviewStore";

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
  const disabled = !ready || !st.loaded || st.busy || st.finished;

  return (
    <Shell>
      <div className="chat" aria-live="polite">
        {meeting && (
          <div className="btns">
            <button type="button" className="primary" onClick={() => router.go({ name: "call", requestId: meeting.requestId })}>
              Tu charla con {meeting.mentorName} · {meeting.call ? whenText(meeting.call.when) : meeting.slots.length ? "elige la hora" : "aún sin hora"}
            </button>
          </div>
        )}
        {ready && session.history.map((t, i) => <Msg key={i} role={t.role}>{t.text}</Msg>)}
        {ready && st.busy && !st.voiceLive && <Msg role="agent" typing>{st.aside ?? "…"}</Msg>}
        {ready && !st.busy && st.aside && <Msg role="agent">{st.aside}</Msg>}
      </div>
      <Composer onSend={answer} disabled={disabled} note={st.note}
        voice={session.voice ? { live: st.voiceLive, mode: st.voiceMode, toggle: toggleVoice } : undefined} />
    </Shell>
  );
}
