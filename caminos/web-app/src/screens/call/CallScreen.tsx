// Group "call": S1 call (old: meetingCard, showMeetings; web/index.html lines 522-551), with Mario's review
// (12 Dec): own screen, no interview greeting, no green «Llamada reservada.» banner, links as buttons,
// preparation and feedback on their own screens. Style A (decision 670): no «Charla reservada» kicker;
// title, big time, three buttons in one column.
import { Shell } from "../../components/Shell";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { MeetCard, MeetingGate, NoTimeYet, ToAgentButton, When } from "./CallParts";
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
              <MeetCard>
                <h2>{m.mentorName} ha aceptado hablar contigo</h2>
                <When when={whenText(c.when)} role={m.mentorRole} />
                <div className="btns">
                  <button type="button" className="primary" onClick={() => go({ name: "prep", requestId })}>Preparar la llamada</button>
                  {/* Decision 672: the call opens inside Routes, on its own screen. */}
                  <button type="button" onClick={() => go({ name: "live", requestId })}>Entrar a la llamada</button>
                  <a className="btn" href={c.calendar} target="_blank" rel="noopener">Añadir a Google Calendar</a>
                </div>
                <p className="note">La llamada es en Jitsi: sin cuenta y sin instalar nada.</p>
                <div className="next">
                  {c.feedbackGiven
                    ? <p className="note">Gracias por contarnos qué tal fue.</p>
                    : <>
                        <p className="note">Después de la charla, cuéntanos qué tal. Son tres preguntas.</p>
                        <div className="btns"><button type="button" onClick={() => go({ name: "feedback", requestId })}>Ya hemos hablado</button></div>
                      </>}
                  <ToAgentButton />
                </div>
              </MeetCard>
            );
          }}
        </MeetingGate>
      </div>
    </Shell>
  );
}
