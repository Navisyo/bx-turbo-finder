"use client";
import { CheckCircle2, Loader2, XCircle, Clock } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function SearchProgress({ progress, note }: { progress: any; note: string | null }) {
  const f = progress.fuentes; const c = progress.contadores;
  const running = progress.estado === "en_cola" || progress.estado === "en_curso";
  const stats: [string, number][] = [
    ["Fuentes consultadas", f.consultadas], ["Fuentes pendientes", f.pendientes + f.en_curso], ["Fuentes inaccesibles", f.fallidas],
    ["Anuncios detectados", c.anuncios_detectados], ["BX Turbo confirmados", c.bx_turbo_confirmados], ["Pendientes de confirmación", c.pendientes_confirmacion + c.probables],
    ["Duplicados agrupados", c.duplicados_agrupados], ["Vehículos nuevos", c.nuevos_vehiculos], ["Reducciones de precio", c.reducciones_precio],
  ];
  return (
    <section className="card rounded-2xl p-4 sm:p-6" aria-live="polite" data-testid="search-progress" data-state={progress.estado}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          {running ? <Loader2 className="h-5 w-5 animate-spin text-rouge" aria-hidden /> : progress.estado === "completada" ? <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden /> : <XCircle className="h-5 w-5 text-rouge" aria-hidden />}
          {running ? "Buscando en toda Francia…" : progress.estado === "completada" ? "Búsqueda completada" : "La búsqueda no pudo completarse"}
        </h2>
        <p className="text-sm text-steel-400">{f.consultadas + f.fallidas} de {f.total} fuentes procesadas</p>
      </div>
      {note && <p className="mt-1 text-sm text-amber-300">{note}</p>}
      <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-9">
        {stats.map(([k, n]) => (
          <div key={k} className="rounded-xl border border-white/5 bg-graphite-900 p-2.5 sm:p-3">
            <dd className="font-display text-xl font-bold tabular-nums sm:text-2xl">{n}</dd>
            <dt className="mt-0.5 text-[10px] leading-tight text-steel-400 sm:text-xs">{k}</dt>
          </div>))}
      </dl>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {f.detalle.map((s: any) => (
          <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 px-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              {s.estado === "completada" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden /> : s.estado === "fallida" ? <XCircle className="h-4 w-4 shrink-0 text-rouge" aria-hidden /> : s.estado === "en_curso" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-steel-300" aria-hidden /> : <Clock className="h-4 w-4 shrink-0 text-steel-500" aria-hidden />}
              <span className="truncate">{s.nombre}</span>
            </span>
            <span className="shrink-0 text-xs text-steel-400">{s.estado === "fallida" ? "inaccesible" : s.estado === "pendiente" ? (s.intentos > 0 ? "reintento en cola" : "en cola") : `${s.anuncios} anuncios`}</span>
          </li>))}
      </ul>
      <p className="mt-3 text-xs text-steel-500">Cifras reales de esta búsqueda, actualizadas a medida que responde cada fuente. Si una fuente falla, las demás continúan.</p>
    </section>
  );
}
