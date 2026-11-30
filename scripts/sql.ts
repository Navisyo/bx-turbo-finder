/** Consulta SQL de diagnóstico:  npm run sql -- "select ..." */
import { q } from "@/lib/db";
q(process.argv[2]).then((r) => { console.log(JSON.stringify(r, null, 0).replace(/\},\{/g, "},\n{")); process.exit(0); }, (e) => { console.error(e.message); process.exit(1); });
