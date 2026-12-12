// Group "call": the Jitsi bits of the live call (decision 672). No React here, so tests can import it.

export const JITSI_DOMAIN = "meet.jit.si";

/** The room name from the Jitsi link the server sends (https://meet.jit.si/<room>); null for any other link. */
export function roomFromLink(link: string): string | null {
  try {
    const u = new URL(link);
    const room = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
    return u.hostname === JITSI_DOMAIN && /^[\w-]+$/.test(room) ? room : null;
  } catch { return null; }
}
