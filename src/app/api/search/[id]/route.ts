import { getProgress, processRun } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/search/<id>            → progreso real (solo lectura, rápido).
 * GET /api/search/<id>?trabajar=1 → procesa un tramo de la búsqueda DENTRO de esta petición y devuelve el progreso.
 *
 * En Vercel una función solo tiene CPU mientras hay una petición viva esperándola, así que la búsqueda manual
 * la impulsa el propio navegador encadenando tramos. Es seguro llamarlo en paralelo: las tareas se reclaman con bloqueo.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Identificador no válido" }, { status: 400 });
  try {
    if (new URL(req.url).searchParams.get("trabajar") === "1") await processRun(id, 20000);
    return Response.json(await getProgress(id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
