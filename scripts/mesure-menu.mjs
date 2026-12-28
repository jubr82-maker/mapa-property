// Lancement (10 dec. 2026) : largeur du menu du haut, libelle par libelle,
// avec les metriques reelles d'Archivo (public/fonts, instances 400 et 600 ;
// graisse 500 = moyenne, l'axe wght de la police variable etant lineaire
// entre ses instances). Lecture seule, sans reseau.
// Usage : node scripts/mesure-menu.mjs <taille px> <interlettrage em> <marge par libelle px> <ecart entre libelles px>
// Variables : BLOC (langue + jour/nuit), LOGO (hauteur), PADLOGO, GG (ecart de grille), MARGE (marge laterale).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// fontkit n'est pas une dependance directe : on prend celui de pdfkit, quelle
// que soit sa version (plus de chemin interne de pnpm fige).
const depuisProjet = createRequire(import.meta.url);
const fk = createRequire(depuisProjet.resolve("pdfkit"))("fontkit");

const racine = new URL("../", import.meta.url);
const police = (nom) => fk.create(readFileSync(new URL(`public/fonts/${nom}`, racine)));
const r400 = police("Archivo-Regular.ttf");
const r600 = police("Archivo-SemiBold.ttf");
const mono = police("JetBrainsMono-Regular.ttf");
function adv(font, txt) {
  let a = 0;
  for (const p of font.layout(txt).positions) a += p.xAdvance;
  return a / font.unitsPerEm;
}
// graisse 500 : moyenne des instances 400 et 600 (interpolation lineaire de l'axe wght)
const w500 = (t) => (adv(r400, t) + adv(r600, t)) / 2;

const LANGUES = ["fr", "en", "de"];
const msgs = Object.fromEntries(
  LANGUES.map((l) => [l, JSON.parse(readFileSync(new URL(`messages/${l}.json`, racine), "utf8")).nav]),
);
const [size, track, pad, gap] = process.argv.slice(2).map(Number);
if (![size, track, pad, gap].every(Number.isFinite)) {
  console.error("Usage : node scripts/mesure-menu.mjs <taille px> <interlettrage em> <marge par libelle px> <ecart entre libelles px>");
  process.exit(1);
}

const somme = (t) => t.reduce((a, b) => a + b);
const item = (l, s, chev) => {
  const t = s.toLocaleUpperCase(l);
  return w500(t) * size + track * size * t.length + 2 * pad + (chev ? 4 + 10 : 0);
};
const gauche = (l) => [item(l, msgs[l].buy, 1), item(l, msgs[l].sell, 1), item(l, msgs[l].rent, 1)];
const droite = (l) => [item(l, msgs[l].off_market, 0), item(l, msgs[l].services, 1), item(l, msgs[l].agency, 1)];

for (const l of LANGUES) {
  const dit = (t) => `${t.map((x) => x.toFixed(1)).join(" + ")} = ${(somme(t) + gap * 2).toFixed(1)}`;
  console.log(l, "gauche", dit(gauche(l)), "| droite", dit(droite(l)));
}
console.log("FR mono 11px 0.2em :", (adv(mono, "FR") * 11 + 0.2 * 11 * 2).toFixed(1));

// total = 2*max(gauche, droite+8+bloc) + logo + padLogo + 2*gapGrille + 2*margeLaterale
const reglage = (nom, defaut) => Number(process.env[nom] || defaut);
const bloc = reglage("BLOC", 108.6);
const logoH = reglage("LOGO", 76);
const padLogo = reglage("PADLOGO", 32);
const gg = reglage("GG", 16);
const marge = reglage("MARGE", 24);
for (const l of LANGUES) {
  const L = somme(gauche(l)) + gap * 2;
  const R = somme(droite(l)) + gap * 2 + 8 + bloc;
  const logo = Math.round((logoH * 1600) / 336);
  console.log("TOTAL", l, "G", L.toFixed(0), "D", R.toFixed(0), "logo", logo, "=>", (2 * Math.max(L, R) + logo + padLogo + 2 * gg + 2 * marge).toFixed(0));
}
