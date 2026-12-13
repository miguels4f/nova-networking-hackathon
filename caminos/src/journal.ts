import { createHash } from "node:crypto";
import { BadRequest } from "./errors";
import type { IntroRequest, SeekerFile } from "./interview";

export type JournalEntry = { id: string; title: string; note: string; at: number };
export type CallMessage = { id: string; from: "seeker" | "mentor"; text: string; at: number };

export function callKey(f: SeekerFile, r?: IntroRequest) {
  return createHash("sha256").update(JSON.stringify([f.id, r?.mentorId, r?.meeting?.metAt ?? r?.at])).digest("hex");
}

export function journalFor(f: SeekerFile, r?: IntroRequest) {
  if (!r || (!r.meeting && r.status !== "met")) return undefined;
  const callId = callKey(f, r);
  return { callId, entries: f.journals?.[callId] ?? [] };
}

export function messagesFor(f: SeekerFile, r?: IntroRequest) {
  if (!r || (!r.meeting && r.status !== "met")) return undefined;
  const callId = callKey(f, r);
  return { callId, messages: f.callMessages?.[callId] ?? [] };
}

export function addEntry(f: SeekerFile, body: {callId: string; id: string; title: string; note: string}) {
  const { callId, id, title, note } = body;
  if (typeof callId !== "string" || typeof id !== "string" || !/^[a-zA-Z0-9-]{8,64}$/.test(id)
    || typeof title !== "string" || title.length > 100 || typeof note !== "string" || !note.trim() || note.length > 3000)
    throw new BadRequest("Invalid journal entry");
  const journal = journalFor(f, f.requests?.find(r => callKey(f, r) === callId));
  if (!journal) throw new BadRequest("Call not found");
  const existing = journal.entries.find(e => e.id === id);
  if (existing) return existing;
  const entry = { id, title: title.trim(), note: note.trim(), at: Date.now() };
  f.journals = { ...f.journals, [callId]: [entry, ...journal.entries] };
  return entry;
}

export function addCallMessage(f: SeekerFile, body: { callId: string; id: string; from: "seeker" | "mentor"; text: string }) {
  const { callId, id, from, text } = body;
  if (
    typeof callId !== "string" ||
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{6,64}$/.test(id) ||
    (from !== "seeker" && from !== "mentor") ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 1200
  ) {
    throw new BadRequest("Invalid chat message");
  }
  const thread = messagesFor(f, f.requests?.find((r) => callKey(f, r) === callId));
  if (!thread) throw new BadRequest("Call not found");
  const existing = thread.messages.find((m) => m.id === id);
  if (existing) return existing;
  const message: CallMessage = { id, from, text: text.trim(), at: Date.now() };
  f.callMessages = { ...f.callMessages, [callId]: [...thread.messages, message] };
  return message;
}
