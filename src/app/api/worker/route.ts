import { internalAuthorized } from "@/lib/admin";
import { kickRun } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const url = new URL(req.url);
  const run = url.searchParams.get("run") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(run)) return Response.json({ error: "Identificador no válido" }, { status: 400 });
  kickRun(run, url.origin);
  return Response.json({ ok: true });
}
