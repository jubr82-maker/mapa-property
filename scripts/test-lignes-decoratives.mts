// Aucune ligne decorative dans le contenu du site public (30 dec. 2026) :
// permises seulement en en-tete et en pied de page. Tableau des taux sans
// bordure, marge basse plus haute que la bulle d'Elena. Lecture des fichiers et
// rendu en memoire : ni reseau ni base.
// Lancement : pnpm test:lignes
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 1500) : e}`);
  }
};

const fichiers = (d: string): string[] =>
  readdirSync(join(racine, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${d}/${f.name}`) : f.name.endsWith(".tsx") ? [`${d}/${f.name}`] : []));
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** En-tete et pied de page : lignes discretes permises. */
const PERMIS = new Set(["components/layout/Header.tsx", "components/layout/Footer.tsx", "components/effects/ScrollProgressBar.tsx"]);
const publics = [...fichiers("app"), ...fichiers("components")].filter((f) => !/^(app|components)\/admin\//.test(f) && !PERMIS.has(f));

/** Filets dores : traits d'un pixel ou deux, bordure doree d'un seul cote, separateurs dores. */
export function lignesDorees(source: string): string[] {
  const trouves: string[] = [];
  for (const m of sansCommentaires(source).matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
    const c = m[1].split(/\s+/);
    // Barre d'avancement d'un formulaire : une information, pas un decor.
    if (c.includes("transition-[width]")) continue;
    const a = (r: RegExp) => c.some((x) => r.test(x));
    const dore = a(/^(?:bg|border|divide)-(?:gold|copper|accent-warm)(?:-|\/|$)/) || a(/^bg-current$/);
    const trait = a(/^(?:h|w)-(?:px|0\.5|\[[12]px\])$/) || a(/^border-[tblrxy](?:-\d)?$/) || a(/^divide-[xy]$/);
    if (dore && trait) trouves.push(m[1]);
  }
  // Styles en ligne : trait dore, ou hauteur ou largeur d'un ou deux pixels sur fond dore.
  for (const m of sansCommentaires(source).matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
    const s = m[1];
    const dore = /var\(--(?:color-)?(?:gold|copper|accent-warm)/.test(s);
    if (dore && (/border(?:Top|Right|Bottom|Left)\s*:/.test(s) || /\b(?:height|width)\s*:\s*["']?[12](?:px)?["']?\s*(?:,|$)/.test(s))) trouves.push(s.trim());
  }
  return trouves;
}

test("le controle reconnait un filet dore et laisse passer un bouton", () => {
  assert.equal(lignesDorees('<div className="h-px w-24 bg-gold/40" />').length, 1);
  assert.equal(lignesDorees('<aside className="border-l-2 border-gold pl-6">').length, 1);
  assert.equal(lignesDorees('<dl className="divide-y divide-gold/40">').length, 1);
  assert.equal(lignesDorees('<div style={{ height: 1, background: "var(--gold)" }} />').length, 1);
  assert.equal(lignesDorees('<p style={{ color: "var(--gold)" }}>').length, 0);
  assert.equal(lignesDorees('<a className="rounded-full border border-gold px-5">').length, 0);
});

test(`aucun filet dore dans le contenu (${publics.length} fichiers publics)`, () => {
  assert.ok(publics.length > 100, String(publics.length));
  assert.deepEqual(publics.flatMap((f) => lignesDorees(lire(f)).map((c) => `${f} : ${c}`)), []);
});

test("fond du site : plus aucune courbe, ni dans le code ni dans la feuille de style", () => {
  assert.ok(!/<svg|<path|<animate/.test(lire("components/effects/AmbientBackgroundLite.tsx")));
  assert.ok(!/ambient-filament|mapa-filament|--ambient-stroke/.test(lire("app/globals.css")));
  assert.ok(!/bg-|h-px|h-0\.5/.test(sansCommentaires(lire("components/ui/SignatureLine.tsx"))));
});

// 2 janv. 2027 : vrai tableau a fond alterne (detail : scripts/test-simulateurs-2027.mts).
test("taux moyens : libelle a gauche, taux a droite, aucune bordure, taux jamais coupe", () => {
  const s = sansCommentaires(lire("components/simulators/RatesTable.tsx"));
  assert.ok(!/border(?!-separate|-spacing-0)|divide-/.test(s));
  assert.ok(/<table data-fiches="deux-lignes"/.test(s) && /<th role="rowheader" scope="row"/.test(s) && /<td role="cell"[^>]*text-right/.test(s) && /<Valeur /.test(s));
  assert.ok(!/truncate|line-clamp|overflow-hidden/.test(s));
});

// 31 dec. 2026 : deux defauts vus en ligne par Julien, page Estimer.
test("recherches en cours et rangee « Immeuble de rapport » : aucune bordure, le fond des quatre cartes de choix", () => {
  const questionnaire = sansCommentaires(lire("components/forms/EstimateQuestionnaire.tsx"));
  const fonction = (nom: string) => {
    const debut = questionnaire.indexOf(`function ${nom}(`);
    assert.ok(debut > 0, nom);
    return questionnaire.slice(debut, questionnaire.indexOf("\n}\n", debut));
  };
  const bordure = /(?:^|[\s"'`:])(?:border|divide|outline|ring)(?:-|(?=[\s"'`]))/;
  assert.ok(bordure.test('"rounded-md border border-line"') && bordure.test('"border-y border-line"') && bordure.test('"hover:border-gold"') && !bordure.test('"rounded-[18px] bg-ink/10"'));
  const cartes = fonction("ChoiceTile");
  for (const [nom, source] of [["OpenSearches", sansCommentaires(lire("components/searches/OpenSearches.tsx"))], ["LigneImmeuble", fonction("LigneImmeuble")]]) {
    assert.ok(!bordure.test(source), nom);
    for (const classe of ["rounded-[18px]", "bg-ink/[0.06]", "hover:bg-ink/10"]) assert.ok(source.includes(classe) && cartes.includes(classe), `${nom} ${classe}`);
  }
});

test("pied de page : la marge du bas depasse la bulle d'Elena", () => {
  const bulle = lire("components/chatbot/ChatbotBubble.tsx");
  // Tailwind : une unite vaut 4 px. Ecart du bas + plus grande taille de la bulle.
  const ecart = Number(/fixed bottom-(\d+) right-\d+ z-50 inline-flex/.exec(bulle)?.[1] ?? NaN) * 4;
  const taille = Math.max(...[...bulle.matchAll(/(?:^|[\s:])size-(1[0-9])\b/g)].map((m) => Number(m[1]) * 4));
  const marge = Number(/pb-\[calc\((\d+(?:\.\d+)?)rem\+env\(safe-area-inset-bottom\)\)\]/.exec(lire("components/layout/Footer.tsx"))?.[1] ?? NaN) * 16;
  assert.ok(marge >= ecart + taille + 16, `marge ${marge} px, bulle ${ecart + taille} px`);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
