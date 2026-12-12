// Group "routes": caminos (old: showCaminos; web/index.html lines 307-346).
// Loads /api/caminos once per profile (cached in session.routes). Tap a card: mentors; tap a job: the guide.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { Composer } from "../../components/Composer";
import { Msg } from "../../components/Msg";
import { Shell } from "../../components/Shell";
import { useNav } from "../../router";
import { useSession } from "../../session";
import { RouteCard, askAbout } from "./RouteCard";

const leadText = (n: number) => n
  ? `He encontrado ${n === 1 ? "un camino" : n + " caminos"} de gente que empezó donde estás tú. Pulsa uno y te digo con quién hablar; si un puesto no te suena, púlsalo.`
  : "Todavía no he encontrado a nadie que saliera de donde estás tú. Cuéntame más o pregúntame lo que quieras.";

export function RoutesScreen() {
  const { go, replace } = useNav();
  const { intake, routes, setRoutes } = useSession(); // «Nueva conversación» lives in the top-bar menu
  const [error, setError] = useState<string | null>(null);
  const [retryText, setRetryText] = useState(""); // the message that asked for the search again
  const loading = useRef(false);

  const load = useCallback(() => {
    if (!intake || loading.current) return;
    loading.current = true;
    setError(null);
    api.caminos(intake)
      .then((its) => setRoutes(its))
      .catch((e: Error) => setError(e.message))
      .finally(() => { loading.current = false; });
  }, [intake, setRoutes]);

  // After a reload the profile is gone: the interview loads it again (/api/seeker).
  useEffect(() => {
    if (!intake) { replace({ name: "interview" }); return; }
    if (routes === null && error === null) load();
  }, [intake, routes, error, load, replace]);

  if (!intake) return null;

  const waiting = routes === null && error === null;
  return (
    <Shell>
      <div className="chat">
        {waiting && <Msg role="agent" typing>Déjame buscar a gente que empezó donde estás tú…</Msg>}
        {/* No retry button (main 720ada2): the next message the seeker sends searches again. */}
        {retryText && <Msg role="seeker">{retryText}</Msg>}
        {error !== null && <Msg role="agent">No he podido buscar tus caminos ahora mismo ({error}). Escribe cualquier cosa y lo intento otra vez.</Msg>}
        {routes && <Msg role="agent">{leadText(routes.length)}</Msg>}
        {routes && routes.length > 0 && (
          <div className="rich">
            <div className="cards">
              {routes.map((it, i) => (
                <RouteCard key={it.destination + i} route={it} fromRole={intake.currentRole}
                  onOpen={() => go({ name: "mentors", route: i })}
                  onAsk={(job) => go({ name: "ask", question: askAbout(job) })} />
              ))}
            </div>
          </div>
        )}
      </div>
      <Composer
        placeholder="Pregúntame lo que quieras: qué es un puesto, cómo se llega…"
        onSend={(q) => { if (error !== null) { setRetryText(q); load(); } else go({ name: "ask", question: q }); }}
        actions={<button type="button" className="quiet" onClick={() => go({ name: "ask" })}>Pregúntame…</button>}
      />
    </Shell>
  );
}
