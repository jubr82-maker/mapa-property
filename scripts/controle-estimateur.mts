// Controle de vraisemblance de l'estimateur (16 decembre 2026). Cas fictifs
// uniquement, aucun reseau, aucune base. Aucun coefficient n'est ajuste
// d'apres ces chiffres : les ecarts de plus de 20 % sont seulement signales.
// « Avant » : moteur de la version c5a8600, extrait de git dans un dossier
// temporaire (le depot n'est pas modifie). « Apres » : moteur actuel.
// Lancement : node --import tsx scripts/controle-estimateur.mts
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { estimate, findCommune, isManualEstimate, type EstimationInputs, type EstimationResult } from "../lib/estimation/engine";
import { salePricePerM2FromAnnounced } from "../lib/data/announced-discount";
import { prixAffinesCapitale, prixAffinesCommune } from "../lib/data/observatoire-appartements-affines";

const ANNEE = 2026; // annee de calcul des cas fictifs (la route fournit l'annee du serveur)
const root = join(import.meta.dirname, "..");

// Moteur « avant » (c5a8600) : imports « @/ » reecrits vers le depot.
const dossier = mkdtempSync(join(tmpdir(), "controle-estimateur-"));
const ancienSrc = execFileSync("git", ["show", "c5a8600:lib/estimation/engine.ts"], { cwd: root, encoding: "utf8" })
  .replace(/from "@\/([^"]+)"/g, (_, p) => `from ${JSON.stringify(join(root, p))}`);
const ancienFichier = join(dossier, "engine-c5a8600.ts");
writeFileSync(ancienFichier, ancienSrc);
const ancien = (await import(pathToFileURL(ancienFichier).href)) as { estimate: (i: EstimationInputs) => unknown };
rmSync(dossier, { recursive: true, force: true });

const fmt = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "n/d" : Math.round(n).toLocaleString("fr-FR").replace(/[  ]/g, " "));
const pct = (a: number, b: number | null | undefined) => (b ? `${a / b - 1 >= 0 ? "+" : ""}${((a / b - 1) * 100).toFixed(1)} %` : "n/d");
const col = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));
const ligne = (cells: string[], w: number[]) => console.log(cells.map((c, i) => col(c, w[i])).join(" | "));
const sep = (w: number[]) => ligne(w.map((n) => "-".repeat(n)), w);

type R = EstimationResult;
const det = (r: R) => r.internal_output.methods.observatoire.details as Record<string, any>;
const apres = (i: Partial<EstimationInputs>) => estimate({ country: "LU", state: "good", asOfYear: ANNEE, ...i } as EstimationInputs) as R;
const avant = (i: Partial<EstimationInputs>) => ancien.estimate({ country: "LU", state: "good", ...i } as EstimationInputs) as R;

const ecarts: string[] = [];
const variations: string[] = [];
const depassements: string[] = [];

// ---------------------------------------------------------------------------
// a) et b) Appartements
// ---------------------------------------------------------------------------
const LIEUX: { lieu: string; commune: string; quartier?: string }[] = [
  { lieu: "Luxembourg-Ville, Belair", commune: "Luxembourg", quartier: "Belair" },
  { lieu: "Luxembourg-Ville, Gare", commune: "Luxembourg", quartier: "Gare" },
  { lieu: "Strassen", commune: "Strassen" },
  { lieu: "Steinfort", commune: "Steinfort" },
  { lieu: "Esch-sur-Alzette", commune: "Esch-sur-Alzette" },
  { lieu: "Mersch", commune: "Mersch" },
  { lieu: "Wiltz", commune: "Wiltz" },
];
const SURFACES = [45, 75, 110, 140];

function tableAppartements(vefa: boolean) {
  const titre = vefa ? "b) Appartements VEFA" : "a) Appartements existants";
  console.log(`\n${titre} : bon etat, classe C, 2e etage, 1 place interieure, sans cave, construits en 2000`);
  console.log(`   Prix affine = prix affine ${vefa ? "VEFA" : "existant"} de la commune (hors annexes, Observatoire 2026T2) ; ecart = prix au m2 hors annexes du moteur / prix affine.`);
  const w = [24, 4, 11, 8, 11, 8, 9, 8, 7, 3, 3];
  ligne(["Lieu", "m2", "Avant", "Av. /m2", "Apres", "Ap. /m2", "Affine", "Ecart", "Var.", "P1", "P2"], w);
  sep(w);
  for (const l of LIEUX) {
    const ref = l.commune === "Luxembourg" ? prixAffinesCapitale() : prixAffinesCommune(l.commune);
    const affine = (vefa ? ref?.vefa_m2 : ref?.existant_m2) ?? null;
    for (const s of SURFACES) {
      const inp: Partial<EstimationInputs> = { type: "appartement", commune: l.commune, quartier: l.quartier, surfaceLiving: s, energy: "C", floorType: "middle", parkingIndoor: 1, yearBuilt: 2000, vefa };
      const a = avant(inp).client_output.price_mid;
      const r = apres(inp);
      const d = det(r);
      const m = r.client_output.price_mid;
      const m2HorsAnnexes = d.prix_m2_retenu as number;
      ligne([l.lieu, String(s), fmt(a), fmt(a / s), fmt(m), fmt(m / s), fmt(affine), pct(m2HorsAnnexes, affine), pct(m, a), d.plafond1_applique ? "oui" : "non", d.plafond2_applique ? "oui" : "non"], w);
      if (affine && Math.abs(m2HorsAnnexes / affine - 1) > 0.2) ecarts.push(`${titre} ${l.lieu} ${s} m2 : prix au m2 hors annexes ${pct(m2HorsAnnexes, affine)} par rapport au prix affine de la commune`);
      if (a && Math.abs(m / a - 1) > 0.2) variations.push(`${titre} ${l.lieu} ${s} m2 : ${pct(m, a)} entre avant et apres`);
      if (m2HorsAnnexes > d.plafond1_m2 + 0.5 || m > d.plafond2_total + 0.5) depassements.push(`${titre} ${l.lieu} ${s} m2`);
    }
  }
}
tableAppartements(false);
tableAppartements(true);

// ---------------------------------------------------------------------------
// c) Maison recente a Steinfort, sans puis avec piscine
// ---------------------------------------------------------------------------
console.log("\nc) Maison recente, Steinfort : 200 m2, terrain 450 m2, sous-sol amenage 30 m2, 2020, bon etat, classe B,");
console.log("   2 places interieures et 2 exterieures, terrasse 30 m2, sans cave. Reference : annonce maisons de Steinfort x 0,93 x 200 m2.");
const annonceSteinfort = findCommune("Steinfort")!.announced_maison_avg_m2!;
const refSteinfort = salePricePerM2FromAnnounced(annonceSteinfort) * 200;
const maisonC: Partial<EstimationInputs> = { type: "maison", commune: "Steinfort", surfaceLiving: 200, surfaceLand: 450, basementFinishedSqm: 30, yearBuilt: 2020, energy: "B", parkingInterior: 2, parkingExterior: 2, terraceArea: 30, terrace: 30 };
{
  const w = [22, 11, 11, 13, 9, 9, 11, 3];
  ligne(["Cas", "Avant", "Apres", "Annonce x 200", "Ecart", "Var.", "Plafond", "P"], w);
  sep(w);
  for (const [nom, extraAvant, extraApres] of [
    ["sans piscine", {}, {}],
    ["avec piscine (2020)", { works: [{ category: "piscine", year: 2020, amount: 0 }] }, { poolYear: 2020 }],
  ] as [string, Partial<EstimationInputs>, Partial<EstimationInputs>][]) {
    const a = avant({ ...maisonC, ...extraAvant }).client_output.price_mid;
    const r = apres({ ...maisonC, ...extraApres });
    const m = r.client_output.price_mid;
    const d = det(r);
    ligne([nom, fmt(a), fmt(m), fmt(refSteinfort), pct(m, refSteinfort), pct(m, a), fmt(d.plafond), d.plafond_applique ? "oui" : "non"], w);
    if (Math.abs(m / refSteinfort - 1) > 0.2) ecarts.push(`c) Maison Steinfort ${nom} : ${pct(m, refSteinfort)} par rapport a l'annonce maisons x 0,93 x 200 m2`);
    if (Math.abs(m / a - 1) > 0.2) variations.push(`c) Maison Steinfort ${nom} : ${pct(m, a)} entre avant et apres`);
    if (m > d.plafond + 0.5) depassements.push(`c) Maison Steinfort ${nom}`);
  }
}

// ---------------------------------------------------------------------------
// d) Maison type par zone (Logement en chiffres n°20, prix medians des maisons)
// ---------------------------------------------------------------------------
console.log("\nd) Maison type : 160 m2, terrain 600 m2, 1985, bon etat, classe C, 2 places interieures");
console.log("   Median = prix median officiel des maisons de la zone (Logement en chiffres n°20).");
const ZONES: { zone: string; commune: string; median: number }[] = [
  { zone: "Canton de Luxembourg", commune: "Strassen", median: 1_300_000 },
  { zone: "Capellen-Mersch", commune: "Mamer", median: 1_005_000 },
  { zone: "Est", commune: "Grevenmacher", median: 842_500 },
  { zone: "Canton d'Esch-sur-Alzette", commune: "Esch-sur-Alzette", median: 740_000 },
  { zone: "Nord", commune: "Wiltz", median: 686_000 },
];
{
  const w = [26, 16, 11, 11, 11, 9, 9, 7, 3];
  ligne(["Zone", "Commune", "Avant", "Apres", "Median zone", "Ecart", "Var.", "Coef.", "P"], w);
  sep(w);
  for (const z of ZONES) {
    const inp: Partial<EstimationInputs> = { type: "maison", commune: z.commune, surfaceLiving: 160, surfaceLand: 600, energy: "C", yearBuilt: 1985, parkingInterior: 2 };
    const a = avant(inp).client_output.price_mid;
    const r = apres(inp);
    const m = r.client_output.price_mid;
    const d = det(r);
    ligne([z.zone, z.commune, fmt(a), fmt(m), fmt(z.median), pct(m, z.median), pct(m, a), String(d.market_coef), d.plafond_applique ? "oui" : "non"], w);
    if (Math.abs(m / z.median - 1) > 0.2) ecarts.push(`d) Maison type ${z.commune} (${z.zone}) : ${pct(m, z.median)} par rapport au median de la zone`);
    if (Math.abs(m / a - 1) > 0.2) variations.push(`d) Maison type ${z.commune} : ${pct(m, a)} entre avant et apres`);
    if (m > d.plafond + 0.5) depassements.push(`d) Maison type ${z.commune}`);
  }
}

// ---------------------------------------------------------------------------
// e) Maison de 1975, toiture refaite en 2018, fenetres en 2022 : poste par poste
// ---------------------------------------------------------------------------
console.log("\ne) Maison de 1975, toiture refaite en 2018, fenetres en 2022 (Steinfort, 160 m2, 600 m2, classe C, 2 places)");
{
  const r = apres({ type: "maison", commune: "Steinfort", surfaceLiving: 160, surfaceLand: 600, energy: "C", yearBuilt: 1975, parkingInterior: 2, works: [{ category: "toiture", year: 2018, amount: 0 }, { category: "menuiseries", year: 2022, amount: 0 }] });
  const d = det(r);
  const w = [18, 6, 13, 15, 14];
  ligne(["Poste", "Part", "Annee retenue", "Valeur restante", "Part x restante"], w);
  sep(w);
  for (const p of d.vetuste as { poste: string; part: number; annee: number; valeur_restante: number }[]) {
    ligne([p.poste, `${Math.round(p.part * 100)} %`, String(p.annee), `${(p.valeur_restante * 100).toFixed(0)} %`, `${(p.part * p.valeur_restante * 100).toFixed(2)} %`], w);
  }
  console.log(`Facteur de vetuste : ${(d.facteur_vetuste * 100).toFixed(2)} % ; bati ${fmt(d.bati_value)} ; terrain ${fmt(d.land_value)} ; coefficient de commune ${d.market_coef} ; prix ${fmt(r.client_output.price_mid)}`);
  const sans = apres({ type: "maison", commune: "Steinfort", surfaceLiving: 160, surfaceLand: 600, energy: "C", yearBuilt: 1975, parkingInterior: 2 });
  console.log(`Meme maison sans travaux : ${fmt(sans.client_output.price_mid)} (facteur ${(det(sans).facteur_vetuste * 100).toFixed(2)} %)`);
  if (isManualEstimate(r)) ecarts.push("e) aucun chiffre");
}

console.log("\nPlafonds depasses (doit etre vide) :");
console.log(depassements.length ? depassements.map((x) => `- ${x}`).join("\n") : "- aucun");
console.log("\nEcarts de plus de 20 % par rapport aux references officielles (signales sans ajustement) :");
console.log(ecarts.length ? ecarts.map((x) => `- ${x}`).join("\n") : "- aucun");
console.log("\nVariations de plus de 20 % entre avant (c5a8600) et apres (signalees sans ajustement) :");
console.log(variations.length ? variations.map((x) => `- ${x}`).join("\n") : "- aucune");
if (depassements.length) process.exit(1);
