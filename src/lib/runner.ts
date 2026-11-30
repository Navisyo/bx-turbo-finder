import "server-only";
import { after } from "next/server";
import { processRun } from "@/lib/engine/orchestrator";

/**
 * Ejecuta la búsqueda DESPUÉS de responder al navegador (la petición nunca espera a la extracción).
 * Cada invocación trabaja un tiempo acotado; si queda trabajo, releva en una nueva invocación del trabajador.
 */
export function kickRun(runId: string, origin: string) {
  after(async () => {
    try {
      const done = await processRun(runId, Number(process.env.WORKER_BUDGET_MS ?? 220000));
      if (!done) {
        await fetch(`${origin}/api/worker?run=${runId}`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` }, signal: AbortSignal.timeout(5000) }).catch(() => {});
      }
    } catch (e) { console.error("[runner]", e); }
  });
}
