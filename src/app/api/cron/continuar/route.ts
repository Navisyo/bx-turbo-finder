import { internalAuthorized } from "@/lib/admin";
import { activeRun, processRun } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Red de seguridad (25 min después de cada disparo diario): termina una búsqueda que haya quedado a medias. */
export async function GET(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const run = await activeRun();
  if (!run) return Response.json({ resumed: false, reason: "No hay ninguna búsqueda a medias" });
  return Response.json({ resumed: true, run: run.id, done: await processRun(run.id, 250000) });
}
