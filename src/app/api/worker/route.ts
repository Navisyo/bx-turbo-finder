import { internalAuthorized } from "@/lib/admin";
import { processRun } from "@/lib/engine/orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Trabajador interno (protegido): procesa la búsqueda dentro de esta petición. Quien llama debe mantener la conexión abierta. */
export async function POST(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const run = new URL(req.url).searchParams.get("run") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(run)) return Response.json({ error: "Identificador no válido" }, { status: 400 });
  try {
    return Response.json({ ok: true, done: await processRun(run, Number(process.env.WORKER_BUDGET_MS ?? 240000)) });
  } catch (e) {
    console.error("[worker]", e);
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
