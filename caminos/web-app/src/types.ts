// JSON shapes of the server routes (caminos/src/server.ts). Kept by hand: the server is not imported here.

export type Rated = { key: string; score: -2 | -1 | 1 | 2; evidence: string };
export type WorkStyle = { drivers: Rated[]; disciplines: Rated[] };

/** The seeker profile built by the interview (caminos/src/interview.ts Intake). */
export type Intake = {
  currentRole?: string;
  sector?: string;
  education?: string;
  city?: string;
  likes?: string;
  dislikes?: string;
  motivation?: string;
  worries?: string;
  avoidSectors?: string[];
  constraints?: string;
  destinationHint?: string;
  question?: string;
  insights?: string[];
  workStyle?: WorkStyle;
};

export type Turn = { role: "agent" | "seeker"; text: string };
export type GuideTurn = { role: "user" | "guide"; text: string };

export type Account = { seekerId: string; name: string; email: string; demo: boolean };
export type Auth = { token: string; account: Account };

export type Config = { googleClientId: string };

/** POST /api/seeker */
export type SeekerInfo = {
  voice: boolean;
  profile: Intake;
  /** The agent has the whole profile: only then the routes open. */
  complete: boolean;
  sessions: { id: string; startedAt: string; turns: number; done: boolean }[];
};

/** POST /api/turn */
export type TurnReply = { reply: string; done: boolean; intake: Intake; mode: "claude" | "script"; session: number; complete: boolean };

/** POST /api/voice/start */
export type VoiceStart = { ready: false } | { ready: true; signedUrl: string; dynamicVariables: Record<string, string | number | boolean> };
/** POST /api/voice/turns */
export type VoiceTurns = { intake: Intake; mode: string; complete: boolean };

/** One person's path inside a route (POST /api/caminos). */
export type RoutePath = {
  firstName?: string;
  start: string; // "mismo puesto que tú", "también …", "mismo sector, otro puesto", "mismos estudios"
  steps: string[];
  yearsToMove: number;
  yearsSinceArrival: number;
  companyKind?: string;
  fit: number;
};

/** One destination (POST /api/caminos returns Route[]). */
export type Route = {
  destination: string;
  count: number;
  base: number;
  bridge: { title: string; count: number } | null;
  directJumps: number;
  medianYearsToMove: number;
  recentCount: number;
  currentTitles: string[];
  companyKinds: string[];
  fit: { score: number; why: string[] } | null;
  paths: RoutePath[];
};

export type Reason = { text: string; field: string; value: string };

/** POST /api/mentors returns Mentor[]. */
export type Mentor = {
  id: string;
  firstName: string;
  path: string[];
  now?: string;
  yearsSinceArrival: number;
  reasons: Reason[];
  rankedBy: string;
};

/** POST /api/draft */
export type Draft = { to: string; subject: string; top: string; question: string; bottom: string; by: "claude" | "template" };

/** POST /api/ask */
export type Answer = { answer: string; mode: string };

export type Prep = { about: string; questions: string[]; by: "claude" | "template" };

/** POST /api/meetings/call: how to open the live call (pool/src/jaas.ts). `jwt` is null on meet.jit.si. */
export type CallJoin = { domain: string; script: string; roomName: string; jwt: string | null };

/** POST /api/meetings: accepted requests only (declines never reach the seeker). */
export type Meeting = {
  requestId: string;
  mentorName: string;
  mentorRole: string;
  /** The times the mentor offered when accepting; the seeker approves one (POST /api/schedule). Empty once booked. */
  slots: string[];
  call: null | {
    when: string; // ISO time
    jitsi: string;
    calendar: string;
    feedbackOpen: boolean;
    feedbackGiven: boolean;
    prep: Prep | null;
  };
};
