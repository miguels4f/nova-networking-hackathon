// Group "call": S3 feedback (old: the .fbForm in meetingCard and its submit handler; web/index.html lines 531-536, 560-570).
// Mario's review: the form is never on the call screen; it opens here, after the call.
import { useState, type FormEvent } from "react";
import { api, failText } from "../../api";
import { Shell } from "../../components/Shell";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { MeetCard, MeetingGate, NoTimeYet, ToAgentButton } from "./CallParts";
import { useMeeting } from "./useMeeting";

const THANKS = "Gracias por contarnos qué tal fue.";

/** The server's 400 codes (pool/src/meetings.ts) in Spanish. */
function errorText(e: unknown): string {
  switch ((e as Error).message) {
    case "too_early": return "La valoración se abre cuando termine la llamada. Vuelve después de hablar.";
    case "already_given": return "Ya nos contaste qué tal fue.";
    case "bad_feedback": return "Revisa el formulario: elige una nota del 1 al 5 y si quieres una segunda charla. Lo aprendido cabe en 200 caracteres.";
    case "no call booked for this request": return "No encuentro esta charla.";
    default: return failText(e);
  }
}

export function FeedbackScreen({ requestId }: { requestId: string }) {
  const { back } = useNav();
  const { state, reload, update, loading } = useMeeting(requestId);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const markGiven = () => update((m) => (m.call ? { ...m, call: { ...m.call, feedbackGiven: true } } : m));

  const submit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const d = new FormData(ev.currentTarget);
    const second = d.get("secondTalk") === "yes" ? "yes" : "no";
    setSending(true); setError("");
    api.feedback(requestId, Number(d.get("rating")), String(d.get("learned") || "").trim(), second)
      .then(markGiven)
      .catch((e) => {
        if ((e as Error).message === "already_given") markGiven();
        else setError(errorText(e));
      })
      .finally(() => setSending(false));
  };

  return (
    <Shell back={() => back({ name: "call", requestId })}>
      <div className="chat">
        <MeetingGate state={state} reload={reload}>
          {(m) => {
            const c = m.call;
            if (!c) return <NoTimeYet m={m} />;
            const head = (
              <>
                <h2>¿Qué tal con {m.mentorName}?</h2>
                <div className="k">{whenText(c.when)} · 30 minutos</div>
              </>
            );
            if (c.feedbackGiven) {
              return (
                <MeetCard>
                  {head}
                  <p className="note">{THANKS}</p>
                  <ToAgentButton />
                </MeetCard>
              );
            }
            if (!c.feedbackOpen) {
              return (
                <MeetCard>
                  {head}
                  <p>Podrás contarnos qué tal fue cuando termine la llamada. Vuelve aquí después de hablar.</p>
                  <div className="btns">
                    <button type="button" className="primary" disabled={loading} onClick={reload}>Comprobar otra vez</button>
                    <button type="button" onClick={() => back({ name: "call", requestId })}>Volver a la charla</button>
                  </div>
                </MeetCard>
              );
            }
            return (
              <MeetCard>
                {head}
                {/* Style A: the 1-5 rating and Sí/No are 44 px buttons (radios inside labels), not small radios. */}
                <form onSubmit={submit}>
                  <p><b>¿Qué tal fue? (1 a 5)</b></p>
                  <div className="rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n}><input type="radio" name="rating" value={n} required /><span>{n}</span></label>
                    ))}
                  </div>
                  <p><b>¿Qué has aprendido?</b> (una línea)</p>
                  <input type="text" name="learned" maxLength={200} />
                  <p><b>¿Quieres una segunda charla?</b></p>
                  <div className="choice">
                    <label><input type="radio" name="secondTalk" value="yes" required /><span>Sí</span></label>
                    <label><input type="radio" name="secondTalk" value="no" /><span>No</span></label>
                  </div>
                  {error && <p className="note">{error}</p>}
                  <div className="btns"><button className="primary" type="submit" disabled={sending}>Enviar</button></div>
                </form>
              </MeetCard>
            );
          }}
        </MeetingGate>
      </div>
    </Shell>
  );
}
