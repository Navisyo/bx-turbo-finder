import { adminConfigured, checkPassword, openSession, closeSession } from "@/lib/admin";

export const dynamic = "force-dynamic";
const attempts = new Map<string, { n: number; t: number }>();

export async function POST(req: Request) {
  if (!adminConfigured()) return Response.json({ error: "Panel desactivado: defina ADMIN_PASSWORD (mínimo 8 caracteres) en el servidor." }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const a = attempts.get(ip);
  if (a && a.n >= 8 && Date.now() - a.t < 15 * 60000) return Response.json({ error: "Demasiados intentos. Espere 15 minutos." }, { status: 429 });
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  await new Promise((r) => setTimeout(r, 400));
  if (!password || !checkPassword(password)) {
    attempts.set(ip, { n: (a && Date.now() - a.t < 15 * 60000 ? a.n : 0) + 1, t: Date.now() });
    return Response.json({ error: "Contraseña incorrecta" }, { status: 401 });
  }
  attempts.delete(ip);
  await openSession();
  return Response.json({ ok: true });
}
export async function DELETE() { await closeSession(); return Response.json({ ok: true }); }
