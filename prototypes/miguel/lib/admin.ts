import { cookies } from "next/headers";
import crypto from "node:crypto";

// /admin can wipe the demo. When the app is served on the venue network (next dev -H 0.0.0.0),
// anyone on the wifi can reach it, and the Host header can be forged, so there is no "localhost" exception:
// /admin needs ADMIN_TOKEN from .env.local, entered once (a hash of it is kept in a cookie).
// Without ADMIN_TOKEN, /admin is off.

const COOKIE = "admin_token";
const hash = (t: string) => crypto.createHash("sha256").update(`proto-miguel|${t}`).digest("hex");

const same = (a: string, b: string) =>
  a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const adminEnabled = () => Boolean(process.env.ADMIN_TOKEN);

export async function isAdmin(): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  return same((await cookies()).get(COOKIE)?.value ?? "", hash(token));
}

export async function requireAdmin() {
  if (!(await isAdmin())) throw new Error("Hace falta el código de administración");
}

/** Returns true if the token matched and the cookie was set. */
export async function unlockAdmin(given: string): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (!token || !same(hash(given), hash(token))) return false;
  (await cookies()).set(COOKIE, hash(token), { httpOnly: true, sameSite: "strict", path: "/" });
  return true;
}

// ---------- Guides who signed up on this device ----------
// "Borrarme" only works from the phone that signed up (or for the admin).

const MINE = "my_guides";

export async function rememberMyGuide(id: string) {
  const jar = await cookies();
  const ids = (jar.get(MINE)?.value ?? "").split(",").filter(Boolean);
  jar.set(MINE, [...ids, id].slice(-10).join(","), { httpOnly: true, sameSite: "strict", path: "/" });
}

export async function isMyGuide(id: string): Promise<boolean> {
  const ids = ((await cookies()).get(MINE)?.value ?? "").split(",");
  return ids.includes(id) || (await isAdmin());
}
