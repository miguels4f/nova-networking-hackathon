// Who is signed in, and the seeker state that more than one screen needs. Lives above the router,
// so going from one screen to another (and back) keeps the interview, the routes and the guide.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MSG_KEY, getAuth, setAuth, setUnauthorizedHandler } from "./api";
import { screenToPath } from "./router";
import type { Auth, GuideTurn, Intake, Meeting, Mentor, Route, Turn } from "./types";

declare global {
  interface Window { google?: any } // Google Identity Services (entry screen)
}

export type Session = {
  auth: Auth | null;
  /** Store the session from /api/auth/google or /api/auth/demo. */
  signIn: (a: Auth) => void;
  /** Forget the token and reload to a clean entry screen; msg shows there in red. */
  signOut: (msg?: string) => void;
  /** «Modo demo · sin cuenta de Google» or «<first name> · <email>». */
  whoText: string;

  /** The seeker profile (from /api/seeker, /api/turn, /api/voice/turns); null before the first load. */
  intake: Intake | null;
  setIntake: (i: Intake | null) => void;
  /** The interview session: id and transcript (text or voice). */
  sessionId: string;
  history: Turn[];
  setHistory: (h: Turn[] | ((h: Turn[]) => Turn[])) => void;
  /** «Nueva conversación»: new id, empty transcript, routes and guide cleared. */
  newSession: () => void;
  /** Server has ElevenLabs voice (from /api/seeker). */
  voice: boolean;
  setVoice: (v: boolean) => void;

  /** Routes from /api/caminos (null = not loaded yet for this profile). */
  routes: Route[] | null;
  setRoutes: (r: Route[] | null) => void;
  /** Mentors from /api/mentors, per destination. */
  mentors: Record<string, Mentor[]>;
  setMentors: (destination: string, ms: Mentor[]) => void;
  /** The side guide (/api/ask) conversation. */
  guide: GuideTurn[];
  setGuide: (g: GuideTurn[] | ((g: GuideTurn[]) => GuideTurn[])) => void;

  /** Accepted requests and booked calls (/api/meetings); null = not loaded. */
  meetings: Meeting[] | null;
  setMeetings: (m: Meeting[] | null) => void;
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [auth, setAuthState] = useState<Auth | null>(() => (getAuth()?.token && getAuth()?.account ? getAuth() : null));
  const [intake, setIntake] = useState<Intake | null>(null);
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID());
  const [history, setHistory] = useState<Turn[]>([]);
  const [voice, setVoice] = useState(false);
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [mentors, setMentorsMap] = useState<Record<string, Mentor[]>>({});
  const [guide, setGuide] = useState<GuideTurn[]>([]);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);

  const signIn = useCallback((a: Auth) => { setAuth(a); setAuthState(a); }, []);
  const signOut = useCallback((msg?: string) => {
    setAuth(null);
    try { if (msg) sessionStorage.setItem(MSG_KEY, msg); else sessionStorage.removeItem(MSG_KEY); } catch { /* ignore */ }
    window.google?.accounts?.id?.disableAutoSelect();
    location.replace(screenToPath({ name: "interview" })); // not "/": the root redirects to the community app
  }, []);
  useEffect(() => setUnauthorizedHandler(signOut), [signOut]);

  const newSession = useCallback(() => {
    setSessionId(crypto.randomUUID()); setHistory([]); setRoutes(null); setMentorsMap({}); setGuide([]);
  }, []);
  const setMentors = useCallback((d: string, ms: Mentor[]) => setMentorsMap((m) => ({ ...m, [d]: ms })), []);

  const whoText = !auth ? "" : auth.account.demo
    ? "Modo demo · sin cuenta de Google"
    : `${(auth.account.name || auth.account.email || "").split(" ")[0]} · ${auth.account.email}`;

  const value = useMemo<Session>(() => ({
    auth, signIn, signOut, whoText, intake, setIntake, sessionId, history, setHistory, newSession, voice, setVoice,
    routes, setRoutes, mentors, setMentors, guide, setGuide, meetings, setMeetings,
  }), [auth, signIn, signOut, whoText, intake, sessionId, history, newSession, voice, routes, mentors, setMentors, guide, meetings]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
