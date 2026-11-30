"use client";
import { useEffect } from "react";
import { X } from "lucide-react";
import { type Vehicle, eur, km, val, fuelEs, gearEs, sellerEs, title, fecha, NI } from "@/lib/format";
import { Photo } from "./VehicleCard";

export default function CompareModal({ vehicles, onClose, onRemove }: { vehicles: Vehicle[]; onClose: () => void; onRemove: (id: string) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);
  const rows: [string, (v: Vehicle) => string][] = [
    ["Precio", (v) => eur(v.price_eur) ?? NI], ["Año", (v) => val(v.year)], ["Kilometraje", (v) => km(v.mileage_km)], ["Versión", (v) => val(v.version)],
    ["Combustible", (v) => fuelEs(v.fuel)], ["Potencia", (v) => (v.power_hp ? `${v.power_hp} ch` : NI)], ["Transmisión", (v) => gearEs(v.transmission)], ["Color", (v) => val(v.color)],
    ["Ubicación", (v) => [v.location, v.department_code && `(${v.department_code})`].filter(Boolean).join(" ") || NI], ["Región", (v) => val(v.region)], ["Vendedor", (v) => sellerEs(v.seller_type)],
    ["Control técnico", (v) => v.primary?.ct_note ?? NI], ["Mantenimiento", (v) => v.primary?.maintenance_note ?? NI], ["Suspensión", (v) => v.primary?.suspension_note ?? NI],
    ["Identificación", (v) => (v.classification === "confirmado" ? "Confirmado" : "Pendiente de confirmación")], ["Fuente", (v) => v.primary?.source_name ?? NI], ["Detectado", (v) => fecha(v.first_seen_at) ?? NI],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Comparar vehículos" onClick={onClose}>
      <div className="card max-h-[94dvh] w-full max-w-6xl overflow-auto rounded-t-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky left-0 top-0 z-10 flex items-center justify-between border-b border-white/10 bg-graphite-850/95 px-4 py-3 backdrop-blur">
          <h2 className="font-display text-lg font-semibold">Comparar vehículos</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost !min-h-10 !px-3" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-x-auto p-4">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead><tr><th className="w-32 p-2 text-left text-steel-400" scope="col">Dato</th>
              {vehicles.map((v) => (
                <th key={v.id} scope="col" className="min-w-44 p-2 text-left align-top">
                  <Photo src={v.main_image} alt="" className="mb-2 aspect-[4/3] w-full rounded-lg" />
                  <span className="line-clamp-2 font-display font-semibold">{title(v)}</span>
                  <span className="mt-1 flex gap-3 text-xs font-normal"><a className="text-rouge-soft underline" href={v.primary?.url} target="_blank" rel="noopener noreferrer nofollow">Anuncio original</a>
                    <button type="button" className="text-steel-400 underline" onClick={() => onRemove(v.id)}>Quitar</button></span>
                </th>))}
            </tr></thead>
            <tbody>{rows.map(([label, fn]) => (
              <tr key={label} className="border-t border-white/5"><th scope="row" className="p-2 text-left font-normal text-steel-400">{label}</th>
                {vehicles.map((v) => { const x = fn(v); return <td key={v.id} className={`p-2 align-top ${x === NI ? "text-steel-500" : ""}`}>{x}</td>; })}</tr>))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
