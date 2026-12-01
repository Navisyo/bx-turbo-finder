"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fechaHora, eur } from "@/lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TABS = ["Resumen", "Fuentes", "Búsquedas", "Dudosos", "Duplicados", "Fuentes nuevas", "Errores", "Costes", "Configuración"] as const;
const ST: Record<string, string> = { operativa: "text-emerald-300", bloqueada: "text-rouge-soft", pendiente: "text-amber-300", inaccesible: "text-orange-300", desactivada: "text-steel-400" };

function T({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10"><table className="w-full min-w-[640px] text-left text-sm">
      <thead className="bg-graphite-800 text-xs uppercase tracking-wider text-steel-400"><tr>{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((r, i) => <tr key={i} className="border-t border-white/5 align-top">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>) : <tr><td className="px-3 py-4 text-steel-500" colSpan={head.length}>Sin datos todavía.</td></tr>}</tbody>
    </table></div>);
}

export default function Admin() {
  const [d, setD] = useState<any>(null);
  const [auth, setAuth] = useState<"cargando" | "login" | "ok" | "off">("cargando");
  const [pw, setPw] = useState(""); const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Resumen");
  const [terms, setTerms] = useState(""); const [hour, setHour] = useState(7); const [limits, setLimits] = useState<Record<string, number>>({});
  const [mergeFrom, setMergeFrom] = useState(""); const [mergeInto, setMergeInto] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/data", { cache: "no-store" });
    const j = await r.json();
    if (r.status === 503) { setAuth("off"); setMsg(j.error); return; }
    if (r.status === 401) { setAuth("login"); return; }
    setD(j); setAuth("ok");
    setTerms((j.settings.extra_search_terms ?? []).join("\n")); setHour(j.settings.schedule.hour); setLimits(j.settings.limits);
  }, []);
  // Carga inicial de datos del panel.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function act(body: any, ok = "Hecho") {
    setMsg(null);
    const r = await fetch("/api/admin/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    setMsg(r.ok ? (j.reason ?? ok) : j.error);
    await load();
    if (r.ok && body.action === "start_search" && j.run) {
      // El navegador impulsa la búsqueda por tramos (ver /api/search/[id]).
      for (let i = 0; i < 80; i++) {
        try {
          const p = await (await fetch(`/api/search/${j.run}?trabajar=1`, { cache: "no-store" })).json();
          setMsg(`Búsqueda ${p.estado}: ${p.fuentes.consultadas + p.fuentes.fallidas} de ${p.fuentes.total} fuentes, ${p.contadores.anuncios_detectados} anuncios`);
          if (p.estado !== "en_cola" && p.estado !== "en_curso") break;
        } catch { await new Promise((res) => setTimeout(res, 3000)); }
      }
      await load();
    }
  }
  async function login(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { setPw(""); await load(); } else setMsg((await r.json()).error);
  }

  if (auth === "cargando") return <main className="p-8 text-steel-400">Cargando…</main>;
  if (auth === "off") return <main className="mx-auto max-w-md p-8"><h1 className="font-display text-2xl font-bold">Administración</h1><p className="mt-3 text-sm text-amber-300">{msg}</p></main>;
  if (auth === "login") return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <h1 className="font-display text-2xl font-bold">Administración</h1>
      <p className="mt-1 text-sm text-steel-400">BX Turbo Finder — acceso privado</p>
      <form onSubmit={login} className="mt-6 space-y-3">
        <label className="block text-sm text-steel-300">Contraseña<input type="password" autoComplete="current-password" className="field mt-1" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        <button className="btn btn-primary w-full">Entrar</button>
        {msg && <p role="alert" className="text-sm text-rouge-soft">{msg}</p>}
      </form>
    </main>);

  const active = d.runs.find((r: any) => r.status === "en_cola" || r.status === "en_curso");

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-display text-2xl font-bold">Panel de administración</h1><p className="text-sm text-steel-400">Base de datos: {d.config.database} · Traducción: {d.config.translation_provider} · IA: {d.config.ai_provider}</p></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!!active} onClick={() => act({ action: "start_search" }, "Búsqueda lanzada")}>{active ? "Búsqueda en curso…" : "Lanzar búsqueda manual"}</button>
          <button className="btn btn-ghost" onClick={load}>Actualizar</button>
          <Link className="btn btn-ghost" href="/">Ver sitio</Link>
          <button className="btn btn-ghost" onClick={async () => { await fetch("/api/admin/login", { method: "DELETE" }); setAuth("login"); }}>Salir</button>
        </div>
      </div>
      {msg && <p role="status" className="mt-3 rounded-lg border border-white/10 bg-graphite-800 px-3 py-2 text-sm">{msg}</p>}
      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-white/10" role="tablist">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-11 whitespace-nowrap px-3 text-sm ${tab === t ? "border-b-2 border-rouge font-semibold text-white" : "text-steel-400"}`}>{t}</button>)}
      </div>
      <div className="mt-5 space-y-6">
        {tab === "Resumen" && (<>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[["BX Turbo confirmados", d.counts.confirmados], ["Dudosos", d.counts.dudosos], ["Anuncios guardados", d.counts.anuncios], ["Descartados", d.counts.descartados], ["Traducciones en caché", d.counts.traducciones], ["Precios registrados", d.counts.precios]].map(([k, n]) => (
              <div key={k as string} className="card rounded-xl p-3"><p className="font-display text-2xl font-bold">{n as number}</p><p className="text-xs text-steel-400">{k as string}</p></div>))}
          </div>
          <h2 className="font-display text-lg font-semibold">Rendimiento por fuente</h2>
          <T head={["Fuente", "Consultas", "Correctas", "Duración media", "Anuncios por consulta"]} rows={d.perf.map((p: any) => [p.name, p.consultas, `${p.correctas} (${Math.round((p.correctas / p.consultas) * 100)} %)`, `${(p.ms_medio / 1000).toFixed(1)} s`, p.anuncios_medio])} />
          <h2 className="font-display text-lg font-semibold">Consultas ejecutadas (evidencia)</h2>
          <T head={["Fuente", "Consulta", "HTTP", "Resultados", "Sin cambios", "Última vez"]} rows={d.queries.map((q: any) => [q.source_name, <span key="u" className="break-all text-xs">{q.label}<br /><span className="text-steel-500">{q.url}</span></span>, q.last_status, q.results_count, `${q.unchanged_count}×`, fechaHora(q.last_fetched_at)])} />
        </>)}
        {tab === "Fuentes" && <T head={["Fuente", "Estado", "Última comprobación", "Notas de acceso", "Activa"]} rows={d.sources.map((s: any) => [
          <span key="n"><strong>{s.name}</strong><br /><span className="text-xs text-steel-500">{s.domain} · {s.kind}{s.discovered ? " · descubierta" : ""}</span></span>,
          <span key="s" className={`font-semibold ${ST[s.enabled || s.status !== "operativa" ? s.status : "desactivada"]}`}>{s.enabled || s.status !== "operativa" ? s.status : "desactivada"}{s.consecutive_failures > 0 ? ` (${s.consecutive_failures} fallos)` : ""}</span>,
          s.health ? <span key="h" className="text-xs">{fechaHora(s.health.checked_at)}<br />{s.health.ok ? `Correcta · ${s.health.listings_found} anuncios · ${(s.health.duration_ms / 1000).toFixed(1)} s` : <span className="text-rouge-soft">{s.health.error}</span>}</span> : <span className="text-xs text-steel-500">Nunca consultada</span>,
          <span key="a" className="block max-w-md text-xs text-steel-400">{s.access_notes}</span>,
          s.adapter && s.status !== "bloqueada" ? <button key="t" className="btn btn-ghost !min-h-9" onClick={() => act({ action: "toggle_source", id: s.id, enabled: !s.enabled })}>{s.enabled ? "Desactivar" : "Activar"}</button> : <span key="x" className="text-xs text-steel-500">No integrable</span>,
        ])} />}
        {tab === "Búsquedas" && <T head={["Inicio", "Origen", "Estado", "Fuentes", "Anuncios", "Confirmados", "Nuevos", "Duplicados", "Rebajas", "Coste"]} rows={d.runs.map((r: any) => [
          fechaHora(r.started_at), r.trigger, r.status, r.report?.fuentes ? `${r.report.fuentes.consultadas}/${r.report.fuentes.total}${r.report.fuentes.fallidas ? ` (${r.report.fuentes.fallidas} inaccesibles)` : ""}` : "—",
          r.stats?.anuncios_detectados ?? "—", r.stats?.bx_turbo_confirmados ?? "—", r.stats?.nuevos_vehiculos ?? "—", r.stats?.duplicados_agrupados ?? "—", r.stats?.reducciones_precio ?? "—", `${(r.cost_usd ?? 0).toFixed(4)} $`])} />}
        {tab === "Dudosos" && <T head={["Vehículo", "Datos", "Motivos de la clasificación", "Decisión"]} rows={d.doubtful.map((v: any) => [
          <span key="t"><a className="font-semibold underline" href={v.url} target="_blank" rel="noopener noreferrer">{v.title_fr}</a><br /><span className="text-xs text-steel-500">{v.classification} · confianza {Math.round(v.confidence * 100)} %{v.manual_override ? " · revisado" : ""}</span></span>,
          <span key="d" className="text-xs">{[v.year, v.mileage_km && `${v.mileage_km} km`, v.fuel, eur(v.price_eur), v.location].filter(Boolean).join(" · ")}</span>,
          <ul key="r" className="max-w-sm list-disc pl-4 text-xs text-steel-400">{(v.reasons ?? []).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>,
          <span key="a" className="flex flex-wrap gap-1"><button className="btn btn-ghost !min-h-9" onClick={() => act({ action: "classify_vehicle", id: v.id, classification: "confirmado" })}>Confirmar Turbo D</button><button className="btn btn-ghost !min-h-9" onClick={() => act({ action: "classify_vehicle", id: v.id, classification: "no_relevante" })}>No relevante</button></span>])} />}
        {tab === "Duplicados" && (<>
          <T head={["Anuncio agrupado", "Coincide con", "Puntuación y evidencias", "Estado", "Acción"]} rows={d.clusters.map((c: any) => [
            <span key="a"><a className="underline" href={c.a_url} target="_blank" rel="noopener noreferrer">{c.a_title}</a><br /><span className="text-xs text-steel-500">{c.a_source} · {eur(c.a_price) ?? "s/p"}</span></span>,
            <span key="b"><a className="underline" href={c.b_url} target="_blank" rel="noopener noreferrer">{c.b_title ?? "—"}</a><br /><span className="text-xs text-steel-500">{c.b_source} · {eur(c.b_price) ?? "s/p"}</span></span>,
            <span key="e" className="text-xs"><strong>{c.score}</strong> — {(c.evidence ?? []).join("; ")}</span>, c.status,
            c.status === "separado" ? "—" : <span key="x" className="flex flex-wrap gap-1"><button className="btn btn-ghost !min-h-9" onClick={() => act({ action: "split_listing", listingId: c.listing_id }, "Anuncio separado")}>Separar</button>{c.status === "auto" && <button className="btn btn-ghost !min-h-9" onClick={() => act({ action: "confirm_cluster", id: c.id })}>Validar</button>}</span>])} />
          <div className="card flex flex-wrap items-end gap-2 rounded-xl p-3 text-sm">
            <label className="flex-1">Fusionar vehículo (id)<input className="field mt-1" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} placeholder="uuid origen" /></label>
            <label className="flex-1">dentro de (id)<input className="field mt-1" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} placeholder="uuid destino" /></label>
            <button className="btn btn-ghost" onClick={() => act({ action: "merge_vehicles", from: mergeFrom.trim(), into: mergeInto.trim() }, "Vehículos fusionados")}>Fusionar manualmente</button>
          </div>
        </>)}
        {tab === "Fuentes nuevas" && <T head={["Dominio", "Detectado vía", "Estado", "Evaluación", "Acción"]} rows={d.candidates.map((c: any) => [
          <span key="d"><strong>{c.domain}</strong><br /><span className="text-xs text-steel-500">{c.mentions} menciones · calidad {c.quality_score != null ? Math.round(c.quality_score * 100) + " %" : "—"}</span></span>, <span key="v" className="text-xs">{c.found_via}</span>, c.status,
          <span key="n" className="block max-w-sm text-xs text-steel-400">{c.notes ?? "Pendiente de evaluar en la próxima búsqueda."}{c.http_status ? ` (HTTP ${c.http_status})` : ""}</span>,
          <span key="a" className="flex flex-wrap gap-1">{c.status === "integrable" && <button className="btn btn-ghost !min-h-9" onClick={() => { const url = prompt(`URL pública del listado de Citroën BX en ${c.domain}:`); if (url) act({ action: "candidate", id: c.id, status: "integrar", url }, "Fuente integrada: se consultará en la próxima búsqueda"); }}>Integrar</button>}{c.status !== "descartado" && c.status !== "integrado" && <button className="btn btn-ghost !min-h-9" onClick={() => act({ action: "candidate", id: c.id, status: "descartado" })}>Descartar</button>}</span>])} />}
        {tab === "Errores" && <T head={["Fecha", "Fuente", "Fase", "Mensaje", "URL"]} rows={d.errors.map((e: any) => [fechaHora(e.created_at), e.source_name ?? "—", e.stage, <span key="m" className="text-xs">{e.message}</span>, <span key="u" className="block max-w-xs break-all text-xs text-steel-500">{e.url ?? "—"}</span>])} />}
        {tab === "Costes" && (<>
          <div className="grid gap-3 sm:grid-cols-3">{d.usageTotals.length ? d.usageTotals.map((u: any) => <div key={u.provider} className="card rounded-xl p-3"><p className="font-display text-2xl font-bold">{u.coste.toFixed(4)} $</p><p className="text-xs text-steel-400">{u.provider} · {u.llamadas} llamadas · {u.unidades.toLocaleString("es-ES")} caracteres</p></div>) : <p className="text-sm text-steel-400">Sin consumo de APIs registrado.</p>}</div>
          <p className="text-xs text-steel-500">Las fuentes se consultan por HTTP directo (0 $). MyMemory es gratuito con cuota diaria; con ANTHROPIC_API_KEY el coste se estima por tokens. Límites diarios en «Configuración».</p>
          <T head={["Día", "Proveedor", "Operación", "Llamadas", "Caracteres", "Coste"]} rows={d.usageDaily.map((u: any) => [u.dia, u.provider, u.operation, u.llamadas, u.unidades.toLocaleString("es-ES"), `${u.coste.toFixed(4)} $`])} />
        </>)}
        {tab === "Configuración" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card space-y-3 rounded-xl p-4">
              <h2 className="font-display text-lg font-semibold">Horario automático</h2>
              <label className="block text-sm">Hora diaria (Europe/Paris)<select className="field mt-1" value={hour} onChange={(e) => setHour(Number(e.target.value))}>{[5, 6, 7, 8].map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></label>
              <p className="text-xs text-steel-500">Vercel Cron dispara a las 05:00 y 06:00 UTC; el servidor ejecuta solo el disparo que coincide con la hora de París elegida (verano/invierno). Otras horas requieren editar vercel.json. CRON_SECRET: {d.config.cron_secret ? "configurado" : "NO configurado"}.</p>
              <div className="flex gap-2"><button className="btn btn-primary" onClick={() => act({ action: "set_schedule", hour, enabled: true }, "Horario guardado")}>Guardar y activar</button><button className="btn btn-ghost" onClick={() => act({ action: "set_schedule", hour, enabled: false }, "Automatización desactivada")}>Desactivar</button></div>
              <p className="text-sm">Estado: {d.settings.schedule.enabled ? `activa a las ${String(d.settings.schedule.hour).padStart(2, "0")}:00` : "desactivada"}</p>
            </section>
            <section className="card space-y-3 rounded-xl p-4">
              <h2 className="font-display text-lg font-semibold">Límites y presupuesto</h2>
              <div className="grid grid-cols-2 gap-2">{Object.entries(limits).map(([k, v]) => <label key={k} className="text-xs text-steel-400">{k}<input className="field mt-1" inputMode="decimal" value={v} onChange={(e) => setLimits((l) => ({ ...l, [k]: e.target.value as any }))} /></label>)}</div>
              <button className="btn btn-primary" onClick={() => act({ action: "set_limits", limits }, "Límites guardados")}>Guardar límites</button>
            </section>
            <section className="card space-y-3 rounded-xl p-4 lg:col-span-2">
              <h2 className="font-display text-lg font-semibold">Términos de búsqueda</h2>
              <p className="text-xs text-steel-400">Términos base (src/config/variants.ts): {d.config.search_terms.join(" · ")}</p>
              <label className="block text-sm">Términos adicionales (uno por línea)<textarea className="field mt-1 !h-32 py-2" value={terms} onChange={(e) => setTerms(e.target.value)} /></label>
              <button className="btn btn-primary" onClick={() => act({ action: "set_terms", terms: terms.split("\n") }, "Términos guardados")}>Guardar términos</button>
              <h3 className="pt-2 text-sm font-semibold">Denominaciones históricas</h3>
              <ul className="text-xs text-steel-400">{d.config.historical_names.map((h: any) => <li key={h.name}>{h.verified ? "✓" : "?"} <strong>{h.name}</strong> — {h.note}</li>)}</ul>
            </section>
          </div>)}
      </div>
    </main>
  );
}
