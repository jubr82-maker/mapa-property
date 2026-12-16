// Controle de vraisemblance de l'estimateur (decembre 2026). Cas fictifs
// uniquement, aucun reseau, aucune base. Aucun coefficient n'est ajuste
// d'apres ces chiffres : les ecarts de plus de 20 % sont seulement signales.
// Lancement : node --import tsx scripts/controle-estimateur.mts
import { estimate, findCommune, type EstimationInputs, type EstimationResult } from "../lib/estimation/engine";
import { ANNOUNCED_TO_SALE_DISCOUNT, salePricePerM2FromAnnounced } from "../lib/data/announced-discount";
import { prixAppartementsCapitale, prixAppartementsCommune } from "../lib/data/observatoire-appartements";

const fmt = (n: number | null) => (n === null ? "n/d" : Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " "));
const pct = (a: number, b: number | null) => (b ? `${((a / b - 1) * 100).toFixed(1)} %` : "n/d");
const col = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));
const ligne = (cells: string[], w: number[]) => console.log(cells.map((c, i) => col(c, w[i])).join(" | "));

const LIEUX: { lieu: string; commune: string; quartier?: string }[] = [
  { lieu: "Luxembourg-Ville, Belair", commune: "Luxembourg", quartier: "Belair" },
  { lieu: "Luxembourg-Ville, Gare", commune: "Luxembourg", quartier: "Gare" },
  { lieu: "Strassen", commune: "Strassen" },
  { lieu: "Esch-sur-Alzette", commune: "Esch-sur-Alzette" },
  { lieu: "Mersch", commune: "Mersch" },
  { lieu: "Wiltz", commune: "Wiltz" },
];
const SURFACES = [45, 75, 110, 140];

const run = (i: Partial<EstimationInputs>) => estimate({ country: "LU", type: "appartement", commune: "", surfaceLiving: 0, state: "good", ...i } as EstimationInputs) as EstimationResult;

const ecarts: string[] = [];

function tableAppartements(vefa: boolean) {
  console.log(`\n${vefa ? "b) Appartements VEFA" : "a) Appartements existants"} : bon etat, classe C, etage intermediaire`);
  const w = [26, 6, 14, 16, 9, 7];
  ligne(["Lieu", "m2", "Prix/m2 obtenu", `Notarie ${vefa ? "VEFA" : "existant"}`, "Ecart", "Borne"], w);
  ligne(w.map((n) => "-".repeat(n)), w);
  for (const l of LIEUX) {
    const ref = l.commune === "Luxembourg" ? prixAppartementsCapitale() : prixAppartementsCommune(l.commune);
    const notarie = (vefa ? ref?.vefa_m2 : ref?.existant_m2) ?? null;
    for (const s of SURFACES) {
      const r = run({ commune: l.commune, quartier: l.quartier, surfaceLiving: s, energy: "C", floorType: "middle", vefa });
      const m2 = r.client_output.price_mid / s;
      const borne = (r.internal_output.methods.observatoire.details as Record<string, unknown>).borne_appliquee === true;
      ligne([l.lieu, String(s), fmt(m2), fmt(notarie), pct(m2, notarie), borne ? "oui" : "non"], w);
      if (notarie && Math.abs(m2 / notarie - 1) > 0.2) ecarts.push(`Appartement ${vefa ? "VEFA" : "existant"} ${l.lieu} ${s} m2 : ${pct(m2, notarie)} par rapport au prix notarie de la commune`);
    }
  }
}

tableAppartements(false);
tableAppartements(true);

// c) Maison type par zone (Logement en chiffres n°20, prix medians des maisons).
console.log("\nc) Maison type : 160 m2, terrain 600 m2, bon etat, classe C, 1995, 2 parkings interieurs");
const ZONES: { zone: string; commune: string; median: number }[] = [
  { zone: "Canton de Luxembourg", commune: "Strassen", median: 1_300_000 },
  { zone: "Capellen-Mersch", commune: "Mamer", median: 1_005_000 },
  { zone: "Est", commune: "Grevenmacher", median: 842_500 },
  { zone: "Canton d'Esch-sur-Alzette", commune: "Esch-sur-Alzette", median: 740_000 },
  { zone: "Nord", commune: "Wiltz", median: 686_000 },
];
// Prix d'annonce moyen des maisons de la commune x (1 - 7 %) x 160 m2.
console.log(`(annonce maisons de la commune x (1 - ${Math.round(ANNOUNCED_TO_SALE_DISCOUNT * 1000) / 10} %) x 160 m2)`);
const w = [26, 18, 12, 12, 9, 14, 9, 6];
ligne(["Zone", "Commune", "Moteur", "Median zone", "Ecart", "Annonce x 160", "Ecart", "Fiab."], w);
ligne(w.map((n) => "-".repeat(n)), w);
for (const z of ZONES) {
  const r = estimate({ country: "LU", type: "maison", commune: z.commune, surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1995, parkingInterior: 2 }) as EstimationResult;
  const mid = r.client_output.price_mid;
  const e = mid / z.median - 1;
  const annonceM2 = findCommune(z.commune)?.announced_maison_avg_m2 ?? null;
  const annonce = annonceM2 ? salePricePerM2FromAnnounced(annonceM2) * 160 : null;
  ligne([z.zone, z.commune, fmt(mid), fmt(z.median), pct(mid, z.median), fmt(annonce), pct(mid, annonce), r.client_output.confidence], w);
  if (Math.abs(e) > 0.2) ecarts.push(`Maison ${z.commune} (${z.zone}) : ${pct(mid, z.median)} par rapport au median de la zone`);
  if (annonce && Math.abs(mid / annonce - 1) > 0.2) ecarts.push(`Maison ${z.commune} : ${pct(mid, annonce)} par rapport a l'annonce de la commune decotee x 160 m2`);
}

console.log("\nEcarts de plus de 20 % (signales sans ajustement) :");
console.log(ecarts.length ? ecarts.map((x) => `- ${x}`).join("\n") : "- aucun");
