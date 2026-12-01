import { startRun, getProgress } from "@/lib/engine/orchestrator";
import { kickRun } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** «BUSCAR EN TODA FRANCIA»: crea una búsqueda real (o devuelve la que ya está en curso). */
export async function POST(req: Request) {
  try {
    const { run, created, reason } = await startRun("manual");
    if (created) await kickRun(run.id, new URL(req.url).origin);
    return Response.json({ created, reason: reason ?? null, progress: await getProgress(run.id) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
