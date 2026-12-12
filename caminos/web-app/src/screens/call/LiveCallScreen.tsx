// Group "call": the live video call inside Routes (/charla/<requestId>/llamada), decision 672 (Mario, 12 Dec).
// Jitsi runs embedded with the IFrame API of meet.jit.si (external_api.js): no prejoin screen, no extension
// notice, a plain black box over Jitsi's logo (top left; no Routes mark on it: Mario, it looked forced),
// «Salir de la llamada» hangs up and goes back to S1. Same look as the prototype Mario saw (llamada-prototipo.html).
import { useEffect, useRef, useState } from "react";
import { whenText } from "../../labels";
import { useNav } from "../../router";
import { Logo } from "../../components/Logo";
import { useSession } from "../../session";
import { MeetingGate } from "./CallParts";
import { useMeeting } from "./useMeeting";
import { JITSI_DOMAIN, roomFromLink } from "./jitsi";

const JITSI_API = `https://${JITSI_DOMAIN}/external_api.js`;

/** The bits of JitsiMeetExternalAPI this screen uses. */
type JitsiApi = {
  addListener: (event: string, fn: () => void) => void;
  executeCommand: (cmd: string) => void;
  dispose: () => void;
};
declare global {
  interface Window { JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi }
}

// One script for the whole page, even when the screen mounts twice.
let apiLoad: Promise<void> | null = null;
function loadJitsi(): Promise<void> {
  if (window.JitsiMeetExternalAPI) return Promise.resolve();
  if (!apiLoad) {
    apiLoad = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = JITSI_API; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { apiLoad = null; s.remove(); reject(new Error("jitsi")); };
      document.head.appendChild(s);
    });
  }
  return apiLoad;
}

function Frame({ room, name, onLeave }: { room: string; name: string; onLeave: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const [failed, setFailed] = useState(false);
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    let disposed = false;
    loadJitsi().then(() => {
      if (disposed || !ref.current || !window.JitsiMeetExternalAPI) return;
      const api = new window.JitsiMeetExternalAPI(JITSI_DOMAIN, {
        roomName: room,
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
  }, [room, name]);

  return (
    <>
      <div className="frame" ref={ref} />
      {/* Plain box over Jitsi's logo (top left of the iframe): no text, no mark (Mario, 12 Dec). */}
      <div className="cover" aria-hidden="true" />
      {failed && (
        <div className="status">
          <p>No se ha podido cargar la videollamada.</p>
          <a className="btn primary" href={`https://${JITSI_DOMAIN}/${room}`} target="_blank" rel="noopener">Abrirla en otra pestaña</a>
        </div>
      )}
    </>
  );
}

export function LiveCallScreen({ requestId }: { requestId: string }) {
  const { replace } = useNav();
  const { auth } = useSession();
  const { state, reload } = useMeeting(requestId);
  const leave = () => replace({ name: "call", requestId }); // back to S1, no history entry for the call
  const name = (auth?.account.name || "").split(" ")[0] || "Invitado";

  return (
    <div className="live">
      {state.status !== "ok" || !state.meeting.call ? (
        <main><div className="chat">
          <MeetingGate state={state} reload={reload}>
            {() => <p className="note">Esta charla aún no tiene hora.</p>}
          </MeetingGate>
        </div></main>
      ) : (() => {
        const m = state.meeting, c = state.meeting.call!;
        const room = roomFromLink(c.jitsi);
        return (
          <>
            <header className="bar-top">
              <span className="title"><Logo size={32} />Routes</span>
              <span className="who">Charla con {m.mentorName} · {whenText(c.when)}</span>
              <button type="button" className="leave" onClick={leave}>Salir de la llamada</button>
            </header>
            {room
              ? <Frame room={room} name={name} onLeave={leave} />
              : <div className="status"><p>No encuentro la sala de esta charla.</p></div>}
          </>
        );
      })()}
    </div>
  );
}
