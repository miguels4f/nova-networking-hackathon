import { cookies, headers } from "next/headers";
import crypto from "node:crypto";

// /admin can wipe the demo. When the app is served on the venue network (next dev -H 0.0.0.0),
// anyone on the wifi can open it, so it only works:
// - from this laptop (Host is localhost or 127.0.0.1), when ADMIN_TOKEN is not set, or
// - with the ADMIN_TOKEN from .env.local, entered once on /admin (kept in a cookie).

const COOKIE = "admin_token";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const same = (a: string, b: string) =>
  a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function isAdmin(): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (token) {
    const given = (await cookies()).get(COOKIE)?.value ?? "";
    return same(given, token);
  }
  const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
  return LOCAL_HOSTS.includes(host);
}

export async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Solo desde el portátil de la demo");
}

/** Returns true if the token matched and the cookie was set. */
export async function unlockAdmin(given: string): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (!token || !same(given, token)) return false;
  (await cookies()).set(COOKIE, given, { httpOnly: true, sameSite: "strict", path: "/" });
  return true;
}

export const adminNeedsToken = () => Boolean(process.env.ADMIN_TOKEN);
