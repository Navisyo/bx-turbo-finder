import "server-only";

/**
 * Arranca (o releva) el trabajador de una búsqueda en una invocación PROPIA de /api/worker.
 * La extracción corre dentro de esa petición —con sus 300 s completos—, nunca en segundo plano tras responder:
 * en Vercel el trabajo posterior a la respuesta se congela a los pocos segundos.
 * Aquí solo se espera lo justo para que la petición salga; el trabajador sigue aunque se corte la espera.
 */
export async function kickRun(runId: string, origin: string): Promise<void> {
  try {
    await fetch(`${origin}/api/worker?run=${runId}`, {
      method: "POST", cache: "no-store",
      headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
      signal: AbortSignal.timeout(2500),
    });
  } catch { /* la espera se corta a propósito: el trabajador ya está en marcha */ }
}
