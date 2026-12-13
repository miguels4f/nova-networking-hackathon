// Group "routes": mentors for one route (old: showMentors, mentorsFor; web/index.html lines 348-376).
// /api/mentors is asked once per destination and kept in session.mentors.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { Msg } from "../../components/Msg";
import { SearchShuffle } from "../../components/SearchShuffle";
import { Shell } from "../../components/Shell";
import { useNav } from "../../router";
import { useSession } from "../../session";

export function MentorsScreen({ route: i }: { route: number }) {
  const { go, replace, back } = useNav();
  const { intake, routes, mentors, setMentors } = useSession();
  const route = routes?.[i];
  const destination = route?.destination;
  const ms = destination !== undefined ? mentors[destination] : undefined;
  const [error, setError] = useState<string | null>(null);
  const loading = useRef<string | null>(null); // destination being fetched

  const load = useCallback(() => {
    if (!intake || !route || loading.current === route.destination) return;
    const dest = route.destination;
    loading.current = dest;
    setError(null);
    api.mentors(intake, dest, route.bridge?.title)
      .then((list) => setMentors(dest, list))
      .catch((e: Error) => setError(e.message))
      .finally(() => { if (loading.current === dest) loading.current = null; });
  }, [intake, route, setMentors]);

  // After a reload the routes are gone: the routes screen loads them again (or goes to the interview).
  useEffect(() => {
    if (!intake || !route) { replace({ name: "routes" }); return; }
    if (ms === undefined && error === null) load();
  }, [intake, route, ms, error, load, replace]);

  useEffect(() => { setError(null); }, [destination]);

  if (!intake || !route) return null;
  const dest = route.destination;

  return (
    <Shell back={() => back({ name: "routes" })}>
      <div className="chat">
        <Msg role="seeker">Me interesa {dest}. ¿Con quién puedo hablar?</Msg>
        {/* Full-screen search animation until /api/mentors answers (the answer replaces it at once). */}
        {ms === undefined && error === null && <SearchShuffle routes={[route, ...(routes ?? []).filter((r) => r !== route)]} />}
        {error !== null && (
          <>
            <Msg role="agent">No he podido buscar mentores ahora mismo ({error}).</Msg>
            <div className="rich"><button type="button" onClick={load}>Reintentar</button></div>
          </>
        )}
        {ms && (
          <Msg role="agent">
            {ms.length
              ? `Para llegar a ${dest}, estas personas hicieron un camino parecido al que buscas:`
              : `Ahora mismo no hay nadie disponible para hablar de ${dest}.`}
          </Msg>
        )}
        {ms && ms.length > 0 && (
          <div className="rich">
            {ms.map((m) => (
              <div className="mentor" key={m.id}>
                <div><b>{m.firstName}</b>{" "}
                  <span className="k">· llegó hace {m.yearsSinceArrival} años{m.now ? ` · hoy en ${m.now}` : ""}</span></div>
                <div className="path">{m.path.join(" → ")}</div>
                {/* Style A: at most two reasons, no profile-field tooltip (debug text). The draft still gets all of them. */}
                <ul className="reasons">
                  {m.reasons.slice(0, 2).map((r, k) => <li key={k}>{r.text}</li>)}
                </ul>
                <button type="button" className="ask-intro primary" onClick={() => go({ name: "draft", route: i, mentorId: m.id })}>
                  Pedirle una charla
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Shell>
  );
}
