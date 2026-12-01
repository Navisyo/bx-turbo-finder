"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { motion } from "framer-motion";
import { Search, Loader2, SlidersHorizontal, MapPinned, LayoutGrid, Scale, Sparkles, ShieldCheck, X } from "lucide-react";
import { type Vehicle, eur, fechaHora, flags, versionTag, conditionTag, title, within, NI } from "@/lib/format";
import VehicleCard from "./VehicleCard";
import DetailModal from "./DetailModal";
import CompareModal from "./CompareModal";
import SearchProgress from "./SearchProgress";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="h-[420px] animate-pulse rounded-2xl bg-graphite-800" /> });

/* eslint-disable @typescript-eslint/no-explicit-any */
type Filters = { pmin: string; pmax: string; ymin: string; ymax: string; kmax: string; version: string; region: string; dept: string; seller: string; cond: string; since: string; source: string; onlyNew: boolean; onlyDrops: boolean; onlyFav: boolean; withdrawn: boolean; sort: string };
const F0: Filters = { pmin: "", pmax: "", ymin: "", ymax: "", kmax: "", version: "", region: "", dept: "", seller: "", cond: "", since: "", source: "", onlyNew: false, onlyDrops: false, onlyFav: false, withdrawn: false, sort: "precio_asc" };

const STATUS_STYLE: Record<string, string> = { operativa: "bg-emerald-500/15 text-emerald-300", bloqueada: "bg-rouge/15 text-rouge-soft", pendiente: "bg-amber-400/15 text-amber-300", inaccesible: "bg-orange-500/15 text-orange-300", desactivada: "bg-steel-500/20 text-steel-300" };
const STATUS_LABEL: Record<string, string> = { operativa: "Operativa", bloqueada: "Bloqueada por la fuente", pendiente: "Pendiente de integración", inaccesible: "Temporalmente inaccesible", desactivada: "Desactivada" };

function sortVehicles(list: Vehicle[], sort: string) {
  const byPrice = (a: Vehicle, b: Vehicle, dir: number) => (a.price_eur == null ? 1 : b.price_eur == null ? -1 : dir * (a.price_eur - b.price_eur)); // sin precio: siempre al final
  const s = [...list];
  if (sort === "precio_desc") s.sort((a, b) => byPrice(a, b, -1));
  else if (sort === "recientes") s.sort((a, b) => new Date(b.published_at ?? b.first_seen_at).getTime() - new Date(a.published_at ?? a.first_seen_at).getTime());
  else if (sort === "km") s.sort((a, b) => (a.mileage_km ?? 1e9) - (b.mileage_km ?? 1e9));
  else s.sort((a, b) => byPrice(a, b, 1));
  return s;
}

export default function Home() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<any>(null);
  const [note, setNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [f, setF] = useState<Filters>(F0);
  const [showFilters, setShowFilters] = useState(false);
  const [view, setView] = useState<"grid" | "map">("grid");
  const [open, setOpen] = useState<Vehicle | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const pumping = useRef<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/vehicles", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Error al cargar los datos");
      setData(j); setError(null);
      return j;
    } catch (e) { setError((e as Error).message); return null; }
  }, []);

  const follow = useCallback((id: string) => {
    if (poll.current) clearInterval(poll.current);
    // Impulso: cada petición procesa un tramo real de la búsqueda en el servidor; se encadenan hasta terminar.
    (async () => {
      pumping.current = id;
      for (let i = 0; i < 80 && pumping.current === id; i++) {
        try {
          const p = await (await fetch(`/api/search/${id}?trabajar=1`, { cache: "no-store" })).json();
          if (p.estado && p.estado !== "en_cola" && p.estado !== "en_curso") break;
        } catch { await new Promise((r) => setTimeout(r, 3000)); }
      }
    })();
    poll.current = setInterval(async () => {
      try {
        const p = await (await fetch(`/api/search/${id}`, { cache: "no-store" })).json();
        if (p.error) return;
        setProgress(p);
        await load(); // los resultados aparecen progresivamente
        if (p.estado !== "en_cola" && p.estado !== "en_curso") { clearInterval(poll.current!); poll.current = null; }
      } catch { /* reintenta en el siguiente sondeo */ }
    }, 2500);
  }, [load]);

  useEffect(() => {
    // Carga inicial y reanudación del seguimiento si ya hay una búsqueda en curso.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().then((j) => { const lr = j?.meta?.last_run; if (lr && (lr.status === "en_cola" || lr.status === "en_curso")) follow(lr.id); });
    return () => { if (poll.current) clearInterval(poll.current); pumping.current = null; };
  }, [load, follow]);

  const running = starting || (progress && (progress.estado === "en_cola" || progress.estado === "en_curso"));

  async function startSearch() {
    if (running) return; // evita búsquedas duplicadas por pulsaciones repetidas
    setStarting(true); setNote(null);
    try {
      const r = await fetch("/api/search", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "No se pudo iniciar la búsqueda");
      setProgress(j.progress); setNote(j.created ? null : j.reason);
      if (j.progress.estado === "en_cola" || j.progress.estado === "en_curso") follow(j.progress.id); else await load();
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    } catch (e) { setError((e as Error).message); }
    finally { setStarting(false); }
  }

  async function toggleFavorite(v: Vehicle) {
    const fav = !v.favorite;
    setData((d: any) => ({ ...d, vehicles: d.vehicles.map((x: Vehicle) => (x.id === v.id ? { ...x, favorite: fav } : x)) }));
    setOpen((o) => (o && o.id === v.id ? { ...o, favorite: fav } : o));
    await fetch("/api/favorites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vehicleId: v.id, favorite: fav }) }).catch(() => {});
  }
  const toggleCompare = (id: string) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 4 ? c : [...c, id]));

  const all: Vehicle[] = useMemo(() => data?.vehicles ?? [], [data]);
  const options = useMemo(() => {
    const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "es"));
    return {
      regions: uniq(all.map((v) => v.region)), depts: uniq(all.map((v) => (v.department_code ? `${v.department_code}${v.department ? ` · ${v.department}` : ""}` : null))),
      versions: uniq(all.map(versionTag)), sources: uniq(all.flatMap((v) => (v.listings ?? []).map((l: any) => l.source_name))), conds: uniq(all.map(conditionTag)),
    };
  }, [all]);

  const filtered = useMemo(() => {
    const n = (s: string) => (s.trim() === "" ? null : Number(s));
    return all.filter((v) => {
      if (!f.withdrawn && v.availability === "retirado") return false;
      if (n(f.pmin) != null && (v.price_eur == null || v.price_eur < n(f.pmin)!)) return false;
      if (n(f.pmax) != null && (v.price_eur == null || v.price_eur > n(f.pmax)!)) return false;
      if (n(f.ymin) != null && (v.year == null || v.year < n(f.ymin)!)) return false;
      if (n(f.ymax) != null && (v.year == null || v.year > n(f.ymax)!)) return false;
      if (n(f.kmax) != null && (v.mileage_km == null || v.mileage_km > n(f.kmax)!)) return false;
      if (f.version && versionTag(v) !== f.version) return false;
      if (f.region && v.region !== f.region) return false;
      if (f.dept && v.department_code !== f.dept.split(" · ")[0]) return false;
      if (f.seller && v.seller_type !== f.seller) return false;
      if (f.cond && conditionTag(v) !== f.cond) return false;
      if (f.since && !within(v.published_at ?? v.first_seen_at, Number(f.since) * 24)) return false;
      if (f.source && !(v.listings ?? []).some((l: any) => l.source_name === f.source)) return false;
      if (f.onlyNew && !flags(v).nuevo) return false;
      if (f.onlyDrops && !flags(v).rebajado) return false;
      if (f.onlyFav && !v.favorite) return false;
      return true;
    });
  }, [all, f]);

  const confirmed = useMemo(() => sortVehicles(filtered.filter((v) => v.classification === "confirmado"), f.sort), [filtered, f.sort]);
  const pending = useMemo(() => sortVehicles(filtered.filter((v) => v.classification !== "confirmado"), f.sort), [filtered, f.sort]);
  const opps = useMemo(() => (data?.opportunities ?? []).map((o: any) => ({ ...o, v: all.find((v) => v.id === o.id) })).filter((o: any) => o.v), [data, all]);
  const activeFilters = (Object.keys(F0) as (keyof Filters)[]).filter((k) => k !== "sort" && f[k] !== F0[k]).length;
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const meta = data?.meta;
  const cardProps = (v: Vehicle, i: number) => ({ v, index: i, compared: compare.includes(v.id), onCompare: () => toggleCompare(v.id), onFavorite: () => toggleFavorite(v), onOpen: () => setOpen(v) });

  return (
    <div className="min-h-dvh">
      {/* HERO */}
      <header className="relative isolate flex min-h-[92dvh] flex-col overflow-hidden bg-graphite-900">
        {/* Móvil: la foto ocupa la mitad superior con el coche entero; escritorio: fondo a sangre con el coche a la derecha. */}
        <div className="absolute inset-x-0 top-0 -z-20 h-[42dvh] sm:inset-y-0 sm:left-[24%] sm:h-full lg:left-[34%]">
          <Image src="/hero/bx-turbo-diesel.jpg" alt="Citroën BX 17 TZD Turbo Diesel de 1992, vista tres cuartos delantera" fill priority sizes="100vw" className="object-cover object-[55%_70%] sm:object-[35%_70%]" />
        </div>
        <div className="absolute inset-x-0 top-0 -z-10 h-28 bg-gradient-to-b from-graphite-950/80 to-transparent" />
        <div className="absolute inset-x-0 top-[18dvh] -z-10 h-[24.5dvh] bg-gradient-to-b from-transparent via-graphite-900/70 to-graphite-900 sm:hidden" />
        <div className="absolute inset-y-0 left-[24%] -z-10 hidden w-[45%] bg-gradient-to-r from-graphite-900 via-graphite-900/70 to-transparent sm:block lg:left-[34%] lg:w-[30%]" />
        <div className="absolute inset-x-0 bottom-0 -z-10 hidden h-1/3 bg-gradient-to-t from-graphite-900 to-transparent sm:block" />
        <nav className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4 sm:px-8 sm:py-6" aria-label="Principal">
          <a href="#" className="flex items-center gap-2.5 font-display text-sm font-bold tracking-[0.2em] sm:text-base">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-rouge text-xs font-extrabold tracking-normal">BX</span>
            <span>TURBO FINDER <span className="text-steel-400">· FRANCIA</span></span>
          </a>
          <div className="hidden gap-6 text-sm text-steel-300 sm:flex">
            <a href="#resultados" className="hover:text-white">Vehículos</a><a href="#oportunidades" className="hover:text-white">Oportunidades</a><a href="#cobertura" className="hover:text-white">Cobertura</a>
          </div>
        </nav>
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-end px-4 pb-12 sm:justify-center sm:px-8 sm:pb-24">
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="mb-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.3em] text-rouge-soft">
            <span className="h-px w-10 bg-rouge" aria-hidden />Citroën BX Turbo Diesel · 1988-1994
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1 }} className="metal-text max-w-3xl font-display text-[2rem] font-extrabold uppercase leading-[1.05] tracking-tight sm:text-5xl lg:max-w-2xl lg:text-6xl">
            Tu próximo Citroën BX Turbo está en Francia.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.25 }} className="mt-5 max-w-xl text-base text-steel-300 sm:text-xl">
            Buscamos en toda Francia para que tú no tengas que hacerlo.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.4 }} className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
            <button type="button" onClick={startSearch} disabled={!!running} data-testid="search-button"
              className="btn btn-primary !min-h-14 w-full !rounded-xl !px-8 !text-base font-display tracking-wider shadow-[0_10px_40px_-10px_rgba(226,0,26,0.7)] hover:-translate-y-0.5 sm:w-auto">
              {running ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Search className="h-5 w-5" aria-hidden />}
              {running ? "BUSCANDO EN TODA FRANCIA…" : "BUSCAR EN TODA FRANCIA"}
            </button>
            <p className="text-sm text-steel-400">
              {meta?.last_success_at ? <>Última búsqueda completada: <span className="text-steel-100">{fechaHora(meta.last_success_at)}</span><br className="sm:hidden" /> · </> : null}
              Búsqueda automática diaria a las {String(meta?.schedule?.hour ?? 7).padStart(2, "0")}:00 (París)
            </p>
          </motion.div>
          {data && (
            <dl className="mt-8 grid max-w-xl grid-cols-3 gap-3 border-t border-white/10 pt-5 text-sm">
              <div><dd className="font-display text-2xl font-bold sm:text-3xl" data-testid="count-confirmed">{all.filter((v) => v.classification === "confirmado" && v.availability !== "retirado").length}</dd><dt className="text-steel-400">BX Turbo confirmados</dt></div>
              <div><dd className="font-display text-2xl font-bold sm:text-3xl">{all.filter((v) => v.classification !== "confirmado" && v.availability !== "retirado").length}</dd><dt className="text-steel-400">Pendientes de confirmar</dt></div>
              <div><dd className="font-display text-2xl font-bold sm:text-3xl">{meta.median_price ? eur(meta.median_price) : "—"}</dd><dt className="text-steel-400">Precio mediano</dt></div>
            </dl>
          )}
        </div>
        <p className="absolute bottom-2 right-3 max-w-[92%] text-right text-[10px] leading-tight text-steel-500">Imagen ilustrativa (no es un vehículo en venta): BX 17 TZD Turbo Diesel, 1992. Foto: Charlie / Wikimedia Commons, CC BY 2.0.</p>
      </header>

      <main className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-8 sm:py-14" ref={resultsRef}>
        {error && <div role="alert" className="rounded-xl border border-rouge/40 bg-rouge/10 p-4 text-sm">{error}</div>}
        {progress && <SearchProgress progress={progress} note={note} />}

        {/* OPORTUNIDADES */}
        {opps.length > 0 && (
          <section id="oportunidades" aria-labelledby="h-opp">
            <h2 id="h-opp" className="flex items-center gap-2 font-display text-2xl font-bold sm:text-3xl"><Sparkles className="h-6 w-6 text-rouge" aria-hidden />Mejores oportunidades</h2>
            <p className="mt-1 max-w-3xl text-sm text-steel-400">Selección automática entre los BX Turbo confirmados y disponibles. Criterios: precio frente a la mediana, kilometraje, rebajas de precio, y menciones del vendedor al control técnico y al mantenimiento. No sustituye a una inspección del vehículo.</p>
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              {opps.map((o: any) => (
                <button key={o.id} type="button" onClick={() => setOpen(o.v)} className="card rounded-2xl p-4 text-left transition hover:border-rouge/60">
                  <p className="font-display text-2xl font-bold">{eur(o.v.price_eur)}</p>
                  <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-steel-100">{title(o.v)}</p>
                  <p className="text-xs text-steel-400">{[o.v.year, o.v.mileage_km && `${o.v.mileage_km.toLocaleString("es-ES")} km`, o.v.location].filter(Boolean).join(" · ")}</p>
                  <ul className="mt-3 space-y-1 text-xs text-steel-300">{o.why.map((w: string) => <li key={w} className="flex gap-1.5"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />{w}</li>)}</ul>
                </button>))}
            </div>
          </section>
        )}

        {/* RESULTADOS */}
        <section id="resultados" aria-labelledby="h-res" className="scroll-mt-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="h-res" className="font-display text-2xl font-bold sm:text-3xl">BX Turbo confirmados</h2>
              <p className="mt-1 text-sm text-steel-400">{data ? `${confirmed.length} ${confirmed.length === 1 ? "vehículo" : "vehículos"} · anuncios reales, del precio más bajo al más alto` : "Cargando…"}</p>
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <button type="button" className="btn btn-ghost flex-1 sm:flex-none" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} aria-controls="filtros"><SlidersHorizontal className="h-4 w-4" aria-hidden />Filtros{activeFilters ? ` (${activeFilters})` : ""}</button>
              <button type="button" className="btn btn-ghost flex-1 sm:flex-none" onClick={() => setView(view === "grid" ? "map" : "grid")}>{view === "grid" ? <><MapPinned className="h-4 w-4" aria-hidden />Mapa</> : <><LayoutGrid className="h-4 w-4" aria-hidden />Lista</>}</button>
              <label className="sr-only" htmlFor="orden">Ordenar por</label>
              <select id="orden" className="field !w-full sm:!w-auto" value={f.sort} onChange={set("sort")}>
                <option value="precio_asc">Precio: de menor a mayor</option><option value="precio_desc">Precio: de mayor a menor</option><option value="recientes">Más recientes</option><option value="km">Menos kilómetros</option>
              </select>
            </div>
          </div>

          {showFilters && (
            <form id="filtros" className="card mt-4 grid grid-cols-2 gap-3 rounded-2xl p-4 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => e.preventDefault()}>
              {([["pmin", "Precio mín. (€)"], ["pmax", "Precio máx. (€)"], ["ymin", "Año desde"], ["ymax", "Año hasta"], ["kmax", "Km máximo"]] as [keyof Filters, string][]).map(([k, label]) => (
                <label key={k} className="text-xs text-steel-400">{label}<input className="field mt-1" inputMode="numeric" pattern="[0-9]*" value={f[k] as string} onChange={set(k)} /></label>))}
              <label className="text-xs text-steel-400">Versión<select className="field mt-1" value={f.version} onChange={set("version")}><option value="">Todas</option>{options.versions.map((o) => <option key={o}>{o}</option>)}</select></label>
              <label className="text-xs text-steel-400">Región<select className="field mt-1" value={f.region} onChange={set("region")}><option value="">Todas</option>{options.regions.map((o) => <option key={o}>{o}</option>)}</select></label>
              <label className="text-xs text-steel-400">Departamento<select className="field mt-1" value={f.dept} onChange={set("dept")}><option value="">Todos</option>{options.depts.map((o) => <option key={o}>{o}</option>)}</select></label>
              <label className="text-xs text-steel-400">Vendedor<select className="field mt-1" value={f.seller} onChange={set("seller")}><option value="">Todos</option><option value="particular">Particular</option><option value="profesional">Profesional</option></select></label>
              <label className="text-xs text-steel-400">Estado del vehículo<select className="field mt-1" value={f.cond} onChange={set("cond")}><option value="">Todos</option>{options.conds.map((o) => <option key={o}>{o}</option>)}</select></label>
              <label className="text-xs text-steel-400">Publicación<select className="field mt-1" value={f.since} onChange={set("since")}><option value="">Cualquier fecha</option><option value="1">Últimas 24 h</option><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option></select></label>
              <label className="text-xs text-steel-400">Fuente<select className="field mt-1" value={f.source} onChange={set("source")}><option value="">Todas</option>{options.sources.map((o) => <option key={o}>{o}</option>)}</select></label>
              <div className="col-span-2 flex flex-wrap gap-x-5 gap-y-2 text-sm sm:col-span-3 lg:col-span-5">
                {([["onlyNew", "Solo anuncios nuevos"], ["onlyDrops", "Solo precios reducidos"], ["onlyFav", "Solo favoritos"], ["withdrawn", "Mostrar vendidos o retirados"]] as [keyof Filters, string][]).map(([k, label]) => (
                  <label key={k} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-[#e2001a]" checked={f[k] as boolean} onChange={set(k)} />{label}</label>))}
              </div>
              <button type="button" className="btn btn-ghost col-span-2 sm:col-span-3 lg:col-span-1" onClick={() => setF({ ...F0, sort: f.sort })}><X className="h-4 w-4" aria-hidden />Limpiar filtros</button>
            </form>
          )}

          {view === "map" ? (
            <div className="mt-5">
              <MapView vehicles={[...confirmed, ...pending]} onOpen={setOpen} />
              <p className="mt-2 text-xs text-steel-500"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-rouge" />Confirmado <span className="ml-3 mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Pendiente de confirmación · {[...confirmed, ...pending].filter((v) => v.lat != null).length} de {confirmed.length + pending.length} vehículos tienen ubicación publicada.</p>
            </div>
          ) : !data ? (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-graphite-800" />)}</div>
          ) : confirmed.length === 0 ? (
            <div className="card mt-5 rounded-2xl p-8 text-center" data-testid="empty-state">
              <p className="font-display text-xl font-semibold">0 vehículos confirmados{activeFilters ? " con estos filtros" : ""}</p>
              <p className="mx-auto mt-2 max-w-lg text-sm text-steel-400">{activeFilters ? "Pruebe a ampliar o limpiar los filtros." : meta?.last_run ? "La última búsqueda no encontró ningún BX Turbo Diesel confirmado en las fuentes accesibles. No se muestran anuncios inventados: vuelva a buscar más tarde." : "Todavía no se ha realizado ninguna búsqueda. Pulse «Buscar en toda Francia» para lanzar la primera."}</p>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="confirmed-grid">{confirmed.map((v, i) => <VehicleCard key={v.id} {...cardProps(v, i)} />)}</div>
          )}
        </section>

        {/* PENDIENTES */}
        {view === "grid" && pending.length > 0 && (
          <section id="pendientes" aria-labelledby="h-pen">
            <div className="hairline mb-10" />
            <h2 id="h-pen" className="font-display text-2xl font-bold sm:text-3xl">Pendientes de confirmación</h2>
            <p className="mt-1 max-w-3xl text-sm text-steel-400">{pending.length} Citroën BX cuyo anuncio no permite verificar la motorización (por ejemplo, «BX diésel» sin precisar si es Turbo D o atmosférico). Se muestran aparte y nunca se mezclan con los confirmados. Consulte el anuncio original o pregunte al vendedor.</p>
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="pending-grid">{pending.map((v, i) => <VehicleCard key={v.id} {...cardProps(v, i)} />)}</div>
          </section>
        )}

        {/* COBERTURA */}
        {meta && (
          <section id="cobertura" aria-labelledby="h-cob">
            <div className="hairline mb-10" />
            <h2 id="h-cob" className="font-display text-2xl font-bold sm:text-3xl">Cobertura y transparencia</h2>
            <p className="mt-1 max-w-3xl text-sm text-steel-400">Solo se consultan fuentes públicas que lo permiten. Cuando un portal bloquea el acceso automatizado, no se elude su protección: sus anuncios solo aparecen si un agregador autorizado los indexa.</p>
            <ul className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {meta.sources.map((s: any) => (
                <li key={s.id} className="card min-w-0 rounded-xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 truncate font-semibold">{s.name}</span><span className={`chip ${STATUS_STYLE[s.status] ?? ""}`}>{STATUS_LABEL[s.status] ?? s.status}</span></div>
                  <p className="mt-1.5 line-clamp-3 text-xs text-steel-400">{s.notes ?? NI}</p>
                  {s.last_success_at && <p className="mt-1 text-[11px] text-steel-500">Última consulta correcta: {fechaHora(s.last_success_at)}</p>}
                </li>))}
            </ul>
          </section>
        )}
      </main>

      <footer className="border-t border-white/5 px-4 py-8 text-center text-xs text-steel-500 sm:px-8">
        <p>BX Turbo Finder — Francia. Proyecto independiente, sin relación con Citroën ni con los portales citados. Los anuncios, textos y fotografías pertenecen a sus autores y se enlazan a su fuente original.</p>
        <p className="mt-1">Traducciones automáticas al español: pueden contener errores; el texto original en francés está siempre disponible. <a href="/admin" className="underline hover:text-steel-300">Administración</a></p>
      </footer>

      {/* BARRA DE COMPARACIÓN */}
      {compare.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-graphite-850/95 p-3 backdrop-blur" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="text-sm"><Scale className="mr-1.5 inline h-4 w-4 text-rouge" aria-hidden />{compare.length} {compare.length === 1 ? "vehículo seleccionado" : "vehículos seleccionados"} <span className="hidden text-steel-500 sm:inline">(máximo 4)</span></p>
            <div className="flex gap-2"><button type="button" className="btn btn-ghost" onClick={() => setCompare([])}>Vaciar</button><button type="button" className="btn btn-primary" disabled={compare.length < 2} onClick={() => setShowCompare(true)}>Comparar</button></div>
          </div>
        </div>
      )}
      {open && <DetailModal v={all.find((v) => v.id === open.id) ?? open} onClose={() => setOpen(null)} />}
      {showCompare && <CompareModal vehicles={all.filter((v) => compare.includes(v.id))} onClose={() => setShowCompare(false)} onRemove={(id) => { toggleCompare(id); if (compare.length <= 2) setShowCompare(false); }} />}
    </div>
  );
}
