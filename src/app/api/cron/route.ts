import { q1, getSetting } from "@/lib/db";
import { internalAuthorized } from "@/lib/admin";
import { startRun, processRun } from "@/lib/engine/orchestrator";
import { localTime, shouldRunNow } from "@/lib/schedule";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Búsqueda automática diaria. Toda la extracción ocurre dentro de esta petición (Vercel Cron espera la respuesta). */
export async function GET(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const schedule = await getSetting<{ hour: number; timezone: string; enabled: boolean }>("schedule");
  const last = await q1("select started_at from search_runs where trigger = 'cron' order by started_at desc limit 1");
  const lastDay = last ? localTime(new Date(last.started_at), schedule.timezone).day : null;
  const force = new URL(req.url).searchParams.get("force") === "1";
  const decision = force ? { run: true, reason: "Forzada" } : shouldRunNow(new Date(), schedule, lastDay);
  if (!decision.run) return Response.json({ started: false, reason: decision.reason });
  const { run, created, reason } = await startRun("cron");
  const done = await processRun(run.id, 250000);
  return Response.json({ started: created, run: run.id, done, reason: reason ?? decision.reason });
}
