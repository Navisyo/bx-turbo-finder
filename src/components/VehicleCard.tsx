"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { Heart, MapPin, Gauge, Calendar, ExternalLink, Images, Scale, Camera } from "lucide-react";
import { type Vehicle, eur, km, flags, fecha, title, PRICE_LABEL, NI } from "@/lib/format";

export function Photo({ src, alt, className = "" }: { src: string | null | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-graphite-850 text-steel-500 ${className}`} role="img" aria-label="Sin fotografía disponible">
        <Camera className="h-8 w-8" aria-hidden />
        <span className="text-xs">Sin fotografía en el anuncio</span>
      </div>
    );
  }
  // Las fotografías se cargan directamente desde el anuncio original (no se copian ni se generan).
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}

export function Badges({ v }: { v: Vehicle }) {
  const f = flags(v);
  return (
    <div className="flex flex-wrap gap-1.5">
      {f.retirado && <span className="chip bg-steel-500 text-graphite-950">Vendido o retirado</span>}
      {!f.retirado && f.nuevo && <span className="chip bg-rouge text-white">Nuevo anuncio</span>}
      {!f.retirado && f.rebajado && <span className="chip bg-emerald-500 text-graphite-950">Precio reducido</span>}
      {f.pendiente && <span className="chip bg-amber-400 text-graphite-950">Pendiente de confirmación</span>}
      {f.verificado && <span className="chip border border-white/25 bg-black/55 text-steel-100 backdrop-blur">Recién verificado</span>}
    </div>
  );
}

type Props = { v: Vehicle; index: number; compared: boolean; onCompare: () => void; onFavorite: () => void; onOpen: () => void };

export default function VehicleCard({ v, index, compared, onCompare, onFavorite, onOpen }: Props) {
  const p = v.primary ?? {};
  const desc = p.description_es || null;
  const others = (v.listings?.length ?? 1) - 1;
  const date = v.published_at ? `Publicado el ${fecha(v.published_at)}` : `Detectado el ${fecha(v.first_seen_at)}`;
  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.45, delay: Math.min(index, 6) * 0.04 }}
      className={`card group flex min-w-0 flex-col overflow-hidden rounded-2xl ${v.availability === "retirado" ? "opacity-70" : ""}`} data-testid="vehicle-card" data-price={v.price_eur ?? ""}>
      <div className="relative">
        <button type="button" onClick={onOpen} className="block w-full overflow-hidden" aria-label={`Ver todas las fotografías de ${title(v)}`}>
          <Photo src={v.main_image} alt={`Fotografía del anuncio: ${v.title_fr ?? "Citroën BX"}`} className="aspect-[4/3] w-full transition-transform duration-700 group-hover:scale-[1.04]" />
        </button>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <Badges v={v} />
        </div>
        <button type="button" onClick={onFavorite} aria-pressed={!!v.favorite} aria-label={v.favorite ? "Quitar de favoritos" : "Guardar en favoritos"}
          className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/60 backdrop-blur transition hover:bg-black/80">
          <Heart className={`h-5 w-5 ${v.favorite ? "fill-rouge text-rouge" : "text-white"}`} aria-hidden />
        </button>
        {v.gallery?.length > 1 && (
          <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white backdrop-blur"><Images className="h-3.5 w-3.5" aria-hidden />{v.gallery.length}</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-steel-400">{PRICE_LABEL[v.price_kind] ?? "Precio"}</p>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <p className="font-display text-3xl font-bold text-white" data-testid="price">{eur(v.price_eur) ?? <span className="text-xl text-steel-300">Precio no indicado</span>}</p>
            {flags(v).rebajado && <p className="text-sm text-steel-400 line-through">{eur(v.previous_price_eur)}</p>}
          </div>
        </div>
        <h3 className="font-display text-base font-semibold leading-snug text-steel-100">{title(v)}</h3>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm text-steel-300">
          <li className="flex items-center gap-1.5"><Calendar className="h-4 w-4 shrink-0 text-rouge-soft" aria-hidden /><span>Año: {v.year ?? NI}</span></li>
          <li className="flex items-center gap-1.5"><Gauge className="h-4 w-4 shrink-0 text-rouge-soft" aria-hidden /><span>{km(v.mileage_km)}</span></li>
          <li className="col-span-2 flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 text-rouge-soft" aria-hidden />
            <span className="truncate">{[v.location, v.department_code ? `(${v.department_code})` : v.postal_code, v.region].filter(Boolean).join(" ") || "Ubicación no indicada"}</span></li>
        </ul>
        {desc ? <p className="line-clamp-3 text-sm leading-relaxed text-steel-400">{desc}</p>
          : p.description_fr ? <p className="line-clamp-3 text-sm leading-relaxed text-steel-400"><span className="mr-1 rounded bg-graphite-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-steel-300">Traducción pendiente</span><span lang="fr">{p.description_fr}</span></p>
          : <p className="text-sm text-steel-500">El anuncio no incluye descripción.</p>}
        <p className="mt-auto text-xs text-steel-500">{date} · Fuente: <span className="text-steel-300">{p.source_name ?? NI}</span>{p.origin_domain ? ` (origen: ${p.origin_domain})` : ""}{others > 0 ? ` · +${others} ${others === 1 ? "fuente" : "fuentes"}` : ""}</p>
        <div className="grid grid-cols-2 gap-2">
          <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary col-span-2">Ver anuncio original <ExternalLink className="h-4 w-4" aria-hidden /></a>
          <button type="button" onClick={onOpen} className="btn btn-ghost col-span-2"><Images className="h-4 w-4" aria-hidden />Ver todas las fotografías</button>
          <button type="button" onClick={onFavorite} className="btn btn-ghost !px-2 !text-[13px] leading-tight"><Heart className={`h-4 w-4 shrink-0 ${v.favorite ? "fill-rouge text-rouge" : ""}`} aria-hidden />{v.favorite ? "En favoritos" : "Guardar en favoritos"}</button>
          <button type="button" onClick={onCompare} aria-pressed={compared} className={`btn !px-2 !text-[13px] ${compared ? "border border-rouge bg-rouge/15 text-white" : "btn-ghost"}`}><Scale className="h-4 w-4" aria-hidden />{compared ? "En comparación" : "Comparar"}</button>
        </div>
      </div>
    </motion.article>
  );
}
