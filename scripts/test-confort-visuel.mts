// Confort visuel (dec. 2026) : controle STATIQUE, sans navigateur, garde
// dans le projet. Regle de Julien : aucun texte, chiffre ou libelle coupe,
// tronque, debordant ou casse de travers, a aucune largeur, sur aucune page.
// Le controle en navigateur (scripts/controle-visuel/controler.mjs) est
// lance par Julien ; celui-ci tourne partout (bac a sable compris).
//
// Echoue s'il trouve, dans app/ et components/ (et lib/ pour le point 2) :
//  1. truncate, text-ellipsis, line-clamp (ou leurs equivalents CSS en
//     ligne) sur du texte ; exceptions motivees : EXCEPTIONS_COUPE ;
//  2. un montant, une surface, un pourcentage ou une date formates a la main
//     (toLocaleString, toLocaleDateString, Intl.NumberFormat,
//     Intl.DateTimeFormat, toFixed(..).replace(".", ","), « m² » ou « € »
//     colles a un nombre par une espace normale) hors du module commun
//     (lib/format/numbers.ts, lib/datetime.ts, components/ui/Valeur.tsx) et
//     de lib/admin/exports/format.ts (PDF, garde volontairement) ; lib/ est
//     lu aussi depuis dec. 2026, avec une liste d'exceptions motivees ;
//  3. un tableau de l'admin hors du modele commun (balise <table> ailleurs
//     que dans components/admin/AdminTable.tsx) ou un <th> de l'admin dans
//     un fichier qui n'utilise pas ce modele, ou qui se coupe ;
//  4. le module, les composants et les regles CSS communs absents ou
//     modifies (espace insecable, nowrap, chiffres a chasse fixe, defilement
//     dans le cadre, premiere colonne fixe, fiches sous 768 px) ;
//  5. un tableau public (hors admin) sans data-fiches, ou une cellule sans
//     data-label : sous 760 px, chaque ligne devient une fiche.
// Lancement : node --import tsx scripts/test-confort-visuel.mts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { formatValeur } from "../components/ui/Valeur";
import { decouperNomPropre } from "../components/ui/NomPropre";
import { formatPercent, formatPrice, formatSurface, insecable } from "../lib/format/numbers";
import { fautesInsecables } from "./insecables-regles.mjs";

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
  // De gauche a droite, en une fois : « messages/*.json » dans un commentaire
  // ou "image/*" dans une chaine n'ouvrent pas un commentaire. Avant le 28 dec.
  // 2026, tout le code qui suivait etait efface, donc jamais controle.
  return src.replace(/("(?:[^"\\\n]|\\.)*"|'[^'\s\\]*')|\/\*[\s\S]*?\*\/|(^|[^:"'`\\])\/\/[^\n]*/g, (m, chaine?: string, p1?: string) =>
    chaine !== undefined ? m : p1 !== undefined ? p1 + " ".repeat(m.length - p1.length) : m.replace(/[^\n]/g, " "),
  );
}
check("commentaires : « /* » dans un commentaire ou une chaine n'efface pas le code qui suit",
  sansCommentaires('// messages/*.json\na = "image/*"; b; /* c */ d // e\nf').replace(/ +/g, " ") === ' \na = "image/*"; b; d \nf');

const fichiers = [...walk("app"), ...walk("components")].sort();
const fichiersLib = walk("lib").sort();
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
const MODULE_COMMUN = new Set([
  "components/ui/Valeur.tsx",
  "components/ui/NomPropre.tsx",
  "lib/format/numbers.ts",
  "lib/datetime.ts",
  // Exception PDF documentee dans le fichier (espace fine U+202F illisible
  // dans les polices standard des PDF) : gardee telle quelle.
  "lib/admin/exports/format.ts",
]);
// Exceptions motivees : fichier -> raison, et regles levees (toutes si
// absentes). Ajouter une ligne ici demande une raison ecrite.
type Exception = { motif: string; regles?: string[] };
const CLE_DE_DATE =
  "date du jour (AAAA-MM-JJ), heure ou jour de la semaine a Luxembourg calcules pour comparer ou regrouper, jamais affiches tels quels";
const EXCEPTIONS_FORMAT: Record<string, Exception> = {
  // Textes envoyes aux modeles d'IA (jamais affiches tels quels).
  "lib/listing/writing-rules.ts": {
    motif: "consignes de redaction envoyees au modele (exemple de typographie « 1 200 000 € » cite dans la consigne), jamais affichees",
  },
  // Documents PDF : meme raison que lib/admin/exports/format.ts.
  "lib/estimation/value-opinion-pdf.ts": {
    motif: "avis de valeur en PDF (polices standard) : espaces ASCII voulues, l'espace fine d'Intl s'y affiche mal ; date recomposee pour la meme raison",
  },
  // Donnees sources, pas un affichage.
  "lib/data/luxembourg-prices.ts": {
    motif: "donnees de l'Observatoire de l'Habitat recopiees telles que publiees (« 5300 € - 9524 € »), lues par le moteur d'estimation (parseRange), jamais affichees telles quelles ; ne pas toucher (calibrage du moteur)",
  },
  // Couts des modeles d'IA (admin) : devise et precision absentes du module commun.
  "lib/claude/budget.ts": { motif: "couts en dollars (facture du fournisseur d'IA), admin seulement : devise absente du module commun", regles: ["Intl.NumberFormat"] },
  "lib/claude/pricing.ts": { motif: "couts a 4 decimales sous 0,01 (dollars ou euros), admin seulement : precision absente du module commun", regles: ["Intl.NumberFormat"] },
  // Cles de date et heures techniques.
  "lib/admin/pending-counts.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/admin/sales-summary.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/claude/deadlines.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/claude/record.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/claude/spend.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/claude/usage.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/conformite/ecrans/espace.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/pilotage/controle-google.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/pilotage/daily-task.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/pilotage/health.ts": { motif: CLE_DE_DATE, regles: ["Intl.DateTimeFormat"] },
  "lib/conformite/ecrans/dossier.ts": {
    motif: `${CLE_DE_DATE} ; et « JJ/MM HH:MM » (jourHeure), format court de l'admin conformite absent de lib/datetime.ts`,
    regles: ["Intl.DateTimeFormat"],
  },
  "lib/crm/contacts-outils.ts": {
    motif: "date de Luxembourg decoupee en jour, mois, annee, heure pour les calculs d'ecart et la saisie ; « JJ/MM/AAAA » des listes de contacts (sans espace a couper)",
    regles: ["Intl.DateTimeFormat"],
  },
  "lib/pilotage/index-requests.ts": {
    motif: `${CLE_DE_DATE} ; et « HH h MM » du journal (heure seule, format absent de lib/datetime.ts)`,
    regles: ["Intl.DateTimeFormat"],
  },
  "lib/pilotage/journal-view.ts": {
    motif: `${CLE_DE_DATE} ; et « JJ/MM HH:MM » du journal de pilotage, format absent de lib/datetime.ts`,
    regles: ["Intl.DateTimeFormat"],
  },
  "lib/conformite/mail.ts": {
    motif: "date longue avec le jour de la semaine (« jeudi 10 decembre 2026 ») dans le mail au client, format absent de lib/datetime.ts",
    regles: ["Intl.DateTimeFormat"],
  },
};
// Exceptions d'UNE ligne (28 dec. 2026) : la ligne exacte, une seule fois dans
// le fichier. Toute autre date ou heure du meme fichier fait toujours echouer.
const LIGNES_EXACTES: Record<string, { motif: string; ligne: string }> = {
  "lib/crm/import-apimo.ts": {
    motif: "heure des demandes d'Apimo, voulue et utile : le fichier la donne sans fuseau, cette ligne sert a la convertir en instant de Luxembourg, puis a montrer jour et heure dans l'apercu de l'import. Decoupee en nombres (formatToParts), jamais affichee telle quelle",
    ligne: 'const FORMAT_LUX = new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });',
  },
};
/** Retire la ligne exacte, une fois ; null si elle manque ou si elle est la deux fois. */
export function sansLigneExacte(src: string, ligne: string): string | null {
  const lignes = src.split("\n");
  const n = lignes.filter((l) => l === ligne).length;
  return n === 1 ? lignes.map((l) => (l === ligne ? "" : l)).join("\n") : null;
}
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
export function formatsMain(src: string, regles?: string[]): string[] {
  const s = sansCommentaires(src);
  const hits: string[] = [];
  for (const { re, nom } of FORMAT) {
    if (regles?.includes(nom)) continue;
    for (const m of s.matchAll(re)) hits.push(`${nom} (ligne ${ligneDe(s, m.index ?? 0)})`);
  }
  return hits;
}
{
  const fautes: string[] = [];
  for (const f of [...fichiers, ...fichiersLib]) {
    if (MODULE_COMMUN.has(f)) continue;
    const ex = EXCEPTIONS_FORMAT[f];
    if (ex && !ex.regles) continue;
    const exacte = LIGNES_EXACTES[f];
    const src = exacte ? (sansLigneExacte(read(f), exacte.ligne) ?? read(f)) : read(f);
    for (const h of formatsMain(src, ex?.regles)) fautes.push(`${f} : ${h}`);
  }
  for (const [f, { motif, ligne }] of Object.entries(LIGNES_EXACTES)) {
    const src = fichiersLib.concat(fichiers).includes(f) ? read(f) : "";
    const reste = sansLigneExacte(src, ligne);
    check(`exception d'une ligne : ${f}, ligne exacte presente une fois, motivee, sans exception de fichier`, reste !== null && motif.length >= 20 && !EXCEPTIONS_FORMAT[f]);
    check(`exception d'une ligne : ${f}, toute autre heure est toujours refusee (autre ligne, copie, ligne modifiee)`,
      formatsMain(sansLigneExacte(`${src}\nconst H = new Intl.DateTimeFormat("fr", { hour: "2-digit" });`, ligne) ?? "").length === formatsMain(reste ?? "").length + 1 &&
        formatsMain(sansLigneExacte(`${src}\nd.toLocaleTimeString("fr")`, ligne) ?? "").length === formatsMain(reste ?? "").length + 1 &&
        sansLigneExacte(`${src}\n${ligne}`, ligne) === null &&
        sansLigneExacte(src.replace(ligne, `${ligne} export const h = (x: Date) => FORMAT_LUX.format(x);`), ligne) === null);
  }
  check(`aucun montant, surface, pourcentage ou date formate a la main hors du module commun (app, components, lib : ${fichiers.length + fichiersLib.length} fichiers)`, fautes.length === 0, fautes.join("\n        "));
  const sansMotif = Object.entries(EXCEPTIONS_FORMAT).filter(([f, e]) => e.motif.trim().length < 20 || !fichiers.concat(fichiersLib).includes(f));
  check("exceptions de format : chacune motivee et visant un fichier qui existe", sansMotif.length === 0, sansMotif.map(([f]) => f).join(", "));
  check("exceptions par regle : une date technique ne leve pas les autres regles du fichier",
    formatsMain('new Intl.DateTimeFormat("en-CA"); `${n} €`', ["Intl.DateTimeFormat"]).length === 1);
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
// 4 bis. Tableaux publics : fiches sous 760 px (regle commune de globals.css)
// ---------------------------------------------------------------------------
export function tableauxSansFiches(src: string): string[] {
  const s = sansCommentaires(src);
  const hits: string[] = [];
  for (const m of s.matchAll(/<table\b[^>]*>/g)) if (!/\sdata-fiches\b/.test(m[0])) hits.push(`<table> sans data-fiches (ligne ${ligneDe(s, m.index ?? 0)})`);
  if (/<table\b/.test(s)) {
    for (const m of s.matchAll(/<td\b[^>]*>/g)) if (!/\sdata-label=/.test(m[0])) hits.push(`<td> sans data-label (ligne ${ligneDe(s, m.index ?? 0)})`);
    for (const m of s.matchAll(/<th\b[^>]*scope="row"[^>]*>/g)) if (!/\sdata-label=/.test(m[0])) hits.push(`<th scope="row"> sans data-label (ligne ${ligneDe(s, m.index ?? 0)})`);
  }
  return hits;
}
{
  const publics = fichiers.filter((f) => !f.startsWith("app/admin/") && !f.startsWith("components/admin/"));
  const fautes: string[] = [];
  let tables = 0;
  for (const f of publics) {
    const src = read(f);
    tables += [...sansCommentaires(src).matchAll(/<table\b/g)].length;
    for (const h of tableauxSansFiches(src)) fautes.push(`${f} : ${h}`);
  }
  check(`tableaux publics : data-fiches sur chaque <table>, data-label sur chaque cellule (${tables} tableau(x))`, fautes.length === 0, fautes.join("\n        "));
  check("controle des tableaux publics : detecte un <table> sans data-fiches et un <td> sans data-label",
    tableauxSansFiches('<table className="w-full"><tr><td>1</td></tr></table>').length === 2 &&
      tableauxSansFiches('<table data-fiches className="w-full"><tr><th scope="row" data-label={a}>x</th><td data-label={b}>1</td></tr></table>').length === 0);
  const g = read("app/globals.css");
  const bloc = g.slice(g.indexOf("Tableaux publics (dec. 2026)"));
  check("CSS des tableaux publics : cadre qui defile (et contient les elements en absolu), cellules sur une ligne au-dessus de 760 px",
    /\.tableau-cadre \{\s*position: relative;[^\n]*\n\s*overflow-x: auto;\s*max-width: 100%;\s*\}/.test(bloc) && /table\[data-fiches\] :is\(th, td\) \{\s*white-space: nowrap;\s*\}/.test(bloc));
  check("CSS des tableaux publics : fiches sous 760 px, intitule au-dessus de la valeur, sans hexadecimal",
    /@media \(max-width: 759\.98px\)/.test(bloc) &&
      /table\[data-fiches\] > tbody > tr > \[data-label\]::before \{\s*content: attr\(data-label\);\s*display: block;/.test(bloc) &&
      /table\[data-fiches\] > thead \{\s*position: absolute;/.test(bloc) &&
      !/#[0-9a-fA-F]{3,8}\b/.test(bloc));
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

// ---------------------------------------------------------------------------
// Relecture neutre (dec. 2026) : deux regles de plus
// ---------------------------------------------------------------------------
// a) Pourcentage colle au chiffre dans les textes francais et allemands
//    (« 5% » au lieu de « 5 % » avec espace insecable). L'anglais ecrit
//    « 5% » : exclu. intent_pages : textes figes par le test FAQ ; balises
//    meta et titres : longueurs limitees par les tests SEO (aucune coupure
//    possible : ces textes ne s'affichent pas dans la page).
{
  const fautes: string[] = [];
  const parcourir = (o: unknown, chemin: string, l: string) => {
    if (typeof o === "string") {
      const cle = chemin.split(".").at(-1) ?? "";
      if (/\d%/.test(o) && !(l === "de" && /\d%-/.test(o) && !/\d%(?!-)/.test(o)) && !cle.includes("meta") && !cle.endsWith("title") && !cle.startsWith("seo")) fautes.push(`${l} ${chemin}`);
    } else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) parcourir(v, chemin ? `${chemin}.${k}` : k, l);
  };
  for (const l of ["fr", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`)) as Record<string, unknown>;
    for (const [ns, v] of Object.entries(m)) if (ns !== "intent_pages") parcourir(v, ns, l);
  }
  check("textes fr et de : pourcentage jamais colle au chiffre (espace insecable)", fautes.length === 0, fautes.slice(0, 20).join("\n        "));
  const pays = walk("lib/acquisition").filter((f) => /\.ts$/.test(f) && !f.includes("__tests__"));
  const collees = pays.flatMap((f) => [...sansCommentaires(read(f)).matchAll(/\d%/g)].map((m) => `${f} ligne ${ligneDe(sansCommentaires(read(f)), m.index ?? 0)}`));
  check("frais d'acquisition par pays : pourcentage jamais colle au chiffre", collees.length === 0, collees.join("\n        "));
}
// b) Langue figee : sur les pages publiques (app/[locale], composants hors
//    admin), un formatage ne fige jamais le francais : il suit la langue de
//    la page. (lib/acquisition est exclu : ces textes n'existent qu'en
//    francais, la langue du formatage suit celle du texte.)
{
  const publics = fichiers.filter((f) => f.startsWith("app/[locale]/") || (f.startsWith("components/") && !f.startsWith("components/admin/")));
  const figes = publics.flatMap((f) => {
    const src = sansCommentaires(read(f));
    return [...src.matchAll(/\bformat[A-Za-z]*\([^()]*(?:\([^()]*\)[^()]*)*,\s*["']fr["']/g)].map((m) => `${f} ligne ${ligneDe(src, m.index ?? 0)}`);
  });
  check(`pages publiques : aucun formatage fige en francais (${publics.length} fichiers)`, figes.length === 0, figes.join("\n        "));
}

// ---------------------------------------------------------------------------
// Finitions (dec. 2026) : espaces insecables dans les textes
// ---------------------------------------------------------------------------
// Nombre et unite (« 4 % », « 1 600 000 € », « 10 km », « 2 ans »), groupes
// de milliers, dates (« 16 juillet 2026 », « 10. Dezember 2026 »,
// « December 10, 2026 ») et heures (« 6 h 00 ») : jamais d'espace normale,
// toujours U+00A0. Dans messages/*.json (fr, en, de ; sauf les textes figes
// NAMESPACES_FIGES, motives dans scripts/insecables-regles.mjs) et
// dans les fichiers de code qui portent des textes de pages
// (scripts/insecables-fichiers.mjs). Correction : node
// scripts/insecables-messages.mjs et node scripts/insecables-textes.mjs.
{
  const { fautesInsecables, corrigerInsecables, NAMESPACES_FIGES } = await import("./insecables-regles.mjs");
  const { FICHIERS_TEXTES } = await import("./insecables-fichiers.mjs");
  const fautes: string[] = [];
  const parcourir = (o: unknown, chemin: string) => {
    if (typeof o === "string") for (const f of fautesInsecables(o)) fautes.push(`${chemin} : ${f}`);
    else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) parcourir(v, chemin ? `${chemin}.${k}` : k);
  };
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`)) as Record<string, unknown>;
    for (const [ns, v] of Object.entries(m)) if (!NAMESPACES_FIGES.includes(ns)) parcourir(v, `messages/${l}.json ${ns}`);
  }
  check("messages/*.json : nombres, unites, montants, dates et heures avec espaces insecables", fautes.length === 0, `${fautes.length} faute(s)\n        ${fautes.slice(0, 20).join("\n        ")}`);
  const LITTERAL = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
  const fautesCode = FICHIERS_TEXTES.flatMap((f: string) => [...sansCommentaires(read(f)).matchAll(LITTERAL)].flatMap((m) => fautesInsecables(m[0]).map((x: string) => `${f} : ${x}`)));
  check(`textes des pages dans le code (${FICHIERS_TEXTES.length} fichiers) : espaces insecables`, fautesCode.length === 0, `${fautesCode.length} faute(s)\n        ${fautesCode.slice(0, 20).join("\n        ")}`);
  // Ce qu'Elena dit vraiment sur les sujets verrouilles, calcule par le code du site.
  const { reponsesVerrouillees } = await import("./test-helpers/elena-verrouillee");
  const dites = reponsesVerrouillees();
  const fautesElena = dites.flatMap((r) => fautesInsecables(r.texte).map((x: string) => `${r.langue} ${r.sujet} : ${x}`));
  check(`reponses figees d'Elena (${dites.length}, trois langues) : espaces insecables`, dites.length === 21 && fautesElena.length === 0, fautesElena.slice(0, 20).join("\n        "));
  const NB = "\u00a0";
  check("controle des espaces insecables : detecte et corrige « 4 % », « 1 600 000 € », « 16 juillet 2026 », « 6 h 00 », « {n} ans »",
    ["4 %", "1 600 000 €", "16 juillet 2026", "10. Dezember 2026", "December 10, 2026", "à 6 h 00", "{n} ans", "€ 1,600,000"].every((t) => fautesInsecables(t).length > 0) &&
      corrigerInsecables("1 600 000 €") === `1${NB}600${NB}000${NB}€` && corrigerInsecables("le 16 juillet 2026 à 6 h 00") === `le 16${NB}juillet${NB}2026 à 6${NB}h${NB}00` &&
      fautesInsecables(corrigerInsecables("4 % et 17 %, le 23 juillet 2024")).length === 0 && fautesInsecables("en 2026 4 biens").length === 0);
}

// Finitions (dec. 2026) : journal des e-mails (page Sante) en clair.
{
  const j = await import("../lib/email/journal");
  const manquants: string[] = [];
  for (const l of ["fr", "en", "de"]) {
    const p = (JSON.parse(read(`messages/${l}.json`)) as { admin_pilotage: Record<string, string> }).admin_pilotage;
    const cles = ["col_origin", ...["production", "preview", "local", "unknown"].map((o) => `email_origin_${o}`), ...j.TYPES_EMAIL.map((k) => j.cleTypeEmail(k)), ...j.MOTIFS_EMAIL.map((c) => j.cleMotifEmail(c)!.cle), "email_reason_smtp_code", "email_reason_other"];
    for (const c of cles) if (!p[c]) manquants.push(`${l} ${c}`);
  }
  const fr = (JSON.parse(read("messages/fr.json")) as { admin_pilotage: Record<string, string> }).admin_pilotage;
  check("journal des e-mails : origine, types et motifs traduits en fr, en, de", manquants.length === 0, manquants.join(", "));
  check("journal des e-mails : backup_report, smtp_not_configured, origines en clair",
    fr[j.cleTypeEmail("backup_report")] === "Rapport de sauvegarde" &&
      fr[j.cleMotifEmail("smtp_not_configured")!.cle] === "Réglages d'envoi absents (normal sur ton Mac)" &&
      j.origineEnvoi("production") === "production" && j.origineEnvoi("preview") === "preview" && j.origineEnvoi("local") === "local" && j.origineEnvoi("development") === "local" && j.origineEnvoi(null) === "unknown" &&
      fr.email_origin_production === "En ligne" && fr.email_origin_preview === "Préversion" && fr.email_origin_local === "Mon Mac (local)" &&
      j.cleMotifEmail("smtp_550")?.cle === "email_reason_smtp_code" && j.cleMotifEmail("XYZ")?.cle === "email_reason_other" && j.cleTypeEmail("inconnu") === "email_other");
}

// ---------------------------------------------------------------------------
// Lancement (10 dec. 2026) : controle etendu a TOUT l'admin (app/admin et
// components/admin). Les coupures (truncate, text-ellipsis, line-clamp) y
// sont deja cherchees par le point 1 (tous les fichiers d'app et de
// components). En plus :
//  a. nombres et unites : espaces insecables dans les chaines et le texte
//     JSX (memes regles que les traductions) ;
//  b. mots composes : texte JSX ecrit en dur, champ de la base (commune,
//     ville, adresse, lieu) et traduction a trait d'union affiches hors de
//     NomPropre ou TexteEntier ;
//  c. largeur fixe en px (w-[..px], min-w-[..px], style width/minWidth)
//     sur un champ de saisie ou un element qui contient du texte (un
//     max-w-[..px] n'est pas vise : une largeur maximale ne fait jamais
//     sortir un texte, il passe a la ligne dedans) ;
//  d. overflow hidden ou clip sur un element qui contient du texte ;
//  e. white-space: nowrap sur un texte long (plus de 25 caracteres dans une
//     langue au moins).
// Exceptions : EXCEPTIONS_ADMIN, chacune avec sa raison.
// ---------------------------------------------------------------------------
const MESSAGES = ["fr", "en", "de"].map((l) => JSON.parse(read(`messages/${l}.json`)) as Record<string, unknown>);
const valeurMessage = (cle: string): string[] =>
  MESSAGES.map((o) => cle.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o)).filter((v): v is string => typeof v === "string");
/** Fin de la balise ouvrante qui commence a debut (« <tag ... > »). */
function finOuverture(src: string, debut: number): { fin: number; autoFermee: boolean } {
  let prof = 0;
  let q = "";
  for (let i = debut + 1; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === q && src[i - 1] !== "\\") q = "";
      continue;
    }
    if (c === '"' || c === "'" || c === "`") q = c;
    else if (c === "{") prof++;
    else if (c === "}") prof--;
    else if (c === ">" && prof === 0) return { fin: i, autoFermee: src[i - 1] === "/" };
  }
  return { fin: src.length, autoFermee: true };
}
/** Element JSX qui contient l'index i : balise, ouverture, contenu jusqu'a sa fermeture. */
export function elementAutour(src: string, i: number): { balise: string; ouverture: string; contenu: string } | null {
  let debut = i;
  for (;;) {
    debut = src.lastIndexOf("<", debut - 1);
    if (debut < 0) return null;
    const m = /^<([A-Za-z][\w.]*)/.exec(src.slice(debut, debut + 60));
    if (!m) continue;
    const { fin, autoFermee } = finOuverture(src, debut);
    if (fin < i) continue;
    const balise = m[1];
    const ouverture = src.slice(debut, fin + 1);
    if (autoFermee) return { balise, ouverture, contenu: "" };
    let prof = 1;
    const re = new RegExp(`<(/?)${balise.replace(".", "\\.")}(?![\\w.])`, "g");
    re.lastIndex = fin + 1;
    for (let m2 = re.exec(src); m2; m2 = re.exec(src)) {
      if (m2[1]) prof--;
      else if (!finOuverture(src, m2.index).autoFermee) prof++;
      if (prof === 0) return { balise, ouverture, contenu: src.slice(fin + 1, m2.index) };
    }
    return { balise, ouverture, contenu: src.slice(fin + 1) };
  }
}
/** Le contenu affiche-t-il du texte ? (traduction, texte en dur, valeur).
 *  Les attributs (alt={t(..)}, src={x}), les gabarits (`${x}`) et le texte
 *  reserve aux lecteurs d'ecran (sr-only) ne comptent pas. */
const sansSrOnly = (c: string) => c.replace(/<(\w+)\b[^>]*className="sr-only"[^>]*>[\s\S]*?<\/\1>/g, "");
/** Retire la valeur des attributs (={...} equilibre) : alt={t(..)}, style={{..}}. */
function sansAttributs(c: string): string {
  let out = "";
  for (let i = 0; i < c.length; i++) {
    if (c[i] === "=" && c[i + 1] === "{") {
      let prof = 0;
      let j = i + 1;
      for (; j < c.length; j++) {
        if (c[j] === "{") prof++;
        else if (c[j] === "}" && --prof === 0) break;
      }
      out += '=""';
      i = j;
    } else out += c[i];
  }
  return out;
}
export function contientTexte(contenu: string): boolean {
  const c = sansAttributs(sansSrOnly(contenu));
  return (
    /(?<!=\s*)\{\s*\w+\(\s*["']/.test(c) ||
    /(?:[?:]|&&|\|\|)\s*\(?\s*\w+\(\s*["']/.test(c) ||
    /<(TexteEntier|NomPropre|Valeur)\b/.test(c) ||
    /(?<![=$]\s*)\{\s*[\w.?[\]]+\s*\}/.test(c) ||
    /(?:^|>)[^<>{}]*\p{L}{2,}[^<>{}]*</u.test(c)
  );
}
/** Traductions affichees dans un contenu (hors attributs et sr-only) : cles completes. */
function clesAppelees(contenu: string, vars: Map<string, string>): string[] {
  return [...sansAttributs(sansSrOnly(contenu)).matchAll(/(?<!=\s*\{\s*)\b(\w+)\(\s*["']([\w.]+)["']/g)].flatMap((m) => (vars.has(m[1]) ? [`${vars.get(m[1])}.${m[2]}`] : []));
}
function variablesTraduction(src: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const m of src.matchAll(/const (\w+) = (?:useTranslations|await getTranslations)\(\s*(?:\{[^}]*namespace:\s*)?["']([\w.]+)["']/g)) vars.set(m[1], m[2]);
  return vars;
}
export function fautesAdmin(src: string): Record<"unites" | "composes" | "largeurs" | "overflow" | "nowrap", string[]> {
  const s = sansCommentaires(src);
  const vars = variablesTraduction(s);
  const r = { unites: [] as string[], composes: [] as string[], largeurs: [] as string[], overflow: [] as string[], nowrap: [] as string[] };
  const ligne = (i: number) => `ligne ${ligneDe(s, i)}`;
  // a. nombres et unites (chaines et texte JSX)
  for (const m of s.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)) for (const f of fautesInsecables(m[0])) r.unites.push(`${f} (${ligne(m.index ?? 0)})`);
  for (const m of s.matchAll(/>([^<>]+)</g)) {
    if (/=>|;/.test(m[1])) continue;
    for (const f of fautesInsecables(m[1])) r.unites.push(`${f} (${ligne(m.index ?? 0)})`);
  }
  // b. mots composes
  for (const m of s.matchAll(/>([^<>{}]+)</g)) {
    const t = m[1];
    if (/=>|&&|\|\||;|\?|\(/.test(t)) continue;
    if (/\p{L}-\p{L}/u.test(t)) r.composes.push(`texte en dur « ${t.trim().slice(0, 40)} » (${ligne(m.index ?? 0)})`);
  }
  for (const m of s.matchAll(/>\s*\{([\w.?[\]]*\b(?:commune|communes|city|ville|city_label|locality|localite|quartier|address|adresse|street|rue|lieu|place)\b[\w.?[\]]*)\}/g)) r.composes.push(`{${m[1]}} hors NomPropre (${ligne(m.index ?? 0)})`);
  for (const m of s.matchAll(/\{(\w+)\(\s*["']([\w.]+)["'][^()]*(?:\([^()]*\)[^()]*)*\)\}/g)) {
    const avant = s.slice(0, m.index).trimEnd();
    if (avant.endsWith("=") || avant.endsWith("$") || /<(option|title|textarea)\b[^>]*>$/.test(avant) || !vars.has(m[1])) continue;
    if (valeurMessage(`${vars.get(m[1])}.${m[2]}`).some((v) => /\p{L}-\p{L}/u.test(v))) r.composes.push(`${m[1]}("${m[2]}") a mot compose hors TexteEntier (${ligne(m.index ?? 0)})`);
  }
  // c. largeurs fixes en px
  for (const m of s.matchAll(/(?<![\w-])(?:min-)?w-\[\d+(?:\.\d+)?px\]|\b(?:width|minWidth):\s*["']?[1-9]\d*(?:px)?["']?/g)) {
    const el = elementAutour(s, m.index ?? 0);
    if (el && (/^(input|textarea|select)$/.test(el.balise) || contientTexte(el.contenu))) r.largeurs.push(`${m[0]} sur <${el.balise}> (${ligne(m.index ?? 0)})`);
  }
  // d. overflow hidden ou clip sur du texte
  for (const m of s.matchAll(/(?<![\w-])(?:overflow-hidden|overflow-x-hidden|overflow-y-hidden|overflow-clip|overflow-x-clip|text-clip)(?![\w-])|\boverflow[XY]?:\s*["'](?:hidden|clip)["']/g)) {
    const el = elementAutour(s, m.index ?? 0);
    if (el && contientTexte(el.contenu)) r.overflow.push(`${m[0]} sur <${el.balise}> avec texte (${ligne(m.index ?? 0)})`);
  }
  // e. nowrap sur un texte long
  for (const m of s.matchAll(/(?<![\w-])whitespace-nowrap(?![\w-])|\bwhiteSpace:\s*["']nowrap["']/g)) {
    const el = elementAutour(s, m.index ?? 0);
    if (!el) continue;
    const textes = [...el.contenu.replace(/\{[^{}]*\}/g, "").matchAll(/(?:^|>)([^<>]+)(?:<|$)/g)].map((x) => x[1].trim());
    const longs = [...textes, ...clesAppelees(el.contenu, vars).flatMap(valeurMessage)].filter((x) => x.length > 25);
    if (longs.length) r.nowrap.push(`nowrap sur « ${longs[0].slice(0, 40)} » (${ligne(m.index ?? 0)})`);
  }
  return r;
}
{
  // Exceptions motivees : « fichier|extrait » -> raison.
  const EXCEPTIONS_ADMIN: Record<string, string> = {
    "components/admin/BeforeAfter.tsx|overflow-hidden": "comparateur avant/apres : les deux etiquettes courtes en position absolue (« Avant », « Apres ») restent dans la photo ; le cadre coupe les deux images aux coins arrondis.",
    "app/admin/affaires/_components/FicheView.tsx|minWidth:": "matrice des pieces par partie, dans un cadre qui defile en largeur (k-scroll) : la largeur minimale suit le nombre de parties pour que chaque colonne garde ses libelles entiers ; le cadre defile, la page jamais.",
    "components/admin/BannerFields.tsx|overflow-hidden": "apercu de la carte publique : photo, ruban d'etat (lui-meme coupe par son propre cadre) et pastille en position absolue, comme sur le site ; le texte « pas de photo » est centre et court.",
  };
  const admin = fichiers.filter((f) => (f.startsWith("app/admin/") || f.startsWith("components/admin/")) && f.endsWith(".tsx"));
  const parType: Record<string, string[]> = { unites: [], composes: [], largeurs: [], overflow: [], nowrap: [] };
  const exUtilisees = new Set<string>();
  for (const f of admin) {
    const r = fautesAdmin(read(f));
    for (const [k, v] of Object.entries(r))
      for (const x of v) {
        const cle = `${f}|${x.split(" ")[0]}`;
        if (EXCEPTIONS_ADMIN[cle]) exUtilisees.add(cle);
        else parType[k].push(`${f} : ${x}`);
      }
  }
  const exInutiles = Object.keys(EXCEPTIONS_ADMIN).filter((k) => !exUtilisees.has(k));
  check("admin : chaque exception sert encore (sinon la retirer)", exInutiles.length === 0, exInutiles.join(", "));
  check(`admin (${admin.length} fichiers) : nombres et unites avec espaces insecables`, parType.unites.length === 0, parType.unites.slice(0, 20).join("\n        "));
  check("admin : noms de communes et mots composes dans NomPropre ou TexteEntier", parType.composes.length === 0, `${parType.composes.length}\n        ${parType.composes.join("\n        ")}`);
  check("admin : aucune largeur fixe en px sur un champ ou un texte", parType.largeurs.length === 0, parType.largeurs.join("\n        "));
  check("admin : aucun overflow hidden ou clip sur du texte", parType.overflow.length === 0, parType.overflow.join("\n        "));
  check("admin : aucun nowrap sur un texte long", parType.nowrap.length === 0, parType.nowrap.join("\n        "));
  const exInconnues = Object.entries(EXCEPTIONS_ADMIN).filter(([k, v]) => v.length < 40 || !admin.includes(k.split("|")[0]));
  check("admin : exceptions motivees et visant un fichier qui existe", exInconnues.length === 0, exInconnues.map(([k]) => k).join(", "));
  // Le controle lui-meme.
  const exemple = fautesAdmin(`const t = useTranslations("admin_security");
<p className="truncate overflow-hidden">{t("email")}</p>
<span className="whitespace-nowrap">Un texte beaucoup trop long pour une ligne</span>
<input className="min-w-[260px]" />
<td>{r.commune}</td>
<p>Mondorf-les-Bains</p>
<p>{n} jours</p>
<div className="overflow-hidden rounded"><img src="a" /></div>`);
  check("controle de l'admin : detecte chaque cas, ignore une image coupee aux coins",
    exemple.overflow.length === 1 && exemple.nowrap.length === 1 && exemple.largeurs.length === 1 && exemple.unites.length === 1 && exemple.composes.length === 3);
}

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
