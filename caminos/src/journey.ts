// The guided journey after the intro request (docs/IDEA.md, steps 4-5): the mentor answers from
// their own page (link in the intro email), the meeting happens, the seeker tells the agent how it
// went (and may add the transcript), the agent draws conclusions, and the seeker joins the
// community of what they want to become. Pure functions over the seeker's record; server.ts saves.
import crypto from "node:crypto";
import { statusOf, type IntroRequest, type MeetingAnalysis, type Post, type SeekerFile, type Turn } from "./interview";

export class JourneyError extends Error {}

const find = (f: SeekerFile, mentorId: string) => {
  const r = (f.requests ?? []).find((x) => x.mentorId === mentorId);
  if (!r) throw new JourneyError("no request for this mentor");
  return r;
};
const update = (f: SeekerFile, mentorId: string, change: (r: IntroRequest) => IntroRequest): SeekerFile => ({
  ...f,
  requests: (f.requests ?? []).map((r) => (r.mentorId === mentorId ? change(r) : r)),
});

/** Three times the mentor can pick from: the next weekdays, early evening or lunchtime (Madrid). */
export function mentorSlots(now = new Date()): string[] {
  const out: string[] = [];
  const d = new Date(now);
  const hours = ["18:30", "13:00", "19:00"];
  while (out.length < 3) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day === 0 || day === 6) continue;
    const label = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Madrid" });
    out.push(`${label} · ${hours[out.length]} CET`);
  }
  return out;
}

/** The mentor's answer. Only an open request can be answered; a declined one is never shown to the seeker. */
export function answerRequest(f: SeekerFile, mentorId: string, answer: "accept" | "decline" | "optout", slot?: string, now = new Date()): SeekerFile {
  const r = find(f, mentorId);
  if (statusOf(r) !== "sent") throw new JourneyError("this request was already answered");
  if (answer === "accept" && (typeof slot !== "string" || !slot.trim() || slot.length > 80)) throw new JourneyError("pick a time");
  const status = answer === "accept" ? "accepted" : answer === "decline" ? "declined" : "optout";
  return update(f, mentorId, (x) => ({ ...x, status, slot: answer === "accept" ? slot!.trim() : undefined, answeredAt: now.toISOString() }));
}

/** The seeker says the chat took place: the feedback conversation can start. */
export function markMet(f: SeekerFile, mentorId: string, now = new Date()): SeekerFile {
  const r = find(f, mentorId);
  if (statusOf(r) === "met") return f;
  if (statusOf(r) !== "accepted") throw new JourneyError("this chat is not booked");
  return update(f, mentorId, (x) => ({ ...x, status: "met", meeting: { metAt: now.toISOString(), feedback: [] } }));
}

function met(f: SeekerFile, mentorId: string) {
  const r = find(f, mentorId);
  if (statusOf(r) !== "met" || !r.meeting) throw new JourneyError("tell me first that the chat took place");
  return r;
}

export function recordFeedback(f: SeekerFile, mentorId: string, turns: Turn[], done: boolean): SeekerFile {
  met(f, mentorId);
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, feedback: turns, feedbackDone: x.meeting!.feedbackDone || done } }));
}

export const MAX_TRANSCRIPT = 60_000;

export function recordTranscript(f: SeekerFile, mentorId: string, text: string): SeekerFile {
  met(f, mentorId);
  const t = text.trim();
  if (!t) throw new JourneyError("the transcript is empty");
  if (t.length > MAX_TRANSCRIPT) throw new JourneyError(`the transcript is too long (max ${MAX_TRANSCRIPT} characters)`);
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, transcript: t } }));
}

export function recordAnalysis(f: SeekerFile, mentorId: string, analysis: MeetingAnalysis): SeekerFile {
  met(f, mentorId);
  const targetRole = analysis.targetRole.trim().replace(/\s+/g, " ").slice(0, 60) || "this job"; // becomes a community name
  return update(f, mentorId, (x) => ({ ...x, meeting: { ...x.meeting!, analysis: { ...analysis, targetRole } } }));
}

/** Declined or opted-out requests the agent has not yet replaced with another suggestion. */
export const pendingSwaps = (f: SeekerFile) =>
  (f.requests ?? []).filter((r) => (statusOf(r) === "declined" || statusOf(r) === "optout") && !r.swapped);

export const markSwapped = (f: SeekerFile, mentorId: string): SeekerFile => update(f, mentorId, (x) => ({ ...x, swapped: true }));

/** What the seeker may see of their requests: never a decline (IDEA.md: double opt-in). */
export function seekerView(f: SeekerFile) {
  return (f.requests ?? [])
    .filter((r) => statusOf(r) !== "declined" && statusOf(r) !== "optout")
    .map((r) => ({
      mentorId: r.mentorId,
      firstName: r.firstName,
      destination: r.destination,
      question: r.question,
      subject: r.subject,
      email: r.email,
      at: r.at,
      status: statusOf(r),
      slot: r.slot,
      meeting: r.meeting ? { metAt: r.meeting.metAt, feedback: r.meeting.feedback, feedbackDone: !!r.meeting.feedbackDone, hasTranscript: !!r.meeting.transcript, analysis: r.meeting.analysis } : undefined,
    }));
}

/** Community names are job titles: one community per title, whatever the capitals or spaces. */
export const communityKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function joinCommunity(f: SeekerFile, name: string, displayName: string, now = new Date()): SeekerFile {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n || n.length > 60) throw new JourneyError("community name (1-60 characters) is required");
  const who = displayName.trim().split(/\s+/)[0]?.slice(0, 30) || "Member";
  return { ...f, community: { name: n, joinedAt: now.toISOString() }, displayName: who };
}

export function addPost(f: SeekerFile, kind: Post["kind"], text: string, now = new Date()): SeekerFile {
  if (!f.community) throw new JourneyError("join a community first");
  if (kind !== "tip" && kind !== "progress") throw new JourneyError("a post is a tip or progress");
  const t = text.trim();
  if (!t || t.length > 600) throw new JourneyError("a post has 1-600 characters");
  const post: Post = { id: crypto.randomUUID(), at: now.toISOString(), kind, text: t };
  return { ...f, posts: [...(f.posts ?? []), post].slice(-50) };
}

/** Posts of everyone in one community, newest first. Members see first names only. */
export function communityFeed(files: SeekerFile[], name: string, me: string) {
  const key = communityKey(name);
  const members = files.filter((f) => f.community && communityKey(f.community.name) === key);
  const posts = members
    .flatMap((f) => (f.posts ?? []).map((p) => ({ ...p, author: f.displayName || "Member", mine: f.id === me })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40);
  return { name, members: members.length, posts };
}

// ---- Without Claude (no key or an API error): fixed questions and a plain summary ----------------

export const FEEDBACK_SCRIPT = [
  (name: string) => `Welcome back. How did your chat with ${name} go?`,
  (name: string) => `Was ${name} the right person for you? What made it work, or not?`,
  () => "What was the most useful thing you heard? Tell me as concretely as you remember it.",
  () => "What will you do next? And would you like a second chat?",
];

export function feedbackScriptTurn(history: Turn[], mentorName: string, end = false): { reply: string; done: boolean } {
  const asked = history.filter((t) => t.role === "agent").length;
  if (end || asked >= FEEDBACK_SCRIPT.length) return { reply: "Thank you. Let me put together what you learned.", done: true };
  return { reply: FEEDBACK_SCRIPT[asked](mentorName), done: false };
}

const words = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(" ");

/** A summary built only from the seeker's own answers to the fixed questions. */
export function templateAnalysis(r: IntroRequest, goal: string, mentorPath: string[]): MeetingAnalysis {
  const answers = (r.meeting?.feedback ?? []).filter((t) => t.role === "seeker").map((t) => t.text.trim());
  const [how = "", fit = "", useful = "", next = ""] = answers;
  return {
    // A concrete job title: the one the mentor holds today (what the person wants to become), else their own words.
    targetRole: (mentorPath.at(-1) ?? "").replace(/\s*\(.*?\)\s*/g, " ").trim() || goal.trim() || r.destination,
    match: { score: 0, verdict: fit ? `In your words: ${words(fit, 30)}` : "Not rated yet.", held: [], learn: "" },
    advice: useful ? [{ text: useful, from: "feedback", quote: words(useful, 25) }] : [],
    nextSteps: next ? [next] : [],
    secondChat: "",
    post: useful ? `I just had my first chat with someone who made the move I'm trying to make. The most useful thing I heard: ${useful}` : how ? `First chat with someone who made the move: ${how}` : "",
    by: "template",
  };
}
