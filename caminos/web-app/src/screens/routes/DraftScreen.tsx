// Group "routes": intro email draft (old: draftFor; web/index.html lines 378-401).
// Step 4 of IDEA.md: the agent writes to the mentor in the seeker's name. Only a draft: nothing is sent.
// The question box is the seeker's own words, carried as is; edits go to intake.question.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { Msg } from "../../components/Msg";
import { Shell } from "../../components/Shell";
import { useNav } from "../../router";
import { useSession } from "../../session";
import type { Draft } from "../../types";

export function DraftScreen({ route: i, mentorId }: { route: number; mentorId: string }) {
  const { replace, back } = useNav();
  const { intake, setIntake, routes, mentors } = useSession();
  const route = routes?.[i];
  const mentor = route ? mentors[route.destination]?.find((m) => m.id === mentorId) : undefined;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const key = `${i}/${mentorId}`;
  const loading = useRef<string | null>(null);
  const loaded = useRef<string | null>(null);
  // The latest profile, so typing in the box (which changes intake) never starts a new request.
  const intakeRef = useRef(intake);
  intakeRef.current = intake;

  const load = useCallback(() => {
    const it = intakeRef.current;
    if (!it || !route || !mentor || loading.current === key) return;
    loading.current = key;
    setError(null);
    setDraft(null);
    api.draft(it, route.destination, route.bridge?.title, mentor.id, mentor.reasons)
      .then((d) => { if (loading.current !== key) return; loaded.current = key; setDraft(d); setQuestion(d.question || ""); })
      .catch((e: Error) => { if (loading.current === key) setError(e.message); })
      .finally(() => { if (loading.current === key) loading.current = null; });
  }, [key, route, mentor]);

  // After a reload the routes and mentors are gone: go back to the mentors screen (it redirects further if needed).
  useEffect(() => {
    if (!intake || !route) { replace({ name: "routes" }); return; }
    if (!mentor) { replace({ name: "mentors", route: i }); return; }
    if (loaded.current !== key) load();
  }, [intake, route, mentor, i, key, load, replace]);

  if (!intake || !route || !mentor) return null;
  const to = draft?.to || "esta persona";

  return (
    <Shell back={() => back({ name: "mentors", route: i })}>
      <div className="chat">
        <Msg role="seeker">Quiero hablar con {mentor.firstName}.</Msg>
        {!draft && error === null && <Msg role="agent" typing>Preparo el email para {mentor.firstName}…</Msg>}
        {error !== null && (
          <>
            <Msg role="agent">No he podido preparar el email ahora mismo ({error}).</Msg>
            <div className="rich"><button type="button" onClick={load}>Reintentar</button></div>
          </>
        )}
        {draft && (
          <>
            <Msg role="agent">
              {draft.question
                ? `Este es el email que le escribiría a ${to}. Tu pregunta va tal cual la dijiste; puedes cambiarla aquí.`
                : `Este es el email que le escribiría a ${to}. Falta tu pregunta: escríbela con tus palabras, le llegará tal cual.`}
            </Msg>
            <div className="rich">
              <div className="draft">
                <div className="k">Borrador · no se envía todavía</div>
                <div className="subject"><span className="k">Asunto:</span> {draft.subject}</div>
                <div className="body">{draft.top}</div>
                <label className="k" htmlFor={`q-${mentor.id}`}>Su pregunta para ti, tal cual la escribió:</label>
                <textarea id={`q-${mentor.id}`} rows={3} maxLength={500} placeholder="¿Qué te gustaría preguntarle?"
                  value={question}
                  onChange={(e) => {
                    const q = e.target.value;
                    setQuestion(q);
                    const it = intakeRef.current;
                    if (it) { const next = { ...it, question: q }; intakeRef.current = next; setIntake(next); }
                  }} />
                <div className="body">{draft.bottom}</div>
                <button type="button" className="primary" disabled title="En esta demo no se envía nada">Enviar (aún no disponible)</button>
              </div>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
