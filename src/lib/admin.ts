import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "bx_admin";
const secret = () => process.env.ADMIN_PASSWORD ?? "";
const sign = (exp: number) => crypto.createHmac("sha256", secret()).update(`admin:${exp}`).digest("hex");

export const adminConfigured = () => secret().length >= 8;

export function checkPassword(pw: string): boolean {
  if (!adminConfigured()) return false;
  const a = crypto.createHash("sha256").update(pw).digest(); const b = crypto.createHash("sha256").update(secret()).digest();
  return crypto.timingSafeEqual(a, b);
}
export async function openSession() {
  const exp = Date.now() + 12 * 3600 * 1000;
  (await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 12 * 3600 });
}
export async function closeSession() { (await cookies()).delete(COOKIE); }
export async function isAdmin(): Promise<boolean> {
  if (!adminConfigured()) return false;
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return false;
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign(Number(exp));
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}

/** Autoriza llamadas internas (cron de Vercel y relevo entre invocaciones del trabajador). */
export function internalAuthorized(req: Request): boolean {
  const s = process.env.CRON_SECRET;
  if (!s) return !process.env.VERCEL; // en local se permite; en Vercel es obligatorio definir CRON_SECRET
  return req.headers.get("authorization") === `Bearer ${s}`;
}
