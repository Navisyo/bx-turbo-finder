import { q1 } from "@/lib/db";
import { getProgress } from "@/lib/engine/orchestrator";
import { kickRun } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Identificador no válido" }, { status: 400 });
  try {
    // Si el trabajador se quedó sin latido (instancia cortada), este sondeo lo reanuda.
    const stalled = await q1("update search_runs set heartbeat_at = now() where id = $1 and status in ('en_cola','en_curso') and heartbeat_at < now() - interval '75 seconds' returning id", [id]);
    if (stalled) await kickRun(id, new URL(req.url).origin);
    return Response.json(await getProgress(id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
