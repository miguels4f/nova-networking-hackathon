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

export async function recordRequest(db: Db, r: { seekerId: string; mentorId: string; message?: string; cited?: unknown }): Promise<string> {
  if (!(await get(db, "SELECT 1 AS x FROM pool_person WHERE id = ?", r.mentorId))) throw new RequestRefused("unknown_mentor");
  if (await personOptedOut(db, r.mentorId)) throw new RequestRefused("opted_out");
  const caps = await mentorCaps(db, r.mentorId);
  if (caps.requestsThisMonth >= caps.capPerMonth) throw new RequestRefused("at_cap");
  const id = `r_${crypto.randomBytes(6).toString("hex")}`;
  await run(
    db,
    "INSERT INTO pool_request (id, seeker_id, mentor_id, message, cited, status, created_at) VALUES (?, ?, ?, ?, ?, 'sent', ?)",
    id,
    r.seekerId,
    r.mentorId,
    r.message ?? null,
    r.cited === undefined ? null : JSON.stringify(r.cited),
    now(),
  );
  await logEvent(db, "request_sent", { personId: r.mentorId, data: { requestId: id, seekerId: r.seekerId } });
  return id;
}

const EVENT_OF: Partial<Record<RequestStatus, string>> = { accepted: "accepted", declined: "declined", expired: "expired" };

export async function setRequestStatus(db: Db, id: string, status: RequestStatus): Promise<void> {
  const req = await get<{ mentor_id: string; seeker_id: string }>(db, "SELECT mentor_id, seeker_id FROM pool_request WHERE id = ?", id);
  if (!req) throw new Error(`Unknown request ${id}`);
  await run(db, "UPDATE pool_request SET status = ?, answered_at = ? WHERE id = ?", status, status === "sent" ? null : now(), id);
  const type = EVENT_OF[status];
  if (type) await logEvent(db, type, { personId: req.mentor_id, data: { requestId: id, seekerId: req.seeker_id } });
}

/** A call took place. Two of these for the same pair make a second conversation. */
export function recordMeeting(db: Db, m: { seekerId: string; mentorId: string; requestId?: string }): Promise<void> {
  return logEvent(db, "meeting_held", { personId: m.mentorId, data: { seekerId: m.seekerId, requestId: m.requestId } });
}

/** A seeker moved to a new role after talking to a mentor. */
export function recordRoleSwitch(db: Db, seekerId: string, communityId?: string): Promise<void> {
  return logEvent(db, "role_switch", { personId: seekerId, communityId, data: {} });
}
