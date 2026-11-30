/** Ejecuta una búsqueda completa desde la terminal:  npm run search */
import { startRun, processRun, getProgress } from "@/lib/engine/orchestrator";
import { q } from "@/lib/db";

async function main() {
  const { run, created, reason } = await startRun("admin");
  console.log(created ? `Búsqueda ${run.id} creada` : `Reutilizando búsqueda ${run.id}: ${reason}`);
  while (!(await processRun(run.id, 60000))) {
    const p = await getProgress(run.id);
    console.log(`… fuentes ${p.fuentes.consultadas}/${p.fuentes.total}, anuncios ${p.contadores.anuncios_detectados}`);
  }
  const p = await getProgress(run.id);
  console.log(JSON.stringify(p, null, 1));
  const vs = await q("select classification, availability, title_fr, year, mileage_km, price_eur, location, postal_code, confidence from vehicles where classification <> 'no_relevante' order by classification, price_eur nulls last");
  console.table(vs.map((v) => ({ ...v, title_fr: String(v.title_fr).slice(0, 60) })));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
