import type { Adapter } from "../types";
import { autoscout24 } from "./autoscout24";
import { paruvendu } from "./paruvendu";
import { leparking } from "./leparking";
import { lesanciennes } from "./lesanciennes";
import { classictrader, genericJsonLdAdapter } from "./generic";
import { websearch } from "./websearch";

const ADAPTERS: Record<string, Adapter> = { autoscout24, paruvendu, leparking, lesanciennes, classictrader, websearch };

export function getAdapter(name: string | null, sourceId: string): Adapter | null {
  if (!name) return null;
  if (name === "generic-jsonld") return genericJsonLdAdapter(sourceId);
  return ADAPTERS[name] ?? null;
}
