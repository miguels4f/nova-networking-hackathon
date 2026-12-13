import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Seeker } from "./types";
import { dice, normalize } from "./text";
import { emptyWorkStyle, mergeWorkStyle, workStyleFromTalk, type WorkStyle } from "./workstyle";

// Part 1 of docs/IDEA.md, "Entrada y entrevista". A warm, unhurried conversation (Claude leads it,
// see claude.ts) that ends in a profile. A person can come back for more interviews: every session
// is kept, and each one starts from the profile the earlier ones built and revises it.
// This file holds the profile shape, the storage, the fixed script used when Claude is
// unavailable, and the mapping from profile to Seeker.

export type Intake = {
  currentRole: string; // job today, or "student of X"
  sector: string; // one of the pool's sectors, "" if unknown
  education: string;
  city: string;
  likes: string; // what they enjoy or want more of
  dislikes: string; // what they don't like about their situation today
  motivation: string; // why they want to change, in their terms
  worries: string; // what holds them back or scares them about the move
  avoidSectors: string[]; // sectors from the pool they don't want
  constraints: string; // time, salary, city, anything that limits the move
  destinationHint: string; // a sector or job title they lean to, "" if none
  question: string; // the question they want to ask someone who made the move, their words
  insights: string[]; // short things they said that matter: values, turning points, what lights them up
  workStyle: WorkStyle; // "personalidad laboral": drivers and disciplines that energise or drain them
};

export type Turn = { role: "agent" | "seeker"; text: string };

export type Session = {
  id: string;
  startedAt: string;
  updatedAt: string;
  turns: Turn[];
  done: boolean;
  priorProfile: Intake; // the profile when this session started
};

/** The Google account's address, first name and (optional) profile picture URL: kept to email the seeker the call's date and to show
 *  the mentor who is asking. It never goes to Claude. Demo accounts have none. */
export type Contact = { email: string; firstName: string; picture?: string };

/** Everything we keep about one seeker: their sessions and the profile they add up to, plus `contact` (see Contact) and the journey. */
export type SeekerFile = {
  journals?: Record<string, import("./journal").JournalEntry[]>;
  callMessages?: Record<string, import("./journal").CallMessage[]>;
  id: string;
  profile: Intake;
  sessions: Session[];
  asides?: Aside[];
  contact?: Contact;
  requests?: IntroRequest[];
  displayName?: string; // first name shown on community posts
  community?: { name: string; joinedAt: string }; // see journey.ts
  posts?: Post[];
  notificationsRead?: string[]; // ids of the Routes notifications the seeker has seen (journey.ts notificationsView)
  joinAnswered?: (string | JoinAnswer)[]; // the seeker's answers to "did the mentor join?" (journey.ts); a plain request id (older files) is a "yes"
  /** Standalone mentor interview conducted directly in the community phone UI (when no pool token is attached). */
  standaloneMentor?: MentorSide & {
    name?: string;
    seekerName?: string;
    seekerStartsAs?: string;
    seekerGoal?: string;
    seekerQuestion?: string;
  };
};

/**
 * A chat the seeker asked the agent to request (docs/IDEA.md, step 4), and what happened next (journey.ts). One per mentor.
 * - via "pool": the request is a pool_request row (pool caps, 30-day pair rule) and the mentor got the intro email; the
 *   mentor answers only on the pool's pages. Its state comes from the pool (syncFromPool): sent -> accepted (the mentor's
 *   slots) -> scheduled (the slot the seeker approved, the meeting link) -> met -> feedback and analysis. A decline or an
 *   expiry is never copied here: the record just stays "sent".
 * - no via (DEPRECATED legacy, the old request shape): saved here only, nothing sent; the mentor answered on
 *   caminos/web/mentor.html: sent -> accepted (with a slot) -> met, or declined / optout, which the seeker never sees.
 */
export type IntroRequest = {
  at: string;
  mentorId: string;
  firstName: string;
  destination: string;
  bridge?: string;
  question: string;
  subject: string;
  email: string;
  reasons?: string[]; // why the agent matched them: checked against the meeting later
  status?: RequestStatus; // missing = "sent" (requests saved before statuses existed)
  slot?: string; // legacy: the time the mentor picked; pool: the approved slot, as text
  answeredAt?: string;
  swapped?: boolean; // legacy field, no longer set: the agent never swaps in another mentor
  meeting?: Meeting;
  via?: "pool";
  poolRequestId?: string; // the pool_request id; missing for a pool request that was a dry run (kit mentor, no database)
  slots?: string[]; // pool: the slots the mentor offered (ISO), while the seeker has not approved one
  scheduledFor?: string; // pool: the approved slot (ISO)
  meetingUrl?: string; // pool: the meeting page (/reunion/<token>)
  cancelledBy?: "mentor" | "seeker"; // pool: who cancelled the booked call (status "cancelled")
  // pool: when things happened, copied by syncFromPool for the notifications (answeredAt, above, is a date for a pool request; these are ISO instants)
  scheduledAt?: string;
  cancelledAt?: string;
  mentorConfirmedAt?: string; // the mentor pressed "I'll be there" the day before
  mentorSide?: MentorSide; // the mentor's own conversations with the agent (mentor room: /mentor-room/<token>)
  shared?: boolean; // the seeker chose to show the mentor how it went (next steps and advice), after the analysis
};
/** The mentor's side of one request: an interview about their path (any time after accepting) and their feedback after the call. */
export type MentorSide = { interview: Turn[]; interviewDone?: boolean; feedback: Turn[]; feedbackDone?: boolean; card?: MentorCard };
/** What the agent concludes from the mentor's two conversations: their profile card for this chat. */
export type MentorCard = {
  path: string; // their move, in one sentence
  turningPoints: string[]; // what made the move work (max 4)
  helpsWith: string[]; // what they can help people with (max 4)
  adviceStyle: string; // how they like to help, one sentence
  aboutTheChat: string; // how the chat went for them; "" before their feedback
  seekerReady: string; // what they think the person needs next; "" before their feedback
  meetAgain: "yes" | "maybe" | "no" | "";
  by: "claude" | "template";
};
/** The seeker's answer to "did the mentor join?" for one pool request: what they said and when (a "no" can be taken back for 24 hours). */
export type JoinAnswer = { requestId: string; joined: boolean; at: string };
export type RequestStatus = "sent" | "accepted" | "scheduled" | "declined" | "optout" | "met" | "cancelled";
/** What the seeker may see of a request's status: never a decline or an opt-out. A cancelled call is shown (the seeker must learn of it). */
export type SeekerStatus = "sent" | "accepted" | "scheduled" | "met" | "cancelled";
export type Meeting = { metAt: string; feedback: Turn[]; feedbackDone?: boolean; transcript?: string; analysis?: MeetingAnalysis };
export type MeetingAnalysis = {
  targetRole: string; // what the seeker wants to become: names the community
  match: { score: number; verdict: string; held: { reason: string; held: boolean; note: string }[]; learn: string };
  advice: { text: string; from: "transcript" | "feedback"; quote: string }[];
  nextSteps: string[];
  secondChat: string;
  post: string; // draft community post, the seeker edits it before publishing
  by: "claude" | "template";
};
export type Post = { id: string; at: string; kind: "tip" | "progress"; text: string };

/** Open legacy requests a seeker can have at once (IDEA.md: limits per seeker). Pool requests follow the pool's caps instead. */
export const MAX_REQUESTS = 5;

/** The stored status, declines included: for the server's own checks only, never for the seeker. */
export const rawStatus = (r: IntroRequest): RequestStatus => r.status ?? "sent";

/** The status the seeker may see: a declined or opted-out request looks like one still waiting (docs/IDEA.md, Reglas: double opt-in). */
export const statusOf = (r: IntroRequest): SeekerStatus => {
  const s = rawStatus(r);
  return s === "declined" || s === "optout" ? "sent" : s;
};

/**
 * Saves a request on the seeker's file. Throws RangeError when the seeker already has an answered request (accepted,
 * scheduled, met; for legacy also declined or opted out) with this mentor, or (legacy only) MAX_REQUESTS open ones.
 * A pool request has no open cap here: the pool's caps and pair rule decide, and a pool record the mentor never
 * accepted stays "sent", so it never blocks a new request the pool allows.
 */
export function recordRequest(f: SeekerFile, r: Omit<IntroRequest, "at">): SeekerFile {
  const old = (f.requests ?? []).find((x) => x.mentorId === r.mentorId);
  if (old && rawStatus(old) !== "sent") throw new RangeError("you already asked this person");
  const others = (f.requests ?? []).filter((x) => x.mentorId !== r.mentorId);
  if (r.via !== "pool" && others.filter((x) => x.via !== "pool" && rawStatus(x) === "sent").length >= MAX_REQUESTS) throw new RangeError(`at most ${MAX_REQUESTS} open requests`);
  return { ...f, requests: [...others, { ...r, status: "sent", at: new Date().toISOString() }] };
}

/**
 * A question asked in the side panel. The side panel and the interview are the same agent: each
 * sees what was said in the other (the interview prompt gets the asides, the side panel gets the
 * interview), so the person never has to repeat themselves.
 */
export type Aside = { at: string; sessionId: string; q: string; a: string };

export function recordAside(f: SeekerFile, sessionId: string, q: string, a: string): SeekerFile {
  const asides = [...(f.asides ?? []), { at: new Date().toISOString(), sessionId, q, a }].slice(-30);
  return { ...f, asides };
}

/** The side-panel exchanges, as lines for a prompt (most recent last). */
export function asidesText(f: SeekerFile, max = 10): string {
  return (f.asides ?? [])
    .slice(-max)
    .map((x) => `- They asked: «${x.q}». You answered: «${x.a}»`)
    .join("\n");
}

export const emptyIntake = (): Intake => ({
  currentRole: "", sector: "", education: "", city: "", likes: "", dislikes: "", motivation: "", worries: "",
  avoidSectors: [], constraints: "", destinationHint: "", question: "", insights: [],
  workStyle: emptyWorkStyle(),
});

// ---------------------------------------------------------------------------------------------
// Storage: one JSON file per seeker in data/interviews (git-ignored: these are personal answers).

const here = path.dirname(fileURLToPath(import.meta.url));
const STORE = () => process.env.INTERVIEW_DIR ?? path.resolve(here, "../../data/interviews");

export const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9-]{8,64}$/.test(id);

export function loadSeeker(id: string): SeekerFile {
  if (!validId(id)) throw new Error("invalid seeker id");
  const file = path.join(STORE(), `${id}.json`);
  if (!fs.existsSync(file)) return { id, profile: emptyIntake(), sessions: [] };
  const f = JSON.parse(fs.readFileSync(file, "utf8")) as SeekerFile;
  return { ...f, profile: { ...emptyIntake(), ...f.profile } };
}

export function saveSeeker(f: SeekerFile) {
  if (!validId(f.id)) throw new Error("invalid seeker id");
  fs.mkdirSync(STORE(), { recursive: true });
  fs.writeFileSync(path.join(STORE(), `${f.id}.json`), JSON.stringify(f, null, 2));
}

/** Store this session's turns and the profile as revised by it. */
export function recordTurn(
  f: SeekerFile, sessionId: string, turns: Turn[], profile: Intake, done: boolean, priorProfile: Intake,
): SeekerFile {
  const now = new Date().toISOString();
  const sessions = [...f.sessions];
  const i = sessions.findIndex((s) => s.id === sessionId);
  const s: Session = { id: sessionId, startedAt: i >= 0 ? sessions[i].startedAt : now, updatedAt: now, turns, done, priorProfile };
  if (i >= 0) sessions[i] = s;
  else sessions.push(s);
  return { ...f, profile, sessions };
}

/**
 * The profile after a turn: new answers win, a field left empty keeps what earlier sessions said.
 * Sectors to avoid are replaced when the turn names any (people change their mind); insights add
 * up, keeping the latest 8.
 */
export function mergeProfile(prior: Intake, next: Partial<Intake>): Intake {
  const out = { ...prior };
  for (const k of Object.keys(next) as (keyof Intake)[]) {
    const v = next[k];
    if (k === "workStyle") out.workStyle = mergeWorkStyle(prior.workStyle ?? emptyWorkStyle(), (v as WorkStyle) ?? emptyWorkStyle());
    else if (k === "insights") out.insights = [...new Set([...prior.insights, ...((v as string[]) ?? [])])].slice(-8);
    else if (Array.isArray(v)) { if (v.length) (out[k] as string[]) = v; }
    else if (typeof v === "string" && v) (out[k] as string) = v;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Fixed script, used only when Claude is unavailable. One question per field.

export const SCRIPT: { field: keyof Intake; ask: string }[] = [
  { field: "currentRole", ask: "Hi, I'm Routes. I'm here to listen and help you think through what comes next. To start, tell me a bit about yourself: who you are, what you do and how you got here." },
  { field: "dislikes", ask: "What is it that you do not like about your situation right now?" },
  { field: "motivation", ask: "And what would you like to change?" },
  { field: "education", ask: "What did you study?" },
  { field: "city", ask: "Which city do you live in?" },
  { field: "likes", ask: "Think about your day to day: what gives you energy? For example dealing with people, solving hard problems, building things, helping someone, creating, organising or analysing numbers." },
  { field: "worries", ask: "What holds you back or worries you most about the change?" },
  { field: "avoidSectors", ask: "Is there any sector you do not want to go into?" },
  { field: "constraints", ask: "Do you have any limits? For example time to train, a minimum salary or not moving." },
  { field: "destinationHint", ask: "Do you already have a job or a sector in mind? If not, that is fine." },
  { field: "question", ask: "Last one: if you could ask someone who already made your change one question, what would it be?" },
];
/** What the agent must know before the person can do anything else (see routes, ask a mentor).
 *  Where they lean and sectors to avoid may stay empty: "if not, that is fine". */
export const REQUIRED: (keyof Intake)[] = ["currentRole", "dislikes", "motivation", "education", "city", "likes", "worries", "constraints", "question"];
export const missingFields = (i: Intake): (keyof Intake)[] => REQUIRED.filter((k) => !String(i[k] ?? "").trim());
/** The fixed script's question for one field. */
export function questionFor(field: keyof Intake): string | null {
  const step = SCRIPT.find((s) => s.field === field);
  return step ? step.ask.replace(/^Hi, I'm Routes\.[^.]*\. To start, /, "") : null;
}
/** The next question for the first missing field. */
export const askForMissing = (i: Intake): string | null => (missingFields(i).length ? questionFor(missingFields(i)[0]) : null);
/** The interview never runs past this many answers: then whatever is still missing passes as
 *  "(no answer)" and the routes open (the demo must not drag on; the prompt aims for about 6). */
export const MAX_ANSWERS = 8;
/** A voice call that ended after this many answers was a whole interview: the spoken assistant says goodbye when it
 *  has what it needs (about 6 questions), so what the profile still lacks then is ours to live with, not a reason to
 *  send the person back to the microphone. A call hung up before that stays unfinished. */
export const ENDED_CALL_ANSWERS = 5;
/** A field the gate already asked for twice in this conversation is let through as "(no answer)",
 *  so nobody gets stuck when the model cannot fill it ("I don't know"); after MAX_ANSWERS answers,
 *  every missing field is, and so it is when a voice call ended (ended) after ENDED_CALL_ANSWERS. */
export function settleAskedTwice(i: Intake, history: Turn[], ended = false): Intake {
  const out = { ...i };
  const answers = history.filter((t) => t.role === "seeker").length;
  const long = answers >= MAX_ANSWERS || (ended && answers >= ENDED_CALL_ANSWERS);
  for (const k of missingFields(i)) {
    const q = questionFor(k);
    if (long || (q && history.filter((t) => t.role === "agent" && t.text.includes(q)).length >= 2)) (out[k] as string) = "(no answer)";
  }
  return out;
}
/** The goodbye when the profile is complete but the model asked one more thing: keep its first
 *  sentence when that sentence reflects back what the person said (not a question), then move on. */
export function wrapUp(reply: string): string {
  const first = reply.trim().split(/(?<=[.!?])\s+/)[0] ?? "";
  const keep = first && !first.endsWith("?") && first.length <= 220 ? first + " " : "";
  return keep + "That's all I need. Let me look for people who started where you are.";
}
export const SCRIPT_DONE = "Thank you. I have what I need: I will show you the paths of people who left where you are now.";

// Words people say -> the kit's sector names. Only used by the fixed script.
const SECTOR_WORDS: Record<string, string[]> = {
  "Finanzas y seguros": ["banking", "bank", "insurance", "finance", "accountant", "banca", "banco", "seguros", "finanzas", "inversion", "contable"],
  "Salud": ["nurse", "doctor", "medical", "hospital", "pharmac", "health", "enfermer", "medic", "hospital", "farmac", "sanidad", "clinica", "salud"],
  "Tecnología": ["tech", "developer", "programm", "data", "software", "tecnolog", "programa", "desarroll", "datos", "informatic", "startup"],
  "Educación": ["teacher", "school", "teaching", "education", "profesor", "maestr", "docente", "colegio", "educacion", "ensenanza"],
  "Hostelería, turismo y ocio": ["hospitality", "tourism", "waiter", "chef", "restaurant", "hotel", "restaura", "turismo", "hosteleria", "camarer", "cocin"],
  "Derecho y consultoría": ["lawyer", "consult", "legal", "abogad", "derecho", "legal", "consultor", "juridic"],
  "Marketing y RR. HH.": ["human resources", "recruit", "communication", "marketing", "recursos humanos", "rrhh", "seleccion", "comunicacion"],
  "Retail y moda": ["shop", "fashion", "sales assistant", "tienda", "retail", "moda", "dependient", "comercio"],
  "Construcción e inmobiliaria": ["architect", "construction", "real estate", "arquitect", "construccion", "obra", "inmobiliari"],
  "Industria y energía": ["manufactur", "factory", "energy", "engineer", "industria", "fabrica", "energia", "ingenier", "planta"],
  "Sector público y tercer sector": ["civil servant", "public sector", "ngo", "council", "funcionari", "ayuntamiento", "ong", "administracion publica", "publico"],
  "Cultura, medios y diseño": ["design", "journalis", "media", "culture", "disen", "periodis", "cultura", "medios", "audiovisual", "editorial"],
  "Ciencia e investigación": ["research", "laboratory", "science", "scientist", "investiga", "laboratorio", "ciencia", "biolog", "quimic"],
  "Logística": ["logistic", "warehouse", "transport", "logistic", "almacen", "transporte", "reparto"],
  "Agroalimentación": ["agricultur", "food", "farm", "agricult", "aliment", "agro", "campo"],
};

/** Sectors named in a free answer, limited to the ones the pool has. */
export function sectorsIn(text: string, sectors: string[]): string[] {
  const t = normalize(text);
  return sectors.filter(
    (s) => (SECTOR_WORDS[s] ?? []).some((w) => t.includes(w)) || (t.length > 3 && dice(text, s) >= 0.5),
  );
}

/**
 * Fixed-script turn: store the answers, ask the next question. A returning seeker only gets the
 * questions whose field is still empty. `wantsToEnd` closes the session at once.
 */
export function scriptTurn(
  history: Turn[],
  sectors: string[],
  prior: Intake = emptyIntake(),
  wantsToEnd = false,
): { reply: string; done: boolean; intake: Intake } {
  const steps = SCRIPT.filter((s) => {
    const v = prior[s.field];
    return Array.isArray(v) ? v.length === 0 : !v;
  });
  // Nothing missing: one open question about what changed, kept as an insight.
  if (steps.length === 0) steps.push({ field: "insights", ask: "Hi again. What has changed, or what have you been thinking, since last time?" });
  const fresh = emptyIntake();
  const answers = history.filter((t) => t.role === "seeker").map((t) => t.text.trim());
  answers.forEach((a, i) => {
    const step = steps[i];
    if (!step) return;
    if (step.field === "avoidSectors") fresh.avoidSectors = sectorsIn(a, sectors);
    else if (step.field === "insights") fresh.insights = [a];
    else (fresh[step.field] as string) = a;
  });
  fresh.workStyle = workStyleFromTalk(fresh.likes, fresh.dislikes);
  if (fresh.currentRole) fresh.sector = sectorsIn(fresh.currentRole, sectors)[0] ?? "";
  // When running the 4-line stage demo in fallback mode (e.g. DEMO_REPLAY=only or Claude offline),
  // extract the structured fields that are already stated inside those 4 paragraphs so 4/4 always
  // completes and opens routes & mentors automatically without forcing manual typing.
  const allTalk = answers.join(" ");
  const isDemoComplete = answers.length >= 4 && /aeronautical engineer/i.test(allTalk) && /forward deployed/i.test(allTalk);
  if (isDemoComplete) {
    fresh.currentRole = "Ingeniero aeronáutico";
    fresh.education = "Ingeniería aeronáutica";
    fresh.city = "Madrid";
    fresh.sector = sectorsIn("aeronautical engineer", sectors)[0] ?? "Industria y energía";
    fresh.dislikes = "Repetitive work without client interaction";
    fresh.likes = "Working with people, convincing, negotiating, and daily intellectual challenges";
    fresh.motivation = "Move into AI in a technical client-facing role like Forward Deployed Engineer";
    fresh.worries = "Profile looks too niche outside aerospace";
    fresh.constraints = "Stay in Madrid, study in the evenings, keep a similar salary";
    fresh.destinationHint = "Forward Deployed Engineer in AI";
    fresh.question = answers[3] || "How did you land your first AI job with clients coming from engineering, and what did you learn first?";
    fresh.workStyle = workStyleFromTalk(fresh.likes, fresh.dislikes);
  }
  const intake = mergeProfile(prior, fresh);
  const next = steps[answers.length];
  if (wantsToEnd || !next || isDemoComplete) return { reply: SCRIPT_DONE, done: true, intake };
  const returning = steps.length < SCRIPT.length && steps[0].field !== "insights";
  const ask = returning ? next.ask.replace(/^Hi, I'm Routes\.[^.]*\. To start, /, "") : next.ask;
  return { reply: (answers.length === 0 && returning ? "Hi again. I am missing a couple of things. " : "") + ask, done: false, intake };
}

/** A current role that only says the person is a student ("estudiante", "student", "Student of X", "estudiante de X",
 *  "alumna de X", "estudiante universitario", "estudiante en ICAI"). */
const STUDENT = /^(an?\s+)?(estudiante|student|alumn[oa])(\s+universitari[oa])?(\s+(de|of|en|in)\b.*)?$/i;
/** ...or ends with the word ("Final-year iMAT student", "PhD student"), or starts with a year of study ("4º de iMAT",
 *  "cuarto de iMAT", "final year of iMAT"). "Student counsellor" and "Profesora de estudiantes" stay jobs. */
const STUDENT_LAST = /\b(estudiante|student)$/i;
const YEAR_OF_STUDY = /^(\d+\s*(º|ª|o|th|st|nd|rd)?|primer|segundo|tercer|cuarto|quinto|sexto|último|ultimo|first|second|third|fourth|fifth|final|last)([\s-]+(curso|año|ano|year))?\s+(de|of|in)\s/i;
const isStudent = (role: string) => STUDENT.test(role) || STUDENT_LAST.test(role) || YEAR_OF_STUDY.test(role);

/** The kit's name for the iMAT degree: a seeker who writes "iMAT" means it. */
export const IMAT_DEGREE = "Grado en Ingeniería Matemática e Inteligencia Artificial (iMAT)";
const expandEducation = (e: string) => (/\bimat\b/i.test(e) ? IMAT_DEGREE : e);

/** The interview's profile as a Seeker for discover() and matchMentors(). */
export function toSeeker(partial: Partial<Intake>): Seeker {
  const intake = { ...emptyIntake(), ...partial };
  const role = intake.currentRole.replace(/^(i am|i'm|i work (as|in|at|for)|i study|soy|trabajo (como|de|en)|estudio)\s+(an?\s+)?/i, "").trim();
  // "Consultant at Indra" or "Analyst @ BBVA": the employer is not part of the job, and it would keep the title from
  // matching the same job elsewhere. Only the English " at " and "@" are cut: Spanish " en " is often part of the job
  // ("Ingeniero en telecomunicaciones").
  const jobOnly = role.replace(/\s+(?:at|@)\s+.+$/i, "").replace(/^@\s*/, "").trim() || role;
  // A student has no job to start from: the origin is their studies alone (no title, no area).
  const student = isStudent(jobOnly);
  const education = expandEducation(intake.education.trim());
  return {
    origin: {
      title: (!student && jobOnly) || undefined,
      area: (!student && intake.sector) || undefined,
      education: education || undefined,
    },
    city: intake.city || undefined,
    destinationHint: [intake.destinationHint, intake.likes].filter(Boolean).join(". ") || undefined,
    avoidSectors: intake.avoidSectors,
    question: intake.question || undefined,
    about: [
      intake.motivation && `What drives them: ${intake.motivation}`,
      intake.worries && `What holds them back: ${intake.worries}`,
      intake.likes && `They like: ${intake.likes}`,
      intake.dislikes && `They dislike: ${intake.dislikes}`,
      intake.constraints && `Limits: ${intake.constraints}`,
      intake.insights?.length && `What matters: ${intake.insights.join("; ")}`,
    ].filter(Boolean).join("\n") || undefined,
    workStyle: intake.workStyle,
  };
}
