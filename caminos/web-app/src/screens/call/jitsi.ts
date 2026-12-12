// Group "call": the Jitsi bits of the live call (decisions 672, 683). No React here, so tests can import it.
import type { CallJoin } from "../../types";

export const JITSI_DOMAIN = "meet.jit.si";

/** The room name from the Jitsi link the server sends (https://meet.jit.si/<room>); null for any other link. */
export function roomFromLink(link: string): string | null {
  try {
    const u = new URL(link);
    const room = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
    return u.hostname === JITSI_DOMAIN && /^[\w-]+$/.test(room) ? room : null;
  } catch { return null; }
}

/** The call on meet.jit.si, when the server gives no JaaS token. */
export const jitsiJoin = (room: string): CallJoin =>
  ({ domain: JITSI_DOMAIN, script: `https://${JITSI_DOMAIN}/external_api.js`, roomName: room, jwt: null });

/** The link that opens the call in a new tab; on JaaS the token goes in ?jwt=. */
export const callLink = (j: CallJoin): string =>
  `https://${j.domain}/${j.roomName}${j.jwt ? `?jwt=${encodeURIComponent(j.jwt)}` : ""}`;
