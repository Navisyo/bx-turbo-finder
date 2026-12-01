import { internalAuthorized } from "@/lib/admin";
import { processRun } from "@/lib/engine/orchestrator";
import { kickRun } from "@/lib/runner";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Trabajador: procesa tareas de la búsqueda durante un tiempo acotado y, si queda trabajo, releva en otra invocación. */
export async function POST(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const url = new URL(req.url);
  const run = url.searchParams.get("run") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(run)) return Response.json({ error: "Identificador no válido" }, { status: 400 });
  try {
    const done = await processRun(run, Number(process.env.WORKER_BUDGET_MS ?? 230000));
    if (!done) await kickRun(run, url.origin);
    return Response.json({ ok: true, done });
  } catch (e) {
    console.error("[worker]", e);
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
