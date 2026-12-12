// The page frame of every signed-in screen: phone-width <main>, top bar, then the screen's body.
// Body: use <div className="chat"> for the scrolling area and <Composer/> (or nothing) below it.
import type { ReactNode } from "react";
import { useNav } from "../router";
import { useSession } from "../session";

export function Shell({ back, children }: {
  /** Show «Volver» in the top bar; runs this when pressed. */
  back?: () => void;
  children: ReactNode;
}) {
  const { whoText, signOut } = useSession();
  const { screen, go } = useNav();
  const onProfile = screen.name === "profile";
  return (
    <main>
      <header className="top">
        {back ? <button type="button" className="back" onClick={back} aria-label="Volver">← Volver</button>
          : <span className="avatar" aria-hidden="true">R</span>}
        <div className="title"><b>Routes</b><span className="k">{whoText}</span></div>
        {!onProfile && <button type="button" onClick={() => go({ name: "profile" })}>Lo que sé de ti</button>}
        <button type="button" onClick={() => signOut()}>Salir</button>
      </header>
      {children}
    </main>
  );
}
