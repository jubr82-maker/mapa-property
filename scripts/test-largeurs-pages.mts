// Largeur des pages Simulateurs et Vendre (2 janv. 2027) : la meme que celle des
// pages Estimer et Mentions legales, sans conteneur plus etroit a l'interieur.
// Seuls les longs paragraphes gardent la mesure de lecture.
// Vraies pages rendues en memoire, fausse base vide, aucun reseau.
// Lancement : pnpm test:largeurs
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { compteur } from "./test-helpers/compteur";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { rendrePage } from "./test-helpers/rendu-page";
import { lignesTarifs } from "./test-helpers/tarifs";

const { test, fin } = compteur();
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const db = installFakeSupabase({ interest_rates: [], faqs: [], property_searches: [], reglages_prix: lignesTarifs() });

const rendu = async (p: string) => rendrePage((await import(`../app/[locale]/${p}/page`)).default, "fr");
const ALIGNEES = ["services/simulateurs", "services/simulateurs/financement", "services/capacite-emprunt", "services/rendement-locatif", "services/vendre"];
const MODELES = ["services/estimer", "legal/mentions-legales"];

/** Conteneurs (jamais un paragraphe) qui fixent leur propre largeur. */
function etroits(h: string): string[] {
  return [...h.matchAll(/<(header|div|section|article|form|ul|ol|dl|table|h1|h2)\b[^>]*\bclass="([^"]*)"/g)]
    .filter((m) => m[2].split(/\s+/).some((c) => /(?:^|:)max-w-(?!full$|none$)/.test(c) || c === "lecture"))
    .map((m) => `${m[1]} : ${m[2]}`);
}

await test("le controle voit un conteneur etroit et laisse passer un paragraphe", () => {
  assert.equal(etroits('<header class="mb-10 max-w-3xl">').length, 1);
  assert.equal(etroits('<div class="lg:max-w-[700px]">').length, 1);
  assert.equal(etroits('<div class="page-large"><p class="lecture mt-5">').length, 0);
});

await test("la largeur utile d'Estimer et celle des Mentions legales sont la meme", () => {
  const css = lire("app/globals.css");
  assert.match(css, /@utility page-large \{\s*width: 100%;\s*max-width: var\(--largeur-page\);\s*margin-inline: auto;/);
  assert.match(css, /@utility page-cadre \{\s*width: 100%;\s*max-width: calc\(var\(--largeur-page\) \+ 2 \* var\(--marge-page\)\);/);
});

for (const p of [...MODELES, ...ALIGNEES])
  await test(`${p} : pleine largeur de page, aucun conteneur plus etroit`, async () => {
    const h = await rendu(p);
    assert.ok(/class="page-marges [^"]*"[^>]*><div class="page-large(?:\s|")/.test(h) || /class="page-cadre /.test(h), h.slice(0, 400));
    if (ALIGNEES.includes(p)) assert.deepEqual(etroits(h), []);
  });

await test("introductions : mesure de lecture, jamais une longue ligne difficile a lire", () => {
  for (const p of ["services/simulateurs", "services/simulateurs/financement", "services/capacite-emprunt", "services/vendre"])
    assert.match(lire(`app/[locale]/${p}/page.tsx`), /<p className="lecture [^"]*">\s*\{t\("intro"\)\}/, p);
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
await fin();
