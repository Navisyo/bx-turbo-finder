"use client";
import { useEffect, useState } from "react";
import { X, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { type Vehicle, eur, km, val, fecha, fuelEs, gearEs, sellerEs, title, PRICE_LABEL, NI } from "@/lib/format";
import { Photo, Badges } from "./VehicleCard";

export function PriceHistory({ history }: { history: { price_eur: number | null; observed_at: string }[] }) {
  const pts = history.filter((h) => h.price_eur != null) as { price_eur: number; observed_at: string }[];
  if (!pts.length) return <p className="text-sm text-steel-500">Sin precios registrados todavía.</p>;
  const min = Math.min(...pts.map((p) => p.price_eur)); const max = Math.max(...pts.map((p) => p.price_eur));
  const W = 300, H = 60;
  const x = (i: number) => (pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * (W - 12) + 6);
  const y = (p: number) => (max === min ? H / 2 : H - 8 - ((p - min) / (max - min)) * (H - 16));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" role="img" aria-label="Evolución del precio">
        <polyline fill="none" stroke="#e2001a" strokeWidth="2" points={pts.map((p, i) => `${x(i)},${y(p.price_eur)}`).join(" ")} />
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.price_eur)} r="3.5" fill="#fff" stroke="#e2001a" strokeWidth="2" />)}
      </svg>
      <ul className="mt-1 space-y-0.5 text-xs text-steel-400">
        {pts.map((p, i) => <li key={i} className="flex justify-between"><span>{fecha(p.observed_at)}</span><span className="text-steel-100">{eur(p.price_eur)}</span></li>)}
      </ul>
      {pts.length === 1 && <p className="mt-1 text-xs text-steel-500">Primer precio observado. Las variaciones aparecerán aquí tras las próximas búsquedas.</p>}
    </div>
  );
}

export default function DetailModal({ v, onClose }: { v: Vehicle; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [showFr, setShowFr] = useState(false);
  const g: string[] = v.gallery ?? [];
  const p = v.primary ?? {};
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") setI((n) => (n + 1) % Math.max(1, g.length)); if (e.key === "ArrowLeft") setI((n) => (n - 1 + g.length) % Math.max(1, g.length)); };
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [g.length, onClose]);
  const rows: [string, string][] = [
    ["Marca", "Citroën"], ["Modelo", "BX"], ["Versión", val(v.version)], ["Año", val(v.year)], ["Kilometraje", km(v.mileage_km)],
    ["Motorización", val(p.engine)], ["Potencia", v.power_hp ? `${v.power_hp} ch` : NI], ["Combustible", fuelEs(v.fuel)], ["Transmisión", gearEs(v.transmission)], ["Color", val(v.color)],
    ["Tipo de vendedor", sellerEs(v.seller_type)], ["Ubicación", val(v.location)], ["Código postal", val(v.postal_code)], ["Departamento", v.department ? `${v.department} (${v.department_code})` : val(v.department_code)], ["Región", val(v.region)],
    ["Fecha de publicación", fecha(v.published_at) ?? NI], ["Última modificación", fecha(p.modified_at) ?? NI], ["Primera detección", fecha(v.first_seen_at) ?? NI], ["Última verificación", fecha(v.last_verified_at) ?? NI],
    ["Disponibilidad", v.availability === "disponible" ? "Disponible" : v.availability === "retirado" ? "Vendido o retirado" : "Sin verificar en la última búsqueda"],
  ];
  const notes: [string, string | null][] = [["Estado general", p.condition_note], ["Suspensión hidroneumática", p.suspension_note], ["Control técnico (CT)", p.ct_note], ["Historial de mantenimiento", p.maintenance_note]];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title(v)} onClick={onClose}>
      <div className="card max-h-[94dvh] w-full max-w-5xl overflow-y-auto rounded-t-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-graphite-850/95 px-4 py-3 backdrop-blur">
          <h2 className="truncate font-display text-base font-semibold sm:text-lg">{title(v)}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost !min-h-10 !px-3" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <div className="relative overflow-hidden rounded-xl">
              <Photo src={g[i] ?? v.main_image} alt={`Fotografía ${i + 1} del anuncio`} className="aspect-[4/3] w-full" />
              {g.length > 1 && (<>
                <button type="button" onClick={() => setI((n) => (n - 1 + g.length) % g.length)} aria-label="Fotografía anterior" className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white"><ChevronLeft /></button>
                <button type="button" onClick={() => setI((n) => (n + 1) % g.length)} aria-label="Fotografía siguiente" className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white"><ChevronRight /></button>
                <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-xs">{i + 1} / {g.length}</span>
              </>)}
            </div>
            {g.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {g.map((u, n) => <button key={u} type="button" onClick={() => setI(n)} aria-label={`Ver fotografía ${n + 1}`} className={`shrink-0 overflow-hidden rounded-lg border-2 ${n === i ? "border-rouge" : "border-transparent"}`}><Photo src={u} alt="" className="h-14 w-20" /></button>)}
              </div>
            )}
            <p className="mt-2 text-xs text-steel-500">Fotografías reales del anuncio, servidas desde la fuente original.</p>

            <section className="mt-6">
              <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-steel-300">Descripción {showFr ? "original (francés)" : "en español"}</h3>
              {showFr ? <p lang="fr" className="whitespace-pre-line text-sm leading-relaxed text-steel-300">{p.description_fr ?? "El anuncio no incluye descripción."}</p>
                : <p className="whitespace-pre-line text-sm leading-relaxed text-steel-300">{p.description_es ?? (p.description_fr ? "Traducción pendiente: se completará en la próxima búsqueda (límite diario del traductor alcanzado). Puede consultar el texto original en francés." : "El anuncio no incluye descripción.")}</p>}
              {p.description_fr && <button type="button" onClick={() => setShowFr((s) => !s)} className="btn btn-ghost mt-3">{showFr ? "Ver traducción al español" : "Ver descripción original en francés"}</button>}
              {p.title_fr && <p className="mt-3 text-xs text-steel-500">Título original: <span lang="fr">{p.title_fr}</span>{p.translation_provider ? ` · Traducción automática (${p.translation_provider})` : ""}</p>}
            </section>
          </div>

          <div className="space-y-5 lg:col-span-2">
            <div>
              <Badges v={v} />
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-widest text-steel-400">{PRICE_LABEL[v.price_kind]}</p>
              <p className="font-display text-4xl font-bold">{eur(v.price_eur) ?? "No indicado"}</p>
              {v.previous_price_eur != null && v.previous_price_eur !== v.price_eur && <p className="text-sm text-steel-400">Precio anterior: {eur(v.previous_price_eur)}</p>}
            </div>
            <section>
              <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-steel-300">Fuentes del anuncio</h3>
              <ul className="space-y-2">
                {(v.listings ?? []).map((l: Vehicle) => (
                  <li key={l.id}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-3 rounded-lg border border-graphite-600 px-3 py-2.5 text-sm hover:border-steel-400">
                    <span className="min-w-0"><span className="block truncate font-semibold">{l.source_name}{l.origin_domain ? ` · ${l.origin_domain}` : ""}</span><span className="text-xs text-steel-400">{l.availability === "retirado" ? "Retirado" : "Ver anuncio original"}</span></span>
                    <span className="flex shrink-0 items-center gap-2 font-semibold">{eur(l.price_eur) ?? "s/p"}<ExternalLink className="h-4 w-4 text-steel-400" aria-hidden /></span></a></li>
                ))}
              </ul>
              {(v.listings?.length ?? 0) > 1 && <p className="mt-1 text-xs text-steel-500">Mismo vehículo detectado en varias fuentes; se conservan los precios de cada una.</p>}
            </section>
            <section>
              <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-steel-300">Historial de precios</h3>
              <PriceHistory history={v.history ?? []} />
            </section>
            <section>
              <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-steel-300">Identificación</h3>
              <p className="text-sm">{v.classification === "confirmado" ? "BX Turbo confirmado" : v.classification === "probable" ? "BX Turbo probable" : "Pendiente de confirmación"} · confianza {Math.round((v.confidence ?? 0) * 100)} %</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-steel-400">{(v.reasons ?? []).map((r: string, n: number) => <li key={n}>{r}</li>)}</ul>
            </section>
          </div>

          <section className="lg:col-span-5">
            <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-widest text-steel-300">Ficha del anuncio</h3>
            <dl className="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {rows.map(([k, x]) => <div key={k} className="flex justify-between gap-3 border-b border-white/5 py-2"><dt className="text-steel-400">{k}</dt><dd className={`text-right ${x === NI ? "text-steel-500" : "text-steel-100"}`}>{x}</dd></div>)}
            </dl>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {notes.map(([k, x]) => <div key={k} className="rounded-lg border border-white/5 bg-graphite-900 p-3"><dt className="text-xs font-semibold uppercase tracking-wider text-steel-400">{k}</dt><dd className={`mt-1 text-sm ${x ? "text-steel-100" : "text-steel-500"}`} lang={x ? "fr" : undefined}>{x ? `«${x}»` : NI}</dd></div>)}
            </dl>
            <p className="mt-2 text-xs text-steel-500">Estos cuatro apartados citan literalmente lo que escribe el vendedor (en francés); no se interpreta ni se añade nada.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
