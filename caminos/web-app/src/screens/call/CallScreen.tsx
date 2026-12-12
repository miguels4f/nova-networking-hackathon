// Group "call": S1 call (old: meetingCard, showMeetings; web/index.html lines 522-551), with Mario's review
// (12 Dec): own screen, no interview greeting, no green «Llamada reservada.» banner, links as buttons,
// preparation and feedback on their own screens.
import { Shell } from "../../components/Shell";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { MeetCard, MeetingGate, NoTimeYet, ToAgentButton } from "./CallParts";
import { useMeeting } from "./useMeeting";

export function CallScreen({ requestId }: { requestId: string }) {
  const { back, go } = useNav();
  const { state, reload } = useMeeting(requestId);
  return (
    <Shell back={() => back({ name: "interview" })}>
      <div className="chat">
        <MeetingGate state={state} reload={reload}>
          {(m) => {
            const c = m.call;
            if (!c) return <NoTimeYet m={m} />;
            return (
              <MeetCard kicker="Charla reservada">
                <h3>{m.mentorName} ha aceptado hablar contigo</h3>
                <div>{whenText(c.when)} (30 min)</div>
                {m.mentorRole && <div className="k">{m.mentorRole}</div>}
                <div className="btns">
                  <button type="button" className="primary" onClick={() => go({ name: "prep", requestId })}>Preparar la llamada</button>
                  <a className="btn" href={c.jitsi} target="_blank" rel="noopener">Entrar a la llamada</a>
                  <a className="btn" href={c.calendar} target="_blank" rel="noopener">Añadir a Google Calendar</a>
                </div>
                {c.feedbackGiven
                  ? <p className="note">Gracias por contarnos qué tal fue.</p>
                  : <div className="btns"><button type="button" onClick={() => go({ name: "feedback", requestId })}>Ya hemos hablado</button></div>}
                <div className="btns"><ToAgentButton /></div>
              </MeetCard>
            );
          }}
        </MeetingGate>
      </div>
    </Shell>
  );
}
