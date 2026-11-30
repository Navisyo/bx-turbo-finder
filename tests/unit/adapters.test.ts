import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseAutoscoutList } from "@/lib/engine/adapters/autoscout24";
import { parseParuvenduList, parseParuvenduDetail } from "@/lib/engine/adapters/paruvendu";
import { parseLeparkingList, parseLeparkingDetail } from "@/lib/engine/adapters/leparking";
import { parseLesanciennesList, parseLesanciennesDetail } from "@/lib/engine/adapters/lesanciennes";
import { listingsFromJsonLd } from "@/lib/engine/adapters/generic";
import { parseRobots, robotsAllows } from "@/lib/engine/http";
import { parsePrice, parseKm, canonicalUrl, departmentFromPostal, extractNote, NOTE_PATTERNS } from "@/lib/engine/text";
import { chunkText } from "@/lib/engine/translate";
import { shouldRunNow, localTime } from "@/lib/schedule";

const fx = (f: string) => fs.readFileSync(path.join(__dirname, "..", "fixtures", f), "utf8");

// Las páginas reales no se versionan (contenido de terceros): sin ellas este bloque se omite. Ver scripts/fetch-fixtures.sh
const HAVE = fs.existsSync(path.join(__dirname, "..", "fixtures", "ladetail_car.html"));
describe.skipIf(!HAVE)("adaptadores (páginas reales guardadas el 30/11/2026)", () => {
  it("AutoScout24: extrae anuncios con precio, año, km y ubicación", () => {
    const { listings } = parseAutoscoutList(fx("autoscout.html"));
    expect(listings.length).toBe(3);
    expect(listings[0]).toMatchObject({ priceEur: 1150, year: 1978, mileageKm: 92000, postalCode: "95350", fuel: "Diesel", powerHp: 72, country: "FR" });
    expect(listings[0].url).toMatch(/^https:\/\/www\.autoscout24\.fr\/offres\//);
  });
  it("ParuVendu: listado y ficha", () => {
    const ls = parseParuvenduList(fx("paruvendu.html"));
    expect(ls.length).toBe(3);
    const ourane = ls.find((l) => /Tbo D Ourane/.test(l.title))!;
    expect(ourane).toMatchObject({ priceEur: 8000, year: 1993, postalCode: "11300", location: "Magrie" });
    const d = parseParuvenduDetail(fx("pvdetail.html"));
    expect(d).toMatchObject({ powerHp: 80, mileageKm: 63000, priceEur: 1000, sellerType: "profesional", postalCode: "49000" });
    expect(d.images!.length).toBe(8);
  });
  it("Le Parking: solo marca como Francia lo que tiene región francesa", () => {
    const ls = parseLeparkingList(fx("lp_citroen-bx-diesel.html"));
    expect(ls.length).toBe(25);
    const ev = ls.find((l) => /EVASION TURBO DIESEL/i.test(l.title))!;
    expect(ev).toMatchObject({ priceEur: 5800, year: 1990, mileageKm: 233000, postalCode: "89320", country: "FR", originDomain: "leboncoin.fr", fuel: "DIESEL" });
    expect(ls.some((l) => l.country === "EXT")).toBe(true);
    expect(ls.filter((l) => l.country === "FR").every((l) => !!l.regionHint)).toBe(true);
    expect(parseLeparkingDetail(fx("lpdetail.html")).description).toMatch(/turbo diesel/i);
  });
  it("LesAnciennes: descarta piezas por slug y por ficha", () => {
    const ls = parseLesanciennesList(fx("la2.html"));
    expect(ls.map((l) => l.externalId)).toEqual(["838762"]);
    expect(parseLesanciennesDetail(fx("ladetail.html"))).toBeNull(); // la ficha se declara «pièce détachée»
    const car = parseLesanciennesDetail(fx("ladetail_car.html"))!;
    expect(car).toMatchObject({ priceEur: 3800, year: 1990, mileageKm: 155000, fuel: "Diesel", postalCode: "03120", sellerType: "particular", available: false });
    expect(car.images!.length).toBe(8); // solo las fotos del propio anuncio; las de «anuncios similares» no se mezclan
    expect(car.images!.every((u) => u.includes("/uploads/cars/citroen/C2246353/"))).toBe(true);
    expect(car.description).toMatch(/^CITROËN BX TZD TURBO brun castor[\s\S]*esprit d’origine\.$/);
  });
  it("Classic Trader / adaptador genérico: 0 ofertas reales → 0 resultados (no inventa)", () => {
    expect(listingsFromJsonLd(fx("classictrader.html"), "https://www.classic-trader.com/")).toEqual([]);
    const html = `<script type="application/ld+json">{"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Car","name":"Citroën BX TZD Turbo","url":"/a/1","offers":{"price":"4500"},"mileageFromOdometer":{"value":120000}}}]}</script>`;
    expect(listingsFromJsonLd(html, "https://ex.fr/")[0]).toMatchObject({ title: "Citroën BX TZD Turbo", priceEur: 4500, mileageKm: 120000, url: "https://ex.fr/a/1" });
  });
});

describe("utilidades", () => {
  it("robots.txt: respeta Disallow y Allow", () => {
    const r = parseRobots("User-agent: *\nDisallow: /tools/\nDisallow: /*.php$\nAllow: /tools/public\n\nUser-agent: GPTBot\nDisallow: /");
    expect(robotsAllows(r, "/voiture-occasion/citroen-bx.html")).toBe(true);
    expect(robotsAllows(r, "/tools/X/0/D/P.html")).toBe(false);
    expect(robotsAllows(r, "/tools/public/a")).toBe(true);
    expect(robotsAllows(r, "/x.php")).toBe(false);
  });
  it("precios, km, URL canónica y departamentos", () => {
    expect(parsePrice("12 500 €")).toBe(12500); expect(parsePrice("€ 1 150")).toBe(1150); expect(parsePrice("NC")).toBeNull();
    expect(parseKm("233 000 Km")).toBe(233000);
    expect(canonicalUrl("https://www.Site.fr/a/1/?utm_source=x#f")).toBe("https://site.fr/a/1");
    expect(departmentFromPostal("20090")).toBe("2A"); expect(departmentFromPostal("20200")).toBe("2B"); expect(departmentFromPostal("97400")).toBe("974"); expect(departmentFromPostal("11300")).toBe("11");
  });
  it("las notas citan literalmente al vendedor", () => {
    const d = "Vends BX turbo D. Contrôle technique OK de moins de 6 mois. Sphères neuves. Quelques points de rouille.";
    expect(extractNote(d, NOTE_PATTERNS.ct)).toBe("Contrôle technique OK de moins de 6 mois.");
    expect(extractNote(d, NOTE_PATTERNS.suspension)).toBe("Sphères neuves.");
    expect(extractNote("Belle auto", NOTE_PATTERNS.ct)).toBeNull();
  });
  it("trocea textos largos para el traductor sin perder contenido", () => {
    const t = "Phrase une. ".repeat(120).trim();
    const ch = chunkText(t, 450);
    expect(ch.every((c) => c.length <= 450)).toBe(true);
    expect(ch.join(" ").replace(/\s+/g, " ")).toBe(t);
  });
  it("automatización: 07:00 de París en verano e invierno", () => {
    const s = { hour: 7, timezone: "Europe/Paris", enabled: true };
    expect(localTime(new Date("2026-07-15T05:10:00Z"), "Europe/Paris").hour).toBe(7);
    expect(localTime(new Date("2026-12-15T06:10:00Z"), "Europe/Paris").hour).toBe(7);
    expect(shouldRunNow(new Date("2026-07-15T05:10:00Z"), s, null).run).toBe(true);  // verano: disparo de las 05:00 UTC
    expect(shouldRunNow(new Date("2026-07-15T06:10:00Z"), s, null).run).toBe(false); // verano: el de las 06:00 UTC se ignora
    expect(shouldRunNow(new Date("2026-12-15T05:10:00Z"), s, null).run).toBe(false); // invierno: el de las 05:00 UTC se ignora
    expect(shouldRunNow(new Date("2026-12-15T06:10:00Z"), s, null).run).toBe(true);  // invierno: disparo de las 06:00 UTC
    expect(shouldRunNow(new Date("2026-12-15T06:10:00Z"), s, "2026-12-15").run).toBe(false); // no se repite el mismo día
    expect(shouldRunNow(new Date("2026-12-15T06:10:00Z"), { ...s, enabled: false }, null).run).toBe(false);
  });
});
