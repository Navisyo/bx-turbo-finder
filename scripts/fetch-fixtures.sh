#!/bin/sh
# Descarga las páginas públicas usadas como fixtures por las pruebas de adaptadores (no se versionan: son contenido de terceros).
# Tras descargarlas, los valores esperados de tests/unit/adapters.test.ts (anuncios del 30/11/2026) deben actualizarse.
set -e
UA="Mozilla/5.0 (compatible; BXTurboFinder/1.0)"; D="$(dirname "$0")/../tests/fixtures"; mkdir -p "$D"
g() { curl -s -L --max-time 30 -A "$UA" -H "Accept-Language: fr-FR,fr;q=0.9" "$2" -o "$D/$1"; echo "$1"; sleep 1; }
g autoscout.html "https://www.autoscout24.fr/lst/citroen/bx?cy=F&sort=price&desc=0"
g paruvendu.html "https://www.paruvendu.fr/a/voiture-occasion/citroen/bx/"
g lp_citroen-bx-diesel.html "https://www.leparking.fr/voiture-occasion/citroen-bx-diesel.html"
g la2.html "https://www.lesanciennes.com/annonces/?q=citroen+bx+turbo"
g classictrader.html "https://www.classic-trader.com/fr/voitures/recherche/citroen/bx"
echo "Las fichas de detalle (pvdetail, lpdetail, ladetail, ladetail_car) deben guardarse a mano desde un anuncio vigente."
