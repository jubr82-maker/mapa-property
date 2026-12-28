// Audit du 28 dec. 2026, lot 7 : textes d'au moins 12 px sur les cartes (J58),
// taux des mandats a une seule source (I25), textes des pages de villes dans
// next-intl (I55). Aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-lisibilite.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

await test("J58 : aucun texte sous 12 px sur les cartes, les filtres et la fiche", () => {
  for (const f of ["components/home/MandatesGrid.tsx", "components/property/FilterBar.tsx", "components/property/PropertyCard.tsx", "components/property/fiche/FicheSpecs.tsx"]) {
    assert.deepEqual(lire(f).match(/text-\[(?:[1-9]|1[01])(?:\.\d+)?px\]/g) ?? [], [], f);
  }
});
await test("I25 : les taux de l'accueil sont ceux de la page Honoraires, dans les trois langues", async () => {
  const { TAUX_VENTE } = await import("../lib/mandates");
  const { honoraires } = await import("../lib/legal/honoraires");
  const ordre = ["exclusif", "semi-exclusif", "simple", "autonome"] as const;
  for (const l of ["fr", "en", "de"] as const) {
    const taux = honoraires[l].sections[0].paragraphs!.map((p) => Number(p.match(/(\d+)\s?%/)?.[1]));
    assert.deepEqual(taux, ordre.map((m) => TAUX_VENTE[m]), l);
  }
  assert.ok(!/["> ]\d+\s?%/.test(lire("components/home/MandatesGrid.tsx")), "taux ecrit dans le composant");
});
await test("I55 : libelles des pages de villes dans les trois langues", () => {
  assert.ok(!/const labels/.test(lire("app/[locale]/villes/[ville]/page.tsx")));
  for (const c of ["market", "price_floor", "price_ceiling", "schools", "highlights", "nearby", "cta_search", "cta_estimate", "back_to_markets"]) {
    const v = ["fr", "en", "de"].map((l) => JSON.parse(lire(`messages/${l}.json`)).city_page[c]);
    assert.ok(v.every((x) => typeof x === "string" && x) && new Set(v).size === 3, c);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
