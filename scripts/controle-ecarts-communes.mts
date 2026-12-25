// Communes ou l'estimateur s'ecarte le plus des chiffres officiels
// (25 dec. 2026). Bien type fictif, aucun reseau, aucune base ; AUCUN
// coefficient n'est change. Appartement : compare au prix moyen des ventes
// signees. Maison : seule reference officielle disponible, le prix ANNONCE.
// Lancement : node --import tsx scripts/controle-ecarts-communes.mts
import { estimate, isCountryNotCoveredError, isManualEstimate, type EstimationInputs, type EstimationResult } from "../lib/estimation/engine";
import { LUXEMBOURG_COMMUNES_PRICES } from "../lib/data/luxembourg-prices";
import { prixAppartementsCommune } from "../lib/data/observatoire-appartements";

function prixM2(i: Partial<EstimationInputs> & { surfaceLiving: number }): number | null {
  try {
    const r = estimate({ country: "LU", state: "good", asOfYear: 2026, bedrooms: 2, yearBuilt: 2000, energy: "C", ...i } as EstimationInputs);
    if (isCountryNotCoveredError(r) || isManualEstimate(r)) return null;
    return Math.round((r as EstimationResult).client_output.price_mid / i.surfaceLiving);
  } catch {
    return null;
  }
}
type Ligne = { commune: string; moteur: number; officiel: number; ecart: number; n: number };
const appart: Ligne[] = [];
const maison: Ligne[] = [];
const sansAppart: string[] = [];
const sansMaison: string[] = [];
for (const c of LUXEMBOURG_COMMUNES_PRICES.filter((x) => x.commune !== "Moyenne nationale")) {
  const o = prixAppartementsCommune(c.commune);
  const a = prixM2({ type: "appartement", commune: c.commune, surfaceLiving: 85 });
  if (a && o?.existant_m2) appart.push({ commune: c.commune, moteur: a, officiel: o.existant_m2, ecart: a / o.existant_m2 - 1, n: o.existant_ventes ?? 0 });
  else sansAppart.push(c.commune);
  const m = prixM2({ type: "maison", commune: c.commune, surfaceLiving: 180, surfaceLand: 400, bedrooms: 4 } as never);
  const ann = c.announced_maison_avg_m2;
  if (m && ann) maison.push({ commune: c.commune, moteur: m, officiel: Math.round(ann), ecart: m / ann - 1, n: c.announced_maison_count ?? 0 });
  else sansMaison.push(c.commune);
}
const montrer = (titre: string, l: Ligne[], unite: string) => {
  const tri = [...l].sort((x, y) => x.ecart - y.ecart);
  const med = tri[Math.floor(tri.length / 2)].ecart;
  console.log(`\n${titre} : ${l.length} communes, ecart median ${(med * 100).toFixed(1)} %`);
  for (const x of [...l].sort((p, q) => Math.abs(q.ecart) - Math.abs(p.ecart)).slice(0, 10))
    console.log(`| ${x.commune} | ${x.moteur} | ${x.officiel} | ${x.ecart >= 0 ? "+" : ""}${(x.ecart * 100).toFixed(1)} % | ${x.n} ${unite} |`);
};
montrer("Appartement 85 m2, moteur et ventes signees", appart, "ventes");
montrer("Maison 180 m2 sur 4 ares, moteur et prix annonces", maison, "annonces");
console.log(`\nSans prix officiel de vente publie pour l'existant (${sansAppart.length}) : ${sansAppart.join(", ")}`);
console.log(`Maison sans reference ou estimation manuelle (${sansMaison.length}) : ${sansMaison.join(", ")}`);
