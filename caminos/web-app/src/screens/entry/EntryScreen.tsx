// Group "entry": sign-in screen (docs/REACT_SCREENS.md, "Group entry"). Port of web/index.html
// markup lines 117-129 and startEntry/signIn/demoMode/entryNote (lines 576-641).
// Google mode: the GIS button (server has GOOGLE_CLIENT_ID) plus the skip button, so a blocked Google
// login never stops a demo. Demo mode (no client id, or the GIS script failed): one demo button.
import { useCallback, useEffect, useRef, useState } from "react";
import { MSG_KEY, api } from "../../api";
import { useSession } from "../../session";
import { Logo } from "../../components/Logo";
import type { Auth } from "../../types";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const NO_CLIENT_NOTE = "Modo demo: no se conecta con Google (falta GOOGLE_CLIENT_ID).";
const GIS_FAILED_NOTE = "No se ha podido cargar Google. Modo demo.";

// The session-expired note (sessionStorage MSG_KEY): read once per page load, then removed.
// Cached at module level so React StrictMode's double render does not lose it.
let pendingMsg: string | null | undefined;
function takeMsg(): string | null {
  if (pendingMsg === undefined) {
    pendingMsg = null;
    try { pendingMsg = sessionStorage.getItem(MSG_KEY); sessionStorage.removeItem(MSG_KEY); } catch { /* private mode */ }
  }
  return pendingMsg;
}

// One GIS script for the whole page, even when the screen mounts twice.
let gisLoad: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisLoad) {
    gisLoad = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GIS_SRC; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gisLoad = null; s.remove(); reject(new Error("gis")); };
      document.head.appendChild(s);
    });
  }
  return gisLoad;
}

type Mode = "loading" | "google" | "demo";
type Note = { text: string; err: boolean } | null;

export function EntryScreen() {
  const { signIn } = useSession();
  const [mode, setMode] = useState<Mode>("loading");
  const [busy, setBusy] = useState<"" | "skip" | "demo" | "google">("");
  const [note, setNote] = useState<Note>(() => {
    const msg = takeMsg();
    return msg ? { text: msg, err: true } : null;
  });
  const gisRef = useRef<HTMLDivElement>(null);

  const enter = useCallback(async (call: () => Promise<Auth>, which: "skip" | "demo" | "google") => {
    setBusy(which);
    try {
      signIn(await call());
    } catch (e) {
      setNote({ text: "No se ha podido entrar: " + (e as Error).message + ". Vuelve a intentarlo.", err: true });
      setBusy("");
    }
  }, [signIn]);
  const enterRef = useRef(enter);
  enterRef.current = enter;

  useEffect(() => {
    let cancelled = false;
    // demoMode() of the old page: its note replaces any note shown before (as the old page did).
    const demo = (text: string, keepMsg: boolean) => {
      setMode("demo");
      setNote((n) => (keepMsg && n?.err ? n : { text, err: false }));
    };
    (async () => {
      const cfg = await api.config();
      if (cancelled) return;
      // The missing client id is a developer fact, not a seeker one (style A, decision 670): console only.
      if (!cfg.googleClientId) { console.info(NO_CLIENT_NOTE); setMode("demo"); return; }
      setMode("google");
      try {
        await loadGis();
      } catch {
        if (!cancelled) demo(GIS_FAILED_NOTE, false);
        return;
      }
      const id = window.google?.accounts?.id;
      if (cancelled || !gisRef.current || !id) { if (!cancelled && !id) demo(GIS_FAILED_NOTE, false); return; }
      id.initialize({
        client_id: cfg.googleClientId,
        callback: (r: { credential: string }) => enterRef.current(() => api.authGoogle(r.credential), "google"),
      });
      gisRef.current.replaceChildren();
      id.renderButton(gisRef.current, {
        type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", locale: "es", width: 320,
      });
    })();
    return () => { cancelled = true; };
  }, []);

  const demoAuth = () => api.authDemo();

  return (
    <div className="entry">
      <section className="entry-card" aria-labelledby="entryTitle">
        <div className="mark"><Logo size={40} />Routes</div>
        <h1 id="entryTitle">Encuentra a quien ya hizo tu camino</h1>
        <p className="lead">Entra con tu cuenta de Google y cuéntanos adónde quieres llegar.</p>
        <div id="gis" ref={gisRef} hidden={mode !== "google"}></div>
        <button className="gbtn" type="button" hidden={mode !== "demo"} disabled={busy !== ""}
          onClick={() => enter(demoAuth, "demo")}>
          <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
          <span>{busy === "demo" ? "Entrando…" : "Continuar con Google (demo)"}</span>
        </button>
        <button className="skip quiet" type="button" hidden={mode === "demo"} disabled={busy !== ""}
          onClick={() => enter(demoAuth, "skip")}>
          {busy === "skip" ? "Entrando…" : "Entrar sin cuenta de Google"}
        </button>
        <p className={note?.err ? "demo err" : "demo"} role="status" hidden={!note}>{note?.text}</p>
      </section>
    </div>
  );
}
