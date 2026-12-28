// Audit du 28 dec. 2026, lot 7 : pages de ville (I85, I86, J31, J38, I54).
// Aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-villes.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cities } from "../lib/cities";
import { REGIONS } from "../lib/cities-traductions";

const page = readFileSync(join(import.meta.dirname, "..", "app/[locale]/villes/[ville]/page.tsx"), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

test("I85 : ni « Property-Property » ni faute d'article en allemand", () => {
  for (const c of cities) {
    const de = `${c.intro.de} ${c.metaDescription.de}`;
    assert.ok(!/Property-Property|für die Familienhauptwohnsitz|Das residenzielle Toskana/.test(de), c.slug);
  }
});

test("I86 : points cles dans les trois langues, meme nombre", () => {
  for (const c of cities) {
    const h = c.highlightsByLang;
    assert.ok(h, `${c.slug} : highlightsByLang absent`);
    for (const l of LANGUES) assert.equal(h[l].length, c.highlights.length, `${c.slug} ${l}`);
    for (const l of ["en", "de"] as const) {
      assert.ok(h[l].some((x, i) => x !== h.fr[i]), `${c.slug} ${l} : reste en francais`);
      const francais = h[l].filter((x) => /\b(Quartier|Marché|Couronne|Capitale|Maisons|Accès|Proximité|École|Ancien|ville|privé|vue|avec)\b/.test(x));
      assert.deepEqual(francais, [], `${c.slug} ${l}`);
    }
  }
});

test("I86 : ecoles et regions dans les trois langues", () => {
  for (const c of cities) {
    if (c.schools?.length) {
      assert.ok(c.schoolsByLang, `${c.slug} : schoolsByLang absent`);
      for (const l of LANGUES) assert.equal(c.schoolsByLang[l].length, c.schools.length, `${c.slug} ${l}`);
      for (const l of ["en", "de"] as const) assert.ok(!c.schoolsByLang[l].some((s) => /École|privé/.test(s)), `${c.slug} ${l}`);
    }
    if (c.region) assert.ok(REGIONS[c.region]?.en && REGIONS[c.region]?.de, `${c.slug} : region ${c.region}`);
  }
  assert.ok(!/city\.schools\.map|city\.highlights\)|· \$\{city\.region\}/.test(page), "la page affiche encore le texte francais");
});

test("J31 : le nom du pays, jamais son code", () => {
  assert.ok(!/"Luxembourg" : (city|n)\.country/.test(page));
  assert.match(page, /nomPays\(city\.country, loc\)/);
  assert.match(page, /nomPays\(n\.country, loc\)/);
});

test("J38, I54 : une seule balise main (celle du gabarit)", () => {
  assert.ok(!/<main\b/.test(page));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
