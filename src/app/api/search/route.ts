import { startRun, getProgress } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";

/**
 * «BUSCAR EN TODA FRANCIA»: crea una búsqueda real (o devuelve la que ya está en curso) y responde al instante.
 * El trabajo lo impulsa después el navegador con GET /api/search/<id>?trabajar=1 (ver ese archivo).
 */
export async function POST() {
  try {
    const { run, created, reason } = await startRun("manual");
    return Response.json({ created, reason: reason ?? null, progress: await getProgress(run.id) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
