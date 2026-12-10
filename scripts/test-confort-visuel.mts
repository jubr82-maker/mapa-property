// Confort visuel (dec. 2026) : controle STATIQUE, sans navigateur, garde
// dans le projet. Regle de Julien : aucun texte, chiffre ou libelle coupe,
// tronque, debordant ou casse de travers, a aucune largeur, sur aucune page.
// Le controle en navigateur (scripts/controle-visuel/controler.mjs) est
// lance par Julien ; celui-ci tourne partout (bac a sable compris).
//
// Echoue s'il trouve, dans app/ et components/ :
//  1. truncate, text-ellipsis, line-clamp (ou leurs equivalents CSS en
//     ligne) sur du texte ; exceptions motivees : EXCEPTIONS_COUPE ;
//  2. un montant, une surface, un pourcentage ou une date formates a la main
//     (toLocaleString, toLocaleDateString, Intl.NumberFormat,
//     Intl.DateTimeFormat, toFixed(..).replace(".", ","), « m² » ou « € »
//     colles a un nombre par une espace normale) hors du module commun
//     (lib/format/numbers.ts, lib/datetime.ts, components/ui/Valeur.tsx) et
//     de lib/admin/exports/format.ts (PDF, garde volontairement) ;
//  3. un tableau de l'admin hors du modele commun (balise <table> ailleurs
//     que dans components/admin/AdminTable.tsx) ou un <th> de l'admin dans
//     un fichier qui n'utilise pas ce modele, ou qui se coupe ;
//  4. le module, les composants et les regles CSS communs absents ou
//     modifies (espace insecable, nowrap, chiffres a chasse fixe, defilement
//     dans le cadre, premiere colonne fixe, fiches sous 768 px).
// Lancement : node --import tsx scripts/test-confort-visuel.mts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { formatValeur } from "../components/ui/Valeur";
import { decouperNomPropre } from "../components/ui/NomPropre";
import { formatPercent, formatPrice, formatSurface, insecable } from "../lib/format/numbers";

const root = join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const walk = (dir: string): string[] => {
  const out: string[] = [];
  for (const e of readdirSync(join(root, dir))) {
    const p = `${dir}/${e}`;
    if (statSync(join(root, p)).isDirectory()) out.push(...walk(p));
    else if (/\.(tsx|ts)$/.test(e)) out.push(p);
  }
  return out;
};

let ok = 0;
let ko = 0;
function check(nom: string, cond: boolean, detail = "") {
  if (cond) {
    ok++;
    console.log(`  OK    ${nom}`);
  } else {
    ko++;
    console.log(`  ECHEC ${nom}${detail ? `\n        ${detail}` : ""}`);
  }
}

// Commentaires retires (les explications citent les motifs interdits).
function sansCommentaires(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, p1: string) => p1 + " ".repeat(m.length - p1.length));
}

const fichiers = [...walk("app"), ...walk("components")].sort();
const ligneDe = (src: string, index: number) => src.slice(0, index).split("\n").length;

// ---------------------------------------------------------------------------
// 1. Coupures de texte
// ---------------------------------------------------------------------------
// Exceptions motivees : fichier -> raison. Aucune a ce jour (dec. 2026) :
// les seules coupures gardees sont des overflow-hidden de decor ou d'image
// (coins arrondis, carrousels, bandeau « Vendu » en diagonale), que ce
// controle ne vise pas.
const EXCEPTIONS_COUPE: Record<string, string> = {};
const COUPE = [
  { re: /(?<![\w-])truncate(?![\w-])/g, nom: "truncate" },
  { re: /(?<![\w-])text-ellipsis(?![\w-])/g, nom: "text-ellipsis" },
  { re: /(?<![\w-])line-clamp-(?:\d+|\[)/g, nom: "line-clamp" },
  { re: /WebkitLineClamp|textOverflow\s*:|text-overflow\s*:\s*ellipsis/g, nom: "coupure en style" },
];
export function coupures(src: string): string[] {
  const s = sansCommentaires(src);
  const hits: string[] = [];
  for (const { re, nom } of COUPE) for (const m of s.matchAll(re)) hits.push(`${nom} (ligne ${ligneDe(s, m.index ?? 0)})`);
  return hits;
}
{
  const fautes: string[] = [];
  for (const f of fichiers) {
    if (EXCEPTIONS_COUPE[f]) continue;
    for (const h of coupures(read(f))) fautes.push(`${f} : ${h}`);
  }
  check(`aucun truncate, text-ellipsis ni line-clamp sur du texte (${fichiers.length} fichiers)`, fautes.length === 0, fautes.slice(0, 15).join("\n        "));
  check("controle des coupures : detecte truncate et line-clamp-2, ignore « truncated » et les commentaires",
    coupures('<p className="truncate">x</p><h3 className="line-clamp-2">').length === 2 && coupures("const { truncated } = r; // truncate").length === 0);
}

// ---------------------------------------------------------------------------
// 2. Formatage a la main des montants, surfaces, pourcentages et dates
// ---------------------------------------------------------------------------
// Fichiers autorises : le module commun et l'exception PDF documentee.
const MODULE_COMMUN = new Set(["components/ui/Valeur.tsx", "components/ui/NomPropre.tsx"]);
// Exceptions motivees (fichier -> raison).
const EXCEPTIONS_FORMAT: Record<string, string> = {
  "components/chatbot/chatbot-knowledge.ts":
    "consignes envoyees au modele d'Elena (texte de travail du modele, jamais affiche tel quel a l'ecran) : montants ecrits en toutes lettres dans la langue de la consigne",
};
const FORMAT = [
  { re: /\.toLocale(?:Date|Time)?String\(/g, nom: "toLocaleString" },
  { re: /\bIntl\.NumberFormat\b/g, nom: "Intl.NumberFormat" },
  { re: /\bIntl\.DateTimeFormat\b/g, nom: "Intl.DateTimeFormat" },
  { re: /\.toFixed\(\d\)\s*\.replace\(/g, nom: "toFixed().replace() (decimale a la main)" },
  // Unite collee a une valeur par une espace NORMALE (U+0020) : dans un
  // gabarit `${x} m²`, en JSX {x} m², ou en concatenation x + " €".
  { re: /[}\d)]\x20(?:m²|€)/g, nom: "espace normale avant l'unite" },
  { re: /\+\s*["'`]\x20(?:m²|€|k€|M€)/g, nom: "espace normale avant l'unite (concatenation)" },
  { re: /€\x20\$\{/g, nom: "espace normale apres €" },
  // (modulo exclu : "%" suivi d'une operande)
  { re: /[})]\x20%(?!\s*[\w$({])/g, nom: "espace normale avant %" },
  { re: /k\x20€|\}k\x20?€/g, nom: "milliers « k € » a la main" },
];
export function formatsMain(src: string): string[] {
  const s = sansCommentaires(src);
  const hits: string[] = [];
  for (const { re, nom } of FORMAT) for (const m of s.matchAll(re)) hits.push(`${nom} (ligne ${ligneDe(s, m.index ?? 0)})`);
  return hits;
}
{
  const fautes: string[] = [];
  for (const f of fichiers) {
    if (MODULE_COMMUN.has(f) || EXCEPTIONS_FORMAT[f]) continue;
    for (const h of formatsMain(read(f))) fautes.push(`${f} : ${h}`);
  }
  check("aucun montant, surface, pourcentage ou date formate a la main hors du module commun", fautes.length === 0, fautes.join("\n        "));
  check("controle des formats : detecte toLocaleString, Intl.NumberFormat, `${x} m²`, {x} €, + \" €\", toFixed().replace()",
    formatsMain("n.toLocaleString('fr-FR')").length === 1 &&
      formatsMain("new Intl.NumberFormat('fr-FR')").length === 1 &&
      formatsMain("`${surface} m²`").length === 1 &&
      formatsMain("<td>{prix} €</td>").length === 1 &&
      formatsMain('n + " €"').length === 1 &&
      formatsMain('v.toFixed(2).replace(".", ",")').length === 1 &&
      formatsMain("<span>{taux} %</span>").length === 1 &&
      formatsMain("style={{ width: `${pct}%` }}").length === 0 &&
      formatsMain("const j = (i + 1) % FONDS.length;").length === 0 &&
      formatsMain("formatPrice(n, locale) // 10 180 €").length === 0 &&
      formatsMain('label: "Prix (€)"').length === 0);
  // L'exception PDF reste a part, inchangee dans son principe.
  const pdf = read("lib/admin/exports/format.ts");
  check("exports PDF : formatteur propre garde (espace ASCII, jamais Intl)", /ESPACE ASCII normale/.test(pdf) && !/new Intl\.NumberFormat/.test(sansCommentaires(pdf)));
}

// ---------------------------------------------------------------------------
// 3. Tableaux de l'admin : modele commun
// ---------------------------------------------------------------------------
{
  const admin = fichiers.filter((f) => f.startsWith("app/admin/") || f.startsWith("components/admin/"));
  const tablesHors: string[] = [];
  const thHors: string[] = [];
  const thCoupes: string[] = [];
  for (const f of admin) {
    if (f === "components/admin/AdminTable.tsx") continue;
    const s = sansCommentaires(read(f));
    for (const m of s.matchAll(/<table\b/g)) tablesHors.push(`${f} (ligne ${ligneDe(s, m.index ?? 0)})`);
    const ths = [...s.matchAll(/<th\b[^>]*>/g)];
    if (ths.length && !/<AdminTable\b/.test(s)) thHors.push(f);
    for (const m of ths) {
      if (/whitespace-normal|whitespace-pre-wrap|break-all|break-words|truncate|max-w-|(?<![\w-])w-\[/.test(m[0])) thCoupes.push(`${f} (ligne ${ligneDe(s, m.index ?? 0)})`);
    }
  }
  check(`tableaux de l'admin : toute balise <table> passe par AdminTable (${admin.length} fichiers)`, tablesHors.length === 0, tablesHors.slice(0, 15).join(", "));
  check("tableaux de l'admin : tout <th> dans un fichier au modele commun", thHors.length === 0, thHors.join(", "));
  check("tableaux de l'admin : aucun titre de colonne coupe ou borne en largeur", thCoupes.length === 0, thCoupes.join(", "));
  const comp = read("components/admin/AdminTable.tsx");
  check("AdminTable : cadre k-tab-cadre, tableau k-tab, sans etat ni hook", /className=\{cadre \? `k-tab-cadre \$\{cadre\}` : "k-tab-cadre"\}/.test(comp) && /k-tab \$\{className\}/.test(comp) && !/"use client"|useState|useEffect/.test(comp));
  const css = read("app/admin/admin-theme.css");
  const bloc = css.slice(css.indexOf("5. Modele unique des tableaux"));
  check("CSS du modele : defilement horizontal dans le cadre", /\.k-tab-cadre \{[^}]*overflow-x: auto;[^}]*max-width: 100%;/.test(bloc));
  check("CSS du modele : cellules et titres sur une ligne", /\.k-tab :is\(th, td\) \{ white-space: nowrap; \}/.test(bloc) && /\.k-tab th \{ overflow-wrap: normal; word-break: keep-all; \}/.test(bloc));
  check("CSS du modele : premiere colonne fixe, fond opaque du theme (variables)", /> :first-child:not\(\[colspan\]\) \{\s*position: sticky;\s*left: 0;\s*z-index: 1;\s*background-color: var\(--k-tab-fond\);/.test(bloc) && /--k-tab-fond: var\(--bg\);/.test(bloc) && !/#[0-9a-fA-F]{3,8}\b/.test(bloc));
  check("CSS du modele : texte long coupe entre les mots seulement, chiffres a droite en chasse fixe", /\.k-tab-texte \{[^}]*white-space: normal;[^}]*word-break: normal;/.test(bloc) && /\.k-num \{ text-align: right; font-variant-numeric: tabular-nums; \}/.test(bloc));
  const mobile = read("app/admin/admin-mobile.css");
  check("fiches sous 768 px (systeme existant) : intitule au-dessus de la valeur, plus de colonne fixe", /@media \(max-width: 767\.98px\)/.test(mobile) && /table\[data-cards\] td\[data-label\]::before \{\s*content: attr\(data-label\);\s*display: block;/.test(mobile) && /table\[data-cards\] > tbody > tr > td:first-child \{\s*position: static;/.test(mobile));
}

// ---------------------------------------------------------------------------
// 4. Module et composants communs
// ---------------------------------------------------------------------------
{
  const g = read("app/globals.css");
  check("CSS global : .valeur sur une ligne, chiffres a chasse fixe", /\.valeur \{\s*white-space: nowrap;\s*font-variant-numeric: tabular-nums;\s*\}/.test(g));
  check("CSS global : .mot-entier sur une ligne ; .date-pastille met la pastille sous la date", /\.mot-entier \{\s*white-space: nowrap;\s*\}/.test(g) && /\.date-pastille \{\s*display: inline-flex;\s*flex-direction: column;/.test(g));
  const v = read("components/ui/Valeur.tsx");
  check("Valeur : classe globale valeur, pas de whitespace-nowrap (remis a la ligne sur telephone)", /"valeur"/.test(v) && !/whitespace-nowrap/.test(sansCommentaires(v)) && !/"use client"/.test(v));
  const sansEspace = (x: string) => !/\x20/.test(x);
  check("prix : « 10 180 € » sans espace ordinaire (fr), « €10,180 » (en), « 10.180 € » (de)",
    formatValeur("prix", 10180, "fr").replace(/\s/g, " ") === "10 180 €" && sansEspace(formatValeur("prix", 10180, "fr")) && formatValeur("prix", 10180, "en") === "€10,180" && formatValeur("prix", 10180, "de").replace(/\s/g, " ") === "10.180 €");
  check("surface : « 835 m² » avec espace insecable, « 136,9 m² »", formatSurface(835, "fr") === "835 m²" && formatSurface(136.9, "fr") === "136,9 m²" && formatValeur("surface", 835, "de") === "835 m²");
  check("pourcentage : « 12,5 % » sans espace ordinaire ; taux en fraction « 6 % »", formatPercent(12.5, "fr").replace(/\s/g, " ") === "12,5 %" && sansEspace(formatPercent(12.5, "fr")) && formatValeur("taux", 0.06, "fr").replace(/\s/g, " ") === "6 %");
  check("centimes : « 1 234,50 € »", formatPrice(1234.5, "fr", { decimals: 2 }).replace(/\s/g, " ") === "1 234,50 €");
  check("date courte : « 28 févr. 2027 » (fr), « 28 Feb 2027 » (en), « 28. Feb. 2027 » (de)",
    formatValeur("date", "2027-02-28", "fr") === "28 févr. 2027" && formatValeur("date", "2027-02-28", "en") === "28 Feb 2027" && formatValeur("date", "2027-02-28", "de") === "28. Feb. 2027");
  check("valeur absente ou invalide : texte vide", formatValeur("prix", null) === "" && formatValeur("surface", "abc") === "" && formatValeur("date", "") === "");
  check("valeur inseree dans une phrase : espaces insecables", insecable("1 janvier 2026") === "1 janvier 2026");
  const morceaux = decouperNomPropre("12 route de Mondorf-les-Bains, L-3450 Esch-sur-Alzette");
  check("noms composes : Mondorf-les-Bains, L-3450 et Esch-sur-Alzette gardes entiers, coupure entre les mots",
    morceaux.filter((m) => m.entier).map((m) => m.mot.replace(/,$/, "")).join("|") === "Mondorf-les-Bains|L-3450|Esch-sur-Alzette" && morceaux.map((m) => m.mot).join("") === "12 route de Mondorf-les-Bains, L-3450 Esch-sur-Alzette");
  const np = read("components/ui/NomPropre.tsx");
  check("NomPropre : span mot-entier (pas de trait d'union insecable U+2011)", /className="mot-entier"/.test(np) && !/‑/.test(np));
}

// ---------------------------------------------------------------------------
// 5. Ventes realisees : vue hors ligne, modele commun
// ---------------------------------------------------------------------------
{
  const vue = read("app/admin/ventes-realisees/VentesTableau.tsx");
  check("ventes : vue des tableaux non async, donnees en props", /export function VentesTableau\(/.test(vue) && !/async function VentesTableau|await /.test(vue) && /<AdminTable/.test(vue));
  check("ventes : montants et surfaces par Valeur, date et pastille par DateAvecPastille, communes par NomPropre",
    /<Valeur type="prix" valeur=\{r\.prix_vente\}/.test(vue) && /<Valeur type="surface"/.test(vue) && /<DateAvecPastille/.test(vue) && /<NomPropre texte=\{r\.commune\}/.test(vue));
  check("ventes : ecran hors ligne a donnees fictives (10 180 € au m², Mondorf-les-Bains, a venir)", /Mondorf-les-Bains/.test(read("scripts/captures-2b/ecrans-ventes.tsx")) && /aVenir: true/.test(read("scripts/captures-2b/ecrans-ventes.tsx")));
}

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
