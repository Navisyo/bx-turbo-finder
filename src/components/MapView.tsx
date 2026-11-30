"use client";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import { type Vehicle, eur, title } from "@/lib/format";

export default function MapView({ vehicles, onOpen }: { vehicles: Vehicle[]; onOpen: (v: Vehicle) => void }) {
  const pts = vehicles.filter((v) => v.lat != null && v.lng != null);
  return (
    <MapContainer center={[46.6, 2.4]} zoom={5} minZoom={4} scrollWheelZoom={false} className="h-[420px] w-full rounded-2xl sm:h-[520px]" aria-label="Mapa de Francia con los vehículos localizados">
      <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' />
      {pts.map((v) => (
        <CircleMarker key={v.id} center={[v.lat, v.lng]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: v.classification === "confirmado" ? "#e2001a" : "#fbbf24", fillOpacity: 0.95 }}>
          <Popup>
            <strong>{title(v)}</strong><br />
            {eur(v.price_eur) ?? "Precio no indicado"} · {v.location ?? v.postal_code}<br />
            <a href="#" onClick={(e) => { e.preventDefault(); onOpen(v); }}>Ver ficha</a>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
