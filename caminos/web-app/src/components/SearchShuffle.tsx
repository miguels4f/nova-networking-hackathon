// Search animation "A Baraja" (Mario's pick, 13 Dec): the whole screen while the agent looks for people to talk to
// (/api/mentors in MentorsScreen). The cards are the real paths of /api/caminos: job, company type, bridge job and
// years; no name, no face, every line blurred except the one the text is about. No one is picked at the end: it loops
// while it is mounted, and the next screen replaces it as soon as the answer arrives (unmount = gone at once).
// The plain-JS copy for /comunidad/ is community/shuffle.js (English); styles in search-shuffle.css (same as community/shuffle.css).
import { useEffect, useRef, useState } from "react";
import type { Route } from "../types";
import "./search-shuffle.css";

const LINES = [
  "Buscando entre trayectorias de Nova…",
  "Buscando entre alumni de tu universidad…",
  "Mirando en qué empresas están hoy…",
  "Comparando los puestos puente…",
  "Contando los años que tardaron en llegar…",
];
/** Which card line each line of text is about: job (Nova, alumni), company, bridge, years. */
const LINE_KEY = [0, 0, 1, 2, 3];
const years = (n: number) => (n < 1 ? "Llegó en menos de un año" : `Llegó en ${Math.round(n)} año${Math.round(n) === 1 ? "" : "s"}`);
/** The landing's hill and Routes logo, served by the app from community/assets. */
const ASSETS = "/comunidad/assets/";

/** person: the index of the path, so the same person is never twice in the middle at once. */
type Card = { person: number; role: string; company: string; bridge: string; years: string };

/** Real paths only. Few paths: the same people are dealt more than once; none: only the header and the line. */
function cardsFrom(routes: Route[], want: number): Card[] {
  const paths = routes.flatMap((r) => r.paths || []).filter((p) => p.steps?.length);
  if (!paths.length) return [];
  return Array.from({ length: want }, (_, i) => {
    const p = paths[i % paths.length], s = p.steps;
    return {
      person: i % paths.length,
      role: s[s.length - 1],
      company: p.companyKind || "—",
      bridge: s.length > 2 ? "Pasó por " + s[s.length - 2] : "Salto directo",
      years: years(p.yearsToMove),
    };
  });
}

/** routes: the chosen route first (its people are dealt first), then the others. */
export function SearchShuffle({ routes }: { routes: Route[] }) {
  const field = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState(0);
  const [swap, setSwap] = useState(false);
  const [cards] = useState(() => cardsFrom(routes, innerWidth < 600 ? 14 : 22));

  // The moves are set on the DOM directly (transform transitions), not through React state: 22 cards every 1.2 s.
  useEffect(() => {
    const els = [...(field.current?.children || [])] as HTMLElement[];
    const rm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = innerWidth < 600;
    const cw = phone ? 150 : 188, ch = phone ? 108 : 120, top0 = phone ? 150 : 170; // top0: below the header
    const W = () => innerWidth, H = () => innerHeight;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const place = (c: HTMLElement, x: number, y: number, r: number, s: number, o: number, z: number) => {
      c.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;
      c.style.opacity = String(o);
      c.style.zIndex = String(z);
    };
    const grid = (i: number) => {
      const cols = Math.max(2, Math.min(6, Math.floor((W() - 16) / (cw + 14))));
      const gx = (W() - cols * (cw + 14) + 14) / 2;
      return [gx + (i % cols) * (cw + 14), top0 + 10 + Math.floor(i / cols) * (ch + 12)] as const;
    };
    const scatter = (c: HTMLElement) => place(c, rnd(-cw * 0.3, W() - cw * 0.7), rnd(top0 + 10, H() - ch * 0.6), rnd(-12, 12), 0.9, 0.5, 1);
    const shuffled = <T,>(a: T[]) => a.map((x) => [Math.random(), x] as const).sort((m, n) => m[0] - n[0]).map((x) => x[1]);

    let n = 0, swapT = 0;
    const phase = () => {
      const k = n++ % LINES.length;
      if (n > 1) {
        setSwap(true);
        clearTimeout(swapT);
        swapT = window.setTimeout(() => { setLine(k); setSwap(false); }, 300);
      }
      const people = new Set<string>();
      const on = new Set(shuffled(els).filter((c) => !people.has(c.dataset.p!) && !!people.add(c.dataset.p!)).slice(0, phone ? 3 : 5));
      const cx = W() / 2, cy = top0 + (H() - top0) * (phone ? 0.48 : 0.5), rot = rnd(0, Math.PI * 2);
      let j = 0;
      els.forEach((c, i) => {
        c.classList.toggle("on", on.has(c));
        [...c.querySelectorAll("b")].forEach((b, li) => b.classList.toggle("hl", li === LINE_KEY[k]));
        if (rm) { const [x, y] = grid(i); place(c, x, y, 0, 1, on.has(c) ? 1 : 0.55, on.has(c) ? 3 : 1); return; }
        if (!on.has(c)) { scatter(c); return; }
        // The cards in the middle sit evenly on an ellipse, so their readable lines do not cover each other.
        const a = (j++ / on.size) * Math.PI * 2 + rot, rx = phone ? 70 : 250, ry = phone ? 150 : 120;
        place(c, cx - cw / 2 + Math.cos(a) * rx * rnd(0.8, 1), cy - ch / 2 + Math.sin(a) * ry * rnd(0.8, 1), rnd(-4, 4), 1.06, 1, 4);
      });
    };

    // Dealt from the bottom, then a new line and a new deal every 2.4 s, and small reshuffles at the edges.
    els.forEach((c, i) => {
      if (rm) { const [x, y] = grid(i); place(c, x, y, 0, 1, 0, 1); }
      else place(c, W() / 2 - cw / 2, H() + 40, rnd(-20, 20), 0.9, 0, 1);
    });
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(phase); });
    const timer = setInterval(phase, 2400);
    const sub = rm ? 0 : setInterval(() => shuffled(els.filter((c) => !c.classList.contains("on"))).slice(0, 4).forEach(scatter), 1200);
    return () => { cancelAnimationFrame(raf); clearInterval(timer); clearInterval(sub); clearTimeout(swapT); };
  }, []);

  return (
    <div className="ssh" aria-busy="true" style={{ ["--ssh-hill" as string]: `url(${ASSETS}hill.jpg)` }}>
      <div className="ssh-aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="ssh-orb" aria-hidden="true" />
      <div className="ssh-hill" aria-hidden="true" />
      <div ref={field} aria-hidden="true">
        {cards.map((c, i) => (
          <div className="ssh-card" key={i} data-p={c.person}><b>{c.role}</b><b>{c.company}</b><b>{c.bridge}</b><b>{c.years}</b><i /></div>
        ))}
      </div>
      <div className="ssh-head">
        <span className="ssh-kicker"><span className="ssh-logo"><img src={ASSETS + "routes.png"} alt="" /></span>Routes</span>
        <h2 className="ssh-title">Buscando a quien hizo <em>tu camino</em></h2>
        <p className={"ssh-status" + (swap ? " swap" : "")} role="status" aria-live="polite"><span>{LINES[line]}</span></p>
      </div>
    </div>
  );
}
