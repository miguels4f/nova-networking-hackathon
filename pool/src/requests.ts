import crypto from "node:crypto";
import { get, logEvent, now, run, type Db } from "./db";
import { mentorCaps } from "./mentors";
import { personOptedOut } from "./suppression";
import type { RequestStatus } from "./types";

// Requests sent to mentors. The request flow writes through this module, so the cap logic is the
// same as the export's (mentorCaps).

export class RequestRefused extends Error {
  constructor(readonly reason: "unknown_mentor" | "opted_out" | "at_cap") {
    super(`Request refused: ${reason}`);
  }
}

export function recordRequest(db: Db, r: { seekerId: string; mentorId: string; message?: string; cited?: unknown }): string {
  if (!get(db, "SELECT 1 AS x FROM person WHERE id = ?", r.mentorId)) throw new RequestRefused("unknown_mentor");
  if (personOptedOut(db, r.mentorId)) throw new RequestRefused("opted_out");
  const caps = mentorCaps(db, r.mentorId);
  if (caps.requestsThisMonth >= caps.capPerMonth) throw new RequestRefused("at_cap");
  const id = `r_${crypto.randomBytes(6).toString("hex")}`;
  run(
    db,
    "INSERT INTO request (id, seeker_id, mentor_id, message, cited, status, created_at) VALUES (?, ?, ?, ?, ?, 'sent', ?)",
    id,
    r.seekerId,
    r.mentorId,
    r.message ?? null,
    r.cited === undefined ? null : JSON.stringify(r.cited),
    now(),
  );
  logEvent(db, "request_sent", { personId: r.mentorId, data: { requestId: id, seekerId: r.seekerId } });
  return id;
}

const EVENT_OF: Partial<Record<RequestStatus, string>> = { accepted: "accepted", declined: "declined", expired: "expired" };

export function setRequestStatus(db: Db, id: string, status: RequestStatus): void {
  const req = get<{ mentor_id: string; seeker_id: string }>(db, "SELECT mentor_id, seeker_id FROM request WHERE id = ?", id);
  if (!req) throw new Error(`Unknown request ${id}`);
  run(db, "UPDATE request SET status = ?, answered_at = ? WHERE id = ?", status, status === "sent" ? null : now(), id);
  const type = EVENT_OF[status];
  if (type) logEvent(db, type, { personId: req.mentor_id, data: { requestId: id, seekerId: req.seeker_id } });
}

/** A call took place. Two of these for the same pair make a second conversation. */
export function recordMeeting(db: Db, m: { seekerId: string; mentorId: string; requestId?: string }): void {
  logEvent(db, "meeting_held", { personId: m.mentorId, data: { seekerId: m.seekerId, requestId: m.requestId } });
}

/** A seeker moved to a new role after talking to a mentor. */
export function recordRoleSwitch(db: Db, seekerId: string, communityId?: string): void {
  logEvent(db, "role_switch", { personId: seekerId, communityId, data: {} });
}
