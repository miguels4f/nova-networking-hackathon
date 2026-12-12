// A small screen router on the History API (no router library). Each screen has a path, so the back
// button and a reload work; the server sends index.html for every path (src/server.ts).
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Screen =
  | { name: "interview" } //                                   /entrevista (the root "/" redirects to the community app)
  | { name: "profile" } //                                     /perfil
  | { name: "routes" } //                                      /caminos
  | { name: "mentors"; route: number } //                      /caminos/<route index>
  | { name: "draft"; route: number; mentorId: string } //      /caminos/<route index>/<mentorId>
  | { name: "ask"; question?: string } //                      /preguntar  (question is not in the path)
  | { name: "call"; requestId: string } //                     /charla/<requestId>          (S1)
  | { name: "prep"; requestId: string } //                     /charla/<requestId>/preparar (S2)
  | { name: "feedback"; requestId: string } //                 /charla/<requestId>/valoracion (S3)
  | { name: "live"; requestId: string }; //                    /charla/<requestId>/llamada (Jitsi inside Routes)

const enc = encodeURIComponent;

export function screenToPath(s: Screen): string {
  switch (s.name) {
    case "interview": return "/entrevista";
    case "profile": return "/perfil";
    case "routes": return "/caminos";
    case "mentors": return `/caminos/${s.route}`;
    case "draft": return `/caminos/${s.route}/${enc(s.mentorId)}`;
    case "ask": return "/preguntar";
    case "call": return `/charla/${enc(s.requestId)}`;
    case "prep": return `/charla/${enc(s.requestId)}/preparar`;
    case "feedback": return `/charla/${enc(s.requestId)}/valoracion`;
    case "live": return `/charla/${enc(s.requestId)}/llamada`;
  }
}

export function pathToScreen(pathname: string): Screen {
  let parts: string[];
  try { parts = pathname.split("/").filter(Boolean).map(decodeURIComponent); } catch { return { name: "interview" }; }
  const [a, b, c] = parts;
  if (a === "perfil") return { name: "profile" };
  if (a === "preguntar") return { name: "ask" };
  if (a === "caminos") {
    const route = Number(b);
    if (b === undefined || !Number.isInteger(route) || route < 0) return { name: "routes" };
    return c ? { name: "draft", route, mentorId: c } : { name: "mentors", route };
  }
  if (a === "charla" && b) {
    if (c === "preparar") return { name: "prep", requestId: b };
    if (c === "valoracion") return { name: "feedback", requestId: b };
    if (c === "llamada") return { name: "live", requestId: b };
    return { name: "call", requestId: b };
  }
  return { name: "interview" };
}

export type Router = {
  screen: Screen;
  /** Open a screen (new history entry). */
  go: (s: Screen) => void;
  /** Swap the current screen (no new history entry), e.g. a redirect when data is missing after a reload. */
  replace: (s: Screen) => void;
  /** Browser back; opens `fallback` (default: interview) when there is no earlier screen of this app. */
  back: (fallback?: Screen) => void;
};

export function useRouter(): Router {
  const [screen, setScreen] = useState<Screen>(() => history.state?.screen ?? pathToScreen(location.pathname));
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setScreen(e.state?.screen ?? pathToScreen(location.pathname));
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((s: Screen) => {
    history.pushState({ screen: s, depth: (history.state?.depth ?? 0) + 1 }, "", screenToPath(s));
    setScreen(s);
    scrollTo(0, 0);
  }, []);
  const replace = useCallback((s: Screen) => {
    history.replaceState({ screen: s, depth: history.state?.depth ?? 0 }, "", screenToPath(s));
    setScreen(s);
  }, []);
  const back = useCallback((fallback: Screen = { name: "interview" }) => {
    if ((history.state?.depth ?? 0) > 0) history.back();
    else replace(fallback);
  }, [replace]);
  return { screen, go, replace, back };
}

export const NavContext = createContext<Router | null>(null);
/** The router from App: `const { screen, go, back, replace } = useNav();` */
export function useNav(): Router {
  const r = useContext(NavContext);
  if (!r) throw new Error("useNav outside App");
  return r;
}
