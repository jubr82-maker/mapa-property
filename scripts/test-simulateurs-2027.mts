// Pages des simulateurs (2 janv. 2027) : aucune ligne ni bordure, tableau des
// taux lisible et accessible, texte legal jamais cache par la bulle d'Elena,
// mois des taux jamais ramene en arriere par une panne de la base.
// Vraies pages rendues en memoire, fausse base, taux inventes, aucun reseau.
// Lancement : pnpm test:simulateurs
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import "./test-helpers/fake-next";
import { compteur } from "./test-helpers/compteur";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { LANGUES, rendre, rendrePage, textes } from "./test-helpers/rendu-page";

const { test, fin } = compteur();
const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const rates = await import("../lib/rates");
// Valeurs inventees, visiblement fausses : 1,01 a 1,08.
const INVENTES = Object.fromEntries(rates.OFFICIAL_RATE_KEYS.map((k, i) => [k, 1.01 + i / 100])) as Record<(typeof rates.OFFICIAL_RATE_KEYS)[number], number>;
const ligne = (mois: string) => ({ id: mois, reference_month: mois, source: rates.ECB_SOURCE, rates: rates.buildRatesJson(INVENTES) });
const db = installFakeSupabase({ interest_rates: [ligne("2026-09"), ligne("2026-10")] });
const panne = installerPanneLecture();
const muet = async <T,>(fn: () => Promise<T>) => {
  const avant = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = avant;
  }
};

const PAGES = {
  simulateurs: "app/[locale]/services/simulateurs/page.tsx",
  financement: "app/[locale]/services/simulateurs/financement/page.tsx",
  capacite: "app/[locale]/services/capacite-emprunt/page.tsx",
  rendement: "app/[locale]/services/rendement-locatif/page.tsx",
} as const;
const EN_CACHE = ["simulateurs", "capacite", "rendement"] as const;
const COMPOSANTS = ["RatesTable", "SimulatorTabs", "FinancingSimulator", "BorrowingCapacitySimulator"].map((c) => `components/simulators/${c}.tsx`);
const page = async (nom: keyof typeof PAGES) => (await import(`../${PAGES[nom]}`)).default as unknown;

// --- 1. Lignes et bordures ------------------------------------------------------

/**
 * Bordures, separateurs et traits d'une liste de classes. Seul contour permis :
 * celui d'un champ a remplir (border-line-strong, 3 pour 1 au moins, audit J18),
 * et les reglages qui ne dessinent rien.
 */
function traits(classes: string): string[] {
  const c = classes.split(/\s+/).map((x) => x.replace(/^(?:[\w-]+:|\[[^\]]*\]:)+/, ""));
  if (c.includes("border-line-strong") && c.includes("rounded-md")) return [];
  return c.filter((x) => /^(?:border(?!-(?:separate|collapse|spacing|0$|none$))|divide-|ring-|outline(?!-none))/.test(x) || /^(?:h|w)-(?:px|0\.5|\[[1-3]px\])$/.test(x));
}
const chaines = (source: string) => [...sansCommentaires(source).matchAll(/["'`]([^"'`\n]*)["'`]/g)].map((m) => m[1]);

await test("le controle voit une bordure, un separateur et un trait, et laisse passer un champ", () => {
  for (const x of ["rounded-2xl border border-line p-6", "divide-y divide-line/40", "h-px w-24 bg-gold", "sm:border-t pt-4", "hover:border-gold", "ring-2"]) assert.ok(traits(x).length, x);
  for (const x of ["rounded-md border border-line-strong bg-bg focus:border-gold", "border-separate border-spacing-0", "rounded-2xl bg-ink/[0.05] p-6", "focus:outline-none"]) assert.deepEqual(traits(x), [], x);
});

await test("code des quatre pages et de leurs simulateurs : aucune ligne ni bordure", () => {
  for (const f of [...Object.values(PAGES), ...COMPOSANTS]) {
    const s = lire(f);
    assert.deepEqual(chaines(s).flatMap(traits), [], f);
    assert.doesNotMatch(sansCommentaires(s), /<hr\b|<svg\b|<path\b|\bborder(?:Top|Right|Bottom|Left)?\s*:/, f);
  }
});

const rendues = {} as Record<keyof typeof PAGES, string>;
for (const nom of Object.keys(PAGES) as (keyof typeof PAGES)[]) rendues[nom] = await rendrePage(await page(nom), "fr");

await test("pages rendues : aucune ligne, aucune bordure, aucune courbe", () => {
  for (const [nom, h] of Object.entries(rendues)) {
    assert.ok(h.includes("<h1"), nom);
    assert.deepEqual([...h.matchAll(/class="([^"]*)"/g)].flatMap((m) => traits(m[1])), [], nom);
    assert.doesNotMatch(h, /<hr\b|<path\b|style="[^"]*border/, nom);
  }
});

await test("fond du site : aucune courbe derriere le contenu", () => {
  const fond = sansCommentaires(lire("components/effects/AmbientBackgroundLite.tsx"));
  assert.doesNotMatch(fond, /<svg|<path|<animate|backgroundImage|url\(/);
  const layout = sansCommentaires(lire("app/[locale]/layout.tsx"));
  assert.doesNotMatch(layout, /<svg|<path/);
  assert.match(layout, /<AmbientBackgroundLite \/>/);
});

// --- 2. Tableau des taux --------------------------------------------------------

const { RatesTable } = await import("../components/simulators/RatesTable");
await test("taux moyens : vrai tableau, huit rangees, un intitule et un taux par rangee, dans trois langues", async () => {
  for (const l of LANGUES) {
    const h = await rendre(createElement(RatesTable as never, { row: ligne("2026-10"), locale: l } as never), l);
    const m = textes(l).simulators_page;
    assert.match(h, /<table[^>]*role="table"[^>]*aria-labelledby="taux-moyens"/, l);
    assert.equal(h.match(/<th[^>]*role="columnheader"[^>]*scope="col"/g)?.length, 2, l);
    const rangees = [...h.matchAll(/<tr role="row" data-rate-key="(\w+)">([\s\S]*?)<\/tr>/g)];
    assert.deepEqual(rangees.map((r) => r[1]), [...rates.OFFICIAL_RATE_KEYS], l);
    for (const [, cle, r] of rangees) {
      assert.equal(r.match(/<th [^>]*role="rowheader"[^>]*scope="row"/g)?.length, 1, `${l} ${cle}`);
      assert.equal(r.match(/<td [^>]*role="cell"/g)?.length, 1, `${l} ${cle}`);
      const texte = r.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'");
      assert.ok(texte.includes(m[`rates_row_${cle}`]), `${l} ${cle} : ${texte}`);
      assert.ok(texte.includes(rates.formatOfficialRate(INVENTES[cle as keyof typeof INVENTES], l)), `${l} ${cle} : ${texte}`);
    }
    // Fond leger une rangee sur deux, a partir de la premiere.
    assert.deepEqual(rangees.map((r) => /bg-ink\/\[0\.05\]/.test(r[2])), rangees.map((_, i) => i % 2 === 0), l);
    assert.doesNotMatch(h, /truncate|line-clamp|overflow-x-auto/, l);
  }
});

const css = lire("app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
await test("telephone : une rangee devient un bloc de deux lignes, sans bordure ni defilement", () => {
  const telephone = css.slice(css.indexOf("@media (max-width: 759.98px)"));
  const bloc = telephone.slice(0, telephone.indexOf("\n}"));
  assert.match(bloc, /table\[data-fiches\] > tbody > tr > :is\(th, td\) \{\s*display: block;/);
  assert.match(bloc, /\.tableau-cadre \{\s*overflow-x: visible;/);
  assert.match(bloc, /table\[data-fiches="deux-lignes"\] > tbody > tr > \[data-label\]::before \{\s*content: none;/);
  assert.match(bloc, /table\[data-fiches="deux-lignes"\] > tbody > tr:nth-child\(even\) \{\s*background-color: transparent;/);
  const regles = [...css.matchAll(/([^{}]*(?:data-fiches|tableau-cadre)[^{}]*)\{([^{}]*)\}/g)];
  assert.ok(regles.length >= 10, String(regles.length));
  for (const [, qui, corps] of regles) assert.doesNotMatch(corps, /(?<![\w-])border(?!-radius)[\w-]*\s*:/, qui.trim());
});

await test("contraste : 4,5 pour 1 au moins sur le fond leger, en clair et en sombre", () => {
  type C = [number, number, number, number];
  const couleur = (v: string): C => {
    const h = /^#([0-9a-f]{6})$/i.exec(v);
    if (h) return [...[0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)), 1] as C;
    const r = /^rgba\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)$/.exec(v);
    assert.ok(r, v);
    return r.slice(1).map(Number) as C;
  };
  const poser = (d: C, f: C): C => [...[0, 1, 2].map((i) => d[i] * d[3] + f[i] * (1 - d[3])), 1] as C;
  const lum = (c: C) => {
    const [r, g, b] = c.slice(0, 3).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [nom, selecteur] of [["clair", ":root"], ["sombre", ":root.dark"]]) {
    const blocs = [...css.matchAll(/(?:^|\n)(:root(?:\.dark)?) \{([^}]*)\}/g)].filter((m) => m[1] === selecteur).map((m) => m[2]).join("\n");
    const v = (n: string) => couleur([...blocs.matchAll(new RegExp(`--${n}:\\s*([^;]+);`, "g"))].pop()![1].trim());
    const encre = v("ink");
    const fond = poser([encre[0], encre[1], encre[2], 0.05], v("bg"));
    for (const t of ["ink", "ink-mid", "ink-soft", "gold-text", "erreur"]) {
      const [a, b] = [lum(poser(v(t), fond)), lum(fond)].sort((x, y) => y - x);
      const c = (a + 0.05) / (b + 0.05);
      assert.ok(c >= 4.5, `${nom}, ${t} : ${c.toFixed(2)}`);
    }
  }
});

// --- 3. Bulle d'Elena -----------------------------------------------------------

await test("bulle d'Elena : le bas de chacune des quatre pages depasse la bulle, encoche comprise", () => {
  const bulle = lire("components/chatbot/ChatbotBubble.tsx");
  const ecart = Number(/fixed bottom-(\d+) right-\d+ z-50 inline-flex/.exec(bulle)?.[1]) * 4;
  const taille = Math.max(...[...bulle.matchAll(/(?:^|[\s:])size-(1[0-9])\b/g)].map((m) => Number(m[1]) * 4));
  const pied = lire("components/layout/Footer.tsx");
  const marge = Number(/pb-\[calc\((\d+(?:\.\d+)?)rem\+env\(safe-area-inset-bottom\)\)\]" data-marge-bulle/.exec(pied)?.[1]) * 16;
  assert.ok(marge >= ecart + taille + 16, `marge ${marge} px, bulle ${ecart + taille} px`);
  // Le texte legal est le dernier texte, a l'interieur du cadre qui porte la marge.
  assert.match(pied, /\{t\("micro_legal"\)\}\s*<\/p>\s*<\/div>\s*<\/footer>/);
  // Le pied de page du site est le dernier bloc de ces pages : aucune mise en page a part.
  assert.match(lire("app/[locale]/layout.tsx"), /<CtaBand \/>\s*<Footer \/>\s*<\/div>/);
  for (const d of ["services", "services/simulateurs", "services/simulateurs/financement", "services/capacite-emprunt", "services/rendement-locatif"]) assert.ok(!existsSync(join(racine, "app/[locale]", d, "layout.tsx")), d);
});

// --- 4. Mois des taux de la BCE ---------------------------------------------------

const texte = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/[\u00a0\u202f]/g, " ");
await test("le mois affiche est celui de la derniere ligne BCE en base, sur les quatre pages", () => {
  for (const [nom, h] of Object.entries(rendues)) {
    assert.ok(texte(h).includes("octobre 2026"), nom);
    assert.ok(!texte(h).includes("septembre 2026"), nom);
  }
});

await test("panne de la base pendant la regeneration : la page en cache est gardee, jamais septembre 2026 a la place d'octobre", async () => {
  panne.tables = new Set(["interest_rates"]);
  try {
    for (const nom of EN_CACHE) await muet(async () => assert.rejects(rendrePage(await page(nom), "fr"), nom));
    // Financement est calculee a chaque visite, sans cache : elle s'affiche avec les valeurs de secours datees.
    assert.ok(texte(await muet(async () => rendrePage(await page("financement"), "fr"))).includes("septembre 2026"));
  } finally {
    panne.tables = new Set();
  }
});

await test("aucune ligne BCE, table absente ou site sans cle : valeurs de secours datees, la page se fait", async () => {
  const secours = async (cas: string) => {
    for (const nom of EN_CACHE) assert.ok(texte(await muet(async () => rendrePage(await page(nom), "fr"))).includes("septembre 2026"), `${cas} ${nom}`);
  };
  const avant = db.tables.interest_rates;
  db.tables.interest_rates = [];
  try {
    await secours("base vide");
    db.missing.add("interest_rates");
    await secours("table absente");
  } finally {
    db.missing.clear();
    db.tables.interest_rates = avant;
  }
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: cle } = process.env;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    await secours("sans cle");
  } finally {
    Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: cle });
  }
});

await test("un nouveau mois refait toutes les pages en cache de simulateurs", async () => {
  const { RATE_PAGES } = await import("../lib/pilotage/bce");
  for (const nom of EN_CACHE) assert.ok((RATE_PAGES as readonly string[]).includes(`/${PAGES[nom].slice(4, -9)}`), nom);
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
await fin();
