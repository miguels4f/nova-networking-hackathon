// The page frame of every signed-in screen: phone-width <main>, top bar, then the screen's body.
// Body: use <div className="chat"> for the scrolling area and <Composer/> (or nothing) below it.
// Style A (decision 670): the top bar has one menu button «⋯»; the account line, «Lo que sé de ti»,
// «Nueva conversación» and «Salir» live in that menu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNav } from "../router";
import { useSession } from "../session";

const Dots = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
);

export function Shell({ back, children }: {
  /** Show «‹ Volver» in the top bar; runs this when pressed. */
  back?: () => void;
  children: ReactNode;
}) {
  const { whoText, signOut, newSession } = useSession();
  const { screen, go } = useNav();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the menu on a tap outside it or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", onDown);
    addEventListener("keydown", onKey);
    return () => { removeEventListener("pointerdown", onDown); removeEventListener("keydown", onKey); };
  }, [open]);

  const pick = (f: () => void) => () => { setOpen(false); f(); };
  return (
    <main>
      <header className="top">
        {back ? <button type="button" className="iconbtn back" onClick={back}>‹ Volver</button>
          : <span className="avatar" aria-hidden="true">R</span>}
        <div className="title">Routes</div>
        <div ref={menuRef}>
          <button type="button" className="iconbtn" aria-label="Menú" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Dots /></button>
          {open && (
            <div className="menu" role="menu">
              {whoText && <div className="who">{whoText}</div>}
              {screen.name !== "profile" && <button type="button" role="menuitem" onClick={pick(() => go({ name: "profile" }))}>Lo que sé de ti</button>}
              <button type="button" role="menuitem" onClick={pick(() => { newSession(); go({ name: "interview" }); })}>Nueva conversación</button>
              <button type="button" role="menuitem" onClick={pick(() => signOut())}>Salir</button>
            </div>
          )}
        </div>
      </header>
      {children}
    </main>
  );
}
