// Etat Google de chaque adresse, tire des resultats enregistres par le
// controle de la nuit. Module pur (page, tache de nuit, tests).
import type { ResultRow } from "@/lib/pilotage/controle-store";
import { dayOf, type GoogleFact } from "@/lib/pilotage/index-requests";

/**
 * Dernier etat par adresse, dans l'ordre des lignes. Ignorees : les lignes du
 * controle du site, les sitemaps, « sortie de l'index » (elle double la ligne
 * de la page) et les inspections en echec (elles ne disent rien de la page).
 */
export function googleFactsOf(rows: ResultRow[]): Map<string, GoogleFact> {
  const facts = new Map<string, GoogleFact>();
  for (const r of rows) {
    const k = r.check_key;
    if (!k.startsWith("g_") || k.startsWith("g_sitemap") || k === "g_dropped" || k === "g_inspect_failed") continue;
    const crawl = r.details?.lastCrawlTime;
    facts.set(r.url, { key: k, lastCrawlAt: typeof crawl === "string" && crawl ? crawl : null, checkedOn: dayOf(r.created_at) });
  }
  return facts;
}
