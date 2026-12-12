// Test mode: jump straight to any screen of the flow with sample data (both apps: the community Routes tab and the React web).
// Off unless TEST_MODE_KEY is set on the server. The page sends the key (from ?test=<key>); the server compares it
// timing-safe, then signs a NORMAL session (auth.ts issueSession) for a fresh test seeker "demo-test-<hex>", so every
// demo guard applies: its intro request never reaches the pool or an inbox, and its "mentor's yes" is simulated.
// The sample data is synthetic (an invented persona and a mentor from the synthetic kit). Pure functions; server.ts saves.
import crypto from "node:crypto";
import { storyOf } from "./discover";
import { emptyIntake, toSeeker, type Intake, type IntroRequest, type MeetingAnalysis, type SeekerFile } from "./interview";
import { demoSlots } from "./journey";
import { scoreMentor } from "./match";
import { whenText } from "./mailText";
import type { Mentor } from "./types";

/** A key shorter than this keeps test mode off: a short key could be guessed. */
export const MIN_KEY_LENGTH = 16;

/** The configured key, or "" (test mode off). */
export const testKey = (env: NodeJS.ProcessEnv = process.env): string => {
  const k = (env.TEST_MODE_KEY ?? "").trim();
  return k.length >= MIN_KEY_LENGTH ? k : "";
};

/** "off": no key on the server (the route answers 404); "bad": wrong key (403); "ok": sign in a test seeker. */
export function checkTestKey(given: unknown, key: string): "off" | "bad" | "ok" {
  if (!key) return "off";
  if (typeof given !== "string" || !given || given.length > 200) return "bad";
  // Hash both sides first: equal lengths for timingSafeEqual, and the time does not depend on where they differ.
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(key).digest();
  return crypto.timingSafeEqual(a, b) ? "ok" : "bad";
}

export const TEST_PREFIX = "demo-test-";
export const isTestSeeker = (id: string) => id.startsWith(TEST_PREFIX);
/** "demo-test-" + 24 hex characters: fits demoAccount's and validId's limits. */
export const newTestSeekerId = () => `${TEST_PREFIX}${crypto.randomBytes(12).toString("hex")}`;

/**
 * May this seeker's actions reach the pool (real mentors, real emails)? Never for a demo account, test seekers included:
 * their requests are rehearsals. server.ts asks this before every pool write or email.
 */
export const reachesPool = (seekerId: string) => !seekerId.startsWith("demo-");

/** How far along the journey the sample seeker is. */
export const STAGES = ["fresh", "profile", "accepted", "scheduled", "met", "analysis", "community"] as const;
export type Stage = (typeof STAGES)[number];
export const isStage = (s: unknown): s is Stage => typeof s === "string" && (STAGES as readonly string[]).includes(s);

/** The invented persona: a strategy consultant in Madrid who wants to move into technology. */
export function sampleIntake(): Intake {
  return {
    ...emptyIntake(),
    currentRole: "Consultor de estrategia",
    sector: "Consultoría",
    education: "Ingeniería industrial",
    city: "Madrid",
    likes: "Resolver problemas con datos y hablar con clientes",
    dislikes: "Informes que nadie usa y viajes cada semana",
    motivation: "Quiero construir producto en vez de recomendarlo",
    worries: "Que mi perfil parezca demasiado generalista para una empresa tecnológica",
    constraints: "Me quedo en Madrid y quiero mantener un sueldo parecido",
    destinationHint: "Tecnología",
    question: "¿Qué fue lo primero que aprendiste al pasar de consultoría a tecnología?",
    insights: ["Le motiva ver el impacto de su trabajo"],
  };
}

/**
 * The kit mentor the sample journey uses and the destination they stand for: one the real match (match.ts) pairs with the
 * sample persona, so the intro draft and the call screens work as for a real seeker. Technology first, else any match.
 */
export function sampleMatch(kit: Mentor[]): { mentor: Mentor; destination: string } {
  const seeker = toSeeker(sampleIntake());
  const matches = kit.flatMap((m) => {
    const destination = storyOf(m, seeker.origin)?.destination;
    return destination && scoreMentor(seeker, m, { destination }) ? [{ mentor: m, destination }] : [];
  });
  const pick = matches.find((x) => /tecnolog/i.test(x.destination)) ?? matches[0];
  if (!pick) throw new Error("no kit mentor matches the sample persona");
  return pick;
}
export const sampleMentor = (kit: Mentor[]) => sampleMatch(kit).mentor;

const SAMPLE_ANALYSIS = (targetRole: string): MeetingAnalysis => ({
  targetRole,
  match: { score: 4, verdict: "Buena elección: hizo el mismo salto desde consultoría.", held: [{ reason: "Empezó en consultoría", held: true, note: "Lo contó con detalle" }], learn: "" },
  advice: [{ text: "Empieza con un proyecto pequeño con datos reales.", from: "feedback", quote: "Empieza con un proyecto pequeño" }],
  nextSteps: ["Hacer un curso corto de Python", "Pedir una segunda charla en un mes"],
  secondChat: "Revisar juntos tu primer proyecto",
  post: "Acabo de tener mi primera charla con alguien que hizo el salto que quiero hacer.",
  by: "template",
});

/**
 * The seeker file for one stage. Every stage after "fresh" has a complete profile (the routes open); later stages add one
 * demo request with the sample mentor (poolRequestId "demo_<mentorId>", never a real pool row).
 */
export function seedFile(id: string, stage: Stage, mentor: Mentor, mentorFirstName: string, now = new Date(), destination = mentor.stages.at(-1)?.area || "Tecnología"): SeekerFile {
  const f: SeekerFile = { id, profile: emptyIntake(), sessions: [] };
  if (stage === "fresh") return f;
  const profile = sampleIntake();
  const at = now.toISOString();
  f.profile = profile;
  f.sessions = [{ id: crypto.randomUUID(), startedAt: at, updatedAt: at, turns: [{ role: "agent", text: "(test mode: sample interview)" }, { role: "seeker", text: profile.currentRole }], done: true, priorProfile: emptyIntake() }];
  if (stage === "profile") return f;

  const targetRole = mentor.stages.at(-1)?.title || "Product manager";
  const slots = demoSlots(now);
  const r: IntroRequest = {
    at,
    mentorId: mentor.id,
    firstName: mentorFirstName || "your mentor",
    destination,
    question: profile.question,
    subject: "Una charla sobre tu paso a tecnología",
    email: "(test mode: sample intro)",
    reasons: ["Empezó en consultoría, como tú"],
    via: "pool",
    poolRequestId: `demo_${mentor.id}`,
    status: "accepted",
    slots,
  };
  if (stage !== "accepted") {
    // A booked time in the past from "met" on, so the after-call steps are open; a future one for "scheduled".
    const when = stage === "scheduled" ? slots[0] : new Date(now.getTime() - 2 * 3600_000).toISOString();
    Object.assign(r, { status: "scheduled", slots: undefined, scheduledFor: when, slot: `${whenText(when)} (Madrid time)` });
  }
  if (stage === "met" || stage === "analysis" || stage === "community") {
    r.status = "met";
    r.meeting = { metAt: at, feedback: [] };
  }
  if (stage === "analysis" || stage === "community") {
    r.meeting = {
      metAt: at,
      feedback: [
        { role: "agent", text: `¿Qué tal fue tu charla con ${r.firstName}?` },
        { role: "seeker", text: "Muy bien. Me dijo que empiece con un proyecto pequeño con datos reales." },
      ],
      feedbackDone: true,
      analysis: SAMPLE_ANALYSIS(targetRole),
    };
  }
  f.requests = [r];
  if (stage === "community") {
    f.community = { name: targetRole, joinedAt: at };
    f.displayName = "Test";
    f.posts = [{ id: crypto.randomUUID(), at, kind: "progress", text: SAMPLE_ANALYSIS(targetRole).post }];
  }
  return f;
}

/** A test seeker's call in the shape of /api/meetings, from the file (no pool row). */
export type TestMeeting = {
  requestId: string;
  mentorName: string;
  mentorRole: string;
  slots: string[];
  call: null | { when: string; jitsi: string; calendar: string; feedbackOpen: boolean; feedbackGiven: boolean; prep: null };
};

/** The Jitsi room of a test call: random enough that two testers never meet, tagged so nobody takes it for a real call. */
export const testRoom = (requestId: string, seekerId: string) =>
  `RoutesTest${crypto.createHash("sha256").update(`${seekerId}:${requestId}`).digest("hex").slice(0, 16)}`;

export function testMeetings(
  f: SeekerFile,
  mentorRole: (mentorId: string) => string,
  links: (m: { scheduledFor: string; room: string }) => { jitsi: string; calendar: string },
): TestMeeting[] {
  return (f.requests ?? [])
    .filter((r) => r.via === "pool" && r.poolRequestId && ["accepted", "scheduled", "met"].includes(r.status ?? "sent"))
    .map((r) => {
      const requestId = r.poolRequestId!;
      const when = r.scheduledFor;
      return {
        requestId,
        mentorName: r.firstName,
        mentorRole: mentorRole(r.mentorId),
        slots: when ? [] : (r.slots ?? []),
        call: when
          ? { when, ...links({ scheduledFor: when, room: testRoom(requestId, f.id) }), feedbackOpen: true, feedbackGiven: r.status === "met", prep: null }
          : null,
      };
    });
}
