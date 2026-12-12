// Group "call": the one call (accepted request) a screen shows, from session.meetings. App loads the calls
// once after sign-in; when they are not loaded yet, or this requestId is not in them (a call accepted after
// the page loaded), this hook loads /api/meetings again, once per screen.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, failText } from "../../api";
import { useSession } from "../../session";
import type { Meeting } from "../../types";

export type MeetingState =
  | { status: "loading" }
  | { status: "error"; text: string }
  | { status: "missing" }
  | { status: "ok"; meeting: Meeting };

export function useMeeting(requestId: string): {
  state: MeetingState;
  /** Change this call in session.meetings (store the brief, mark the feedback as given). */
  update: (f: (m: Meeting) => Meeting) => void;
  /** Load /api/meetings again (after an error, or to see if the feedback form is open now). */
  reload: () => void;
  /** True while a load runs. */
  loading: boolean;
} {
  const { meetings, setMeetings } = useSession();
  const found = meetings?.find((m) => m.requestId === requestId) ?? null;
  const [fetched, setFetched] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // setMeetings takes a value, not a function: keep the latest list in a ref, so an update after an await
  // does not write back an old list.
  const latest = useRef(meetings);
  latest.current = meetings;
  const busy = useRef(false);

  const reload = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    api.meetings()
      .then(({ meetings: ms }) => { latest.current = ms; setMeetings(ms); setFetched(true); })
      .catch((e) => setError(failText(e)))
      .finally(() => { busy.current = false; setLoading(false); });
  }, [setMeetings]);

  useEffect(() => {
    if (!found && !fetched && !error) reload();
  }, [found, fetched, error, reload]);

  const update = useCallback((f: (m: Meeting) => Meeting) => {
    const next = (latest.current ?? []).map((m) => (m.requestId === requestId ? f(m) : m));
    latest.current = next;
    setMeetings(next);
  }, [requestId, setMeetings]);

  let state: MeetingState;
  if (found) state = { status: "ok", meeting: found };
  else if (error) state = { status: "error", text: error };
  else if (fetched) state = { status: "missing" };
  else state = { status: "loading" };
  return { state, update, reload, loading };
}
