import { q1, getSetting } from "@/lib/db";
import { internalAuthorized } from "@/lib/admin";
import { startRun } from "@/lib/engine/orchestrator";
import { kickRun } from "@/lib/runner";
import { localTime, shouldRunNow } from "@/lib/schedule";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!internalAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const schedule = await getSetting<{ hour: number; timezone: string; enabled: boolean }>("schedule");
  const last = await q1("select started_at from search_runs where trigger = 'cron' order by started_at desc limit 1");
  const lastDay = last ? localTime(new Date(last.started_at), schedule.timezone).day : null;
  const force = new URL(req.url).searchParams.get("force") === "1";
  const decision = force ? { run: true, reason: "Forzada" } : shouldRunNow(new Date(), schedule, lastDay);
  if (!decision.run) return Response.json({ started: false, reason: decision.reason });
  const { run, created, reason } = await startRun("cron");
  if (created) await kickRun(run.id, new URL(req.url).origin);
  return Response.json({ started: created, run: run.id, reason: reason ?? decision.reason });
}
