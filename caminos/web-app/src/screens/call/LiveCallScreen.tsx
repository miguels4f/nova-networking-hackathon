// Group "call": the live video call inside Routes (/charla/<requestId>/llamada), decision 672 (Mario, 12 Dec).
// Jitsi runs embedded with the IFrame API (external_api.js): no prejoin screen, no extension
// notice, a plain black box over Jitsi's logo (top left; no Routes mark on it: Mario, it looked forced),
// «Salir de la llamada» hangs up and goes back to S1. Same look as the prototype Mario saw (llamada-prototipo.html).
// Host: JaaS (8x8) with a token the server signs for this seeker only (POST /api/meetings/call, decision 683):
// no Jitsi account, no "waiting for a moderator". Without the server's JaaS keys, or if that call fails, meet.jit.si.
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { Logo } from "../../components/Logo";
import { useSession } from "../../session";
import type { CallJoin } from "../../types";
import { MeetingGate } from "./CallParts";
import { useMeeting } from "./useMeeting";
import { callLink, jitsiJoin, roomFromLink } from "./jitsi";

/** The bits of JitsiMeetExternalAPI this screen uses. */
type JitsiApi = {
  addListener: (event: string, fn: () => void) => void;
  executeCommand: (cmd: string) => void;
  dispose: () => void;
};
declare global {
  interface Window { JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi }
}

// One script per host for the whole page, even when the screen mounts twice.
const apiLoads = new Map<string, Promise<void>>();
function loadJitsi(src: string): Promise<void> {
  let p = apiLoads.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { apiLoads.delete(src); s.remove(); reject(new Error("jitsi")); };
      document.head.appendChild(s);
    });
    apiLoads.set(src, p);
  }
  return p;
}

function Frame({ join, name, onLeave }: { join: CallJoin; name: string; onLeave: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const [failed, setFailed] = useState(false);
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    let disposed = false;
    loadJitsi(join.script).then(() => {
      if (disposed || !ref.current || !window.JitsiMeetExternalAPI) return;
      const api = new window.JitsiMeetExternalAPI(join.domain, {
        roomName: join.roomName,
        ...(join.jwt ? { jwt: join.jwt } : {}),
        parentNode: ref.current,
        width: "100%", height: "100%",
        userInfo: { displayName: name },
        configOverwrite: {
          prejoinConfig: { enabled: false }, // straight into the call
          disableDeepLinking: true, // no "open the app" page on phones
          chromeExtensionBanner: null, // no extension notice
          startWithAudioMuted: false, startWithVideoMuted: false,
          toolbarButtons: ["microphone", "camera", "desktop", "chat", "tileview", "hangup"],
        },
        interfaceConfigOverwrite: { SHOW_JITSI_WATERMARK: false, SHOW_PROMOTIONAL_CLOSE_PAGE: false, MOBILE_APP_PROMO: false, SHOW_CHROME_EXTENSION_BANNER: false },
      });
      apiRef.current = api;
      api.addListener("readyToClose", () => leaveRef.current()); // Jitsi's own hang-up button
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      apiRef.current?.dispose(); // leaving the screen always ends the embedded call
      apiRef.current = null;
    };
  }, [join, name]);

  return (
    <>
      <div className="frame" ref={ref} />
      {/* Plain box over Jitsi's logo (top left of the iframe): no text, no mark (Mario, 12 Dec). */}
      <div className="cover" aria-hidden="true" />
      {failed && (
        <div className="status">
          <p>No se ha podido cargar la videollamada.</p>
          <a className="btn primary" href={callLink(join)} target="_blank" rel="noopener">Abrirla en otra pestaña</a>
        </div>
      )}
    </>
  );
}

/** Asks the server how to open this call (JaaS token); on an error, the meet.jit.si room of `link`. Null while it loads. */
function useJoin(requestId: string, link: string | null, name: string): CallJoin | "none" | null {
  const [join, setJoin] = useState<CallJoin | "none" | null>(null);
  useEffect(() => {
    if (link === null) return;
    let done = false;
    api.call(requestId, name)
      .then((j) => { if (!done) setJoin(j); })
      .catch(() => {
        if (done) return;
        const room = roomFromLink(link);
        setJoin(room ? jitsiJoin(room) : "none");
      });
    return () => { done = true; };
  }, [requestId, link, name]);
  return join;
}

export function LiveCallScreen({ requestId }: { requestId: string }) {
  const { replace } = useNav();
  const { auth } = useSession();
  const { state, reload } = useMeeting(requestId);
  const leave = () => replace({ name: "call", requestId }); // back to S1, no history entry for the call
  const name = (auth?.account.name || "").split(" ")[0] || "Invitado";
  const booked = state.status === "ok" && state.meeting.call ? state.meeting : null;
  const join = useJoin(requestId, booked ? booked.call!.jitsi : null, name);

  return (
    <div className="live">
      {!booked ? (
        <main><div className="chat">
          <MeetingGate state={state} reload={reload}>
            {() => <p className="note">Esta charla aún no tiene hora.</p>}
          </MeetingGate>
        </div></main>
      ) : (
        <>
          <header className="bar-top">
            <span className="title"><Logo size={32} />Routes</span>
            <span className="who">Charla con {booked.mentorName} · {whenText(booked.call!.when)}</span>
            <button type="button" className="leave" onClick={leave}>Salir de la llamada</button>
          </header>
          {join === null
            ? <div className="status"><p>Abriendo la llamada…</p></div>
            : join === "none"
              ? <div className="status"><p>No encuentro la sala de esta charla.</p></div>
              : <Frame join={join} name={name} onLeave={leave} />}
        </>
      )}
    </div>
  );
}
