// Fetch client for the caminos server. Same storage keys as the old page (web/index.html):
// localStorage "caminos.auth" ({ token, account }) and "caminos.demoId"; sessionStorage "caminos.msg".
import type { Answer, Auth, CallJoin, Config, Draft, Intake, Meeting, Mentor, Prep, Reason, Route, SeekerInfo, Turn, TurnReply, VoiceStart, VoiceTurns, GuideTurn } from "./types";

export const store = {
  get: (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export const AUTH_KEY = "caminos.auth";
export const DEMO_KEY = "caminos.demoId";
export const MSG_KEY = "caminos.msg";

let auth: Auth | null = null;
try { auth = JSON.parse(store.get(AUTH_KEY) || "null"); } catch { auth = null; }

export const getAuth = () => auth;
export function setAuth(a: Auth | null) {
  auth = a;
  store.set(AUTH_KEY, a ? JSON.stringify(a) : null);
  if (a?.account.demo) store.set(DEMO_KEY, a.account.seekerId);
}

// Called on a 401 from any route but sign-in (session.tsx signs out with this message).
let onUnauthorized: (msg: string) => void = () => {};
export const setUnauthorizedHandler = (f: (msg: string) => void) => { onUnauthorized = f; };

export async function post<T>(url: string, data: unknown): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (auth) headers.authorization = "Bearer " + auth.token;
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith("/api/auth/")) {
    onUnauthorized("Tu sesión ha caducado. Vuelve a entrar.");
    throw new Error("sesión caducada");
  }
  if (!r.ok) throw new Error((j as { error?: string }).error || `HTTP ${r.status}`);
  return j as T;
}

/** The text the old page showed in its note line for any failed call. */
export const failText = (e: unknown) => "Algo ha fallado: " + (e as Error).message + ". Vuelve a intentarlo.";

// One helper per route. The seeker id is never sent: the server reads it from the token.
export const api = {
  config: async (): Promise<Config> => {
    try { return await (await fetch("/api/config")).json(); } catch { return { googleClientId: "" }; }
  },
  authGoogle: (credential: string) => post<Auth>("/api/auth/google", { credential }),
  authDemo: () => post<Auth>("/api/auth/demo", { demoId: store.get(DEMO_KEY) }),
  seeker: () => post<SeekerInfo>("/api/seeker", {}),
  turn: (sessionId: string, history: Turn[], end: boolean) => post<TurnReply>("/api/turn", { sessionId, history, end }),
  voiceStart: () => post<VoiceStart>("/api/voice/start", {}),
  voiceTurns: (sessionId: string, history: Turn[], end: boolean) => post<VoiceTurns>("/api/voice/turns", { sessionId, history, end }),
  caminos: (intake: Intake) => post<Route[]>("/api/caminos", { intake }),
  mentors: (intake: Intake, destination: string, bridge?: string) =>
    post<Mentor[]>("/api/mentors", { intake, destination, bridge, claude: true }),
  draft: (intake: Intake, destination: string, bridge: string | undefined, mentorId: string, reasons: Reason[]) =>
    post<Draft>("/api/draft", { intake, destination, bridge, mentorId, reasons }),
  ask: (question: string, history: GuideTurn[], intake: Intake | null, routes: Route[], sessionId: string) =>
    post<Answer>("/api/ask", {
      question,
      history: history.slice(-20),
      intake,
      routes: routes.map((it) => ({ destination: it.destination, paths: (it.paths || []).map((p) => ({ steps: p.steps })) })),
      sessionId,
    }),
  meetings: () => post<{ meetings: Meeting[] }>("/api/meetings", {}),
  /** The seeker approves one of the mentor's slots (main's flow): each side gets an email with the time and the link. */
  schedule: (requestId: string, when: string) =>
    post<{ ok: true; scheduledFor: string; meetingUrl: string } | { ok: false; reason: string }>("/api/schedule", { requestId, when }),
  prep: (requestId: string) => post<Prep>("/api/meetings/prep", { requestId }),
  feedback: (requestId: string, rating: number, learned: string, secondTalk: "yes" | "no") =>
    post<{ ok: true }>("/api/meetings/feedback", { requestId, rating, learned, secondTalk }),
  /** How to open the live call: a JaaS (8x8) token for this seeker only, or meet.jit.si without the keys (decision 683). */
  call: (requestId: string, name: string) => post<CallJoin>("/api/meetings/call", { requestId, name }),
};
