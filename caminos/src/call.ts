// In-app calls. The two people of a booked chat see and hear each other on web/call.html, and the picture and
// sound travel straight between their two devices (WebRTC). This file is only the meeting point: each side leaves
// here what the other's browser needs to connect, and the lines its page transcribes while they talk, so that
// Routes knows afterwards what was said. Kept in memory: a call lasts minutes, and after a server restart both
// pages simply join again.

export type CallSide = "seeker" | "mentor";
export const otherSide = (s: CallSide): CallSide => (s === "seeker" ? "mentor" : "seeker");
export type CallLine = { side: CallSide; text: string; at: number };

type Room = {
  sid: Partial<Record<CallSide, string>>; // the page each side has open now (a reload is a new one)
  seen: Partial<Record<CallSide, number>>;
  box: { n: number; from: CallSide; data: unknown }[];
  n: number;
  lines: CallLine[];
  together: boolean; // both sides were here at the same time: the call happened
  ended: number;
  touched: number;
};

const rooms = new Map<string, Room>();
/** A side counts as here while its page asked within this time. */
export const HERE_MS = 6000;
const IDLE_MS = 3 * 60 * 60 * 1000;
export const MAX_SIGNAL = 60_000;
export const MAX_LINE = 1200;
const MAX_LINES = 3000;

const fresh = (now: number): Room => ({ sid: {}, seen: {}, box: [], n: 0, lines: [], together: false, ended: 0, touched: now });

/** A side opens the call. What was left for an earlier page is dropped: both pages connect from scratch. */
export function joinCall(key: string, side: CallSide, sid: string, now = Date.now()): void {
  for (const [k, r] of rooms) if (now - r.touched > IDLE_MS) rooms.delete(k);
  let room = rooms.get(key);
  if (!room || room.ended) rooms.set(key, (room = fresh(now))); // a call that ended is over; this is a new one
  room.sid[side] = sid;
  room.seen[side] = now;
  room.box = [];
  room.touched = now;
}

export type CallPoll =
  | { state: "rejoin" } // the server no longer has this call (it restarted): join again
  | { state: "replaced" } // this side opened the call on another screen
  | { state: "on"; peer: boolean; peerSid: string | null; ended: boolean; msgs: { n: number; data: unknown }[] };

/** What the other side left since `after`, and whether they are here. */
export function pollCall(key: string, side: CallSide, sid: string, after: number, now = Date.now()): CallPoll {
  const room = rooms.get(key);
  if (!room || !room.sid[side]) return { state: "rejoin" };
  if (room.sid[side] !== sid) return { state: "replaced" };
  room.seen[side] = now;
  room.touched = now;
  const other = otherSide(side);
  const peer = !room.ended && now - (room.seen[other] ?? -Infinity) < HERE_MS;
  if (peer) room.together = true;
  return {
    state: "on",
    peer,
    peerSid: room.sid[other] ?? null,
    ended: !!room.ended,
    msgs: room.box.filter((m) => m.from === other && m.n > after).map(({ n, data }) => ({ n, data })),
  };
}

/** Leaves something for the other side. False when this page is no longer the one in the call. */
export function sendCall(key: string, side: CallSide, sid: string, data: unknown): boolean {
  const room = rooms.get(key);
  if (!room || room.sid[side] !== sid || room.ended) return false;
  room.box.push({ n: ++room.n, from: side, data });
  if (room.box.length > 40) room.box.splice(0, room.box.length - 40);
  return true;
}

/** One finished sentence a side said, as its own page heard it. Counts only while both are in the call. */
export function addCallLine(key: string, side: CallSide, sid: string, text: string, now = Date.now()): boolean {
  const room = rooms.get(key);
  const said = text.replace(/\s+/g, " ").trim().slice(0, MAX_LINE);
  if (!room || room.sid[side] !== sid || room.ended || !room.together || !said || room.lines.length >= MAX_LINES) return false;
  room.lines.push({ side, text: said, at: now });
  return true;
}

/** Someone hangs up. `first` is true once: whoever gets it saves the call. */
export function endCall(key: string, now = Date.now()): { first: boolean; together: boolean; lines: CallLine[] } {
  const room = rooms.get(key);
  if (!room) return { first: false, together: false, lines: [] };
  const first = !room.ended;
  room.ended = room.ended || now;
  room.touched = now;
  return { first, together: room.together, lines: room.lines };
}

/** The call as text, each turn with its speaker's name: what the journey keeps as the meeting's transcript. */
export function callTranscript(lines: CallLine[], names: Record<CallSide, string>, max: number): string {
  const turns: { side: CallSide; text: string }[] = [];
  for (const l of [...lines].sort((a, b) => a.at - b.at)) {
    const last = turns.at(-1);
    if (last && last.side === l.side) last.text += " " + l.text;
    else turns.push({ side: l.side, text: l.text });
  }
  let out = turns.map((t) => `${names[t.side]}: ${t.text}`).join("\n");
  // A very long call keeps its end: what was agreed is usually said last.
  if (out.length > max) out = out.slice(out.length - max).replace(/^[^\n]*\n/, "");
  return out;
}

export function forgetCalls(): void {
  rooms.clear();
}
