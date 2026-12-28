// Reprise 6, J64 : l'annee des mentions de droits d'auteur suit le calendrier.
// L'horloge est placee en 2031 : tout texte qui garde une annee ecrite a la main
// se voit. Les dates de version et de loi, elles, ne bougent pas.
// Aucun reseau, aucune base, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-reprise6-annee-copyright.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

const VraieDate = Date;
globalThis.Date = class extends VraieDate {
  constructor(...a: unknown[]) {
    // Sans argument : le 15 juin 2031. Avec argument : la vraie date.
    super(...((a.length ? a : ["2031-06-15T10:00:00Z"]) as [string]));
  }
  static now() {
    return VraieDate.parse("2031-06-15T10:00:00Z");
  }
} as DateConstructor;

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 700) : e}`);
  }
};
const LANGUES = ["fr", "en", "de"] as const;
type Page = { updatedAt: string; copyright: string };
type Pages = Record<(typeof LANGUES)[number], Page>;

const legales: [string, Pages][] = [
  ["mentions", (await import("../lib/legal/mentions")).mentions],
  ["honoraires", (await import("../lib/legal/honoraires")).honoraires],
  ["cgu", (await import("../lib/legal/cgu")).cgu],
  ["cgv", (await import("../lib/legal/cgv")).cgv],
  ["rgpd", (await import("../lib/legal/rgpd")).rgpd],
  ["intelligence artificielle", (await import("../lib/legal/intelligence-artificielle")).intelligenceArtificielle],
];

for (const [nom, page] of legales)
  await test(`${nom} : l'annee du copyright est l'annee en cours, trois langues`, () => {
    for (const l of LANGUES) assert.match(page[l].copyright, /^© 2031 MAPA Synergy Sàrl, MAPA Property\. /, l);
  });

await test("les dates de version et les references de loi ne suivent pas le calendrier", () => {
  for (const [nom, page] of legales) for (const l of LANGUES) assert.ok(!/2031/.test(page[l].updatedAt), `${nom} ${l}`);
  const rgpd = legales.find(([n]) => n === "rgpd")![1];
  for (const l of LANGUES) assert.match(rgpd[l].copyright, /2016\/679.*2018/, l);
});

const CLES = [
  ["about_page", "copyright"],
  ["markets_page", "found_source"],
  ["mentions_acquisition", "copyright"],
] as const;
await test("messages : aucune annee ecrite a la main apres le signe ©", () => {
  for (const l of LANGUES) {
    const m = JSON.parse(readFileSync(`messages/${l}.json`, "utf8")) as Record<string, Record<string, string>>;
    const figees = (o: unknown, cle = ""): string[] =>
      typeof o === "string" ? (/©[\s\u00a0]*\d{4}/.test(o) ? [cle] : []) : Object.entries(o ?? {}).flatMap(([k, v]) => figees(v, cle ? `${cle}.${k}` : k));
    assert.deepEqual(figees(m), [], l);
    // Aucun autre texte n'attend {year} apres le © : une page qui l'oublierait afficherait une erreur.
    assert.equal(JSON.stringify(m).split("© {year}").length - 1, CLES.length, l);
    for (const [n, c] of CLES) assert.match(m[n][c], /© \{year\}(\. (Tous|All|Alle) | MAPA )/, `${l} ${n}.${c}`);
    assert.match(m.mentions_acquisition.updated_at, /2026/, `${l} : date de verification des sources`);
  }
});

await test("les pages donnent l'annee en cours au texte", () => {
  for (const [f, c] of [
    ["app/[locale]/qui-sommes-nous/page.tsx", "copyright"],
    ["app/[locale]/services/marches-actifs/page.tsx", "found_source"],
    ["app/[locale]/mentions-acquisition/page.tsx", "copyright"],
  ])
    assert.ok(readFileSync(f, "utf8").includes(`t("${c}", { year: anneeCopyright() })`), f);
});

await test("au 1er janvier, l'annee est celle de Luxembourg", async () => {
  const { anneeCopyright } = await import("../lib/legal/annee-copyright");
  assert.equal(anneeCopyright(new VraieDate("2026-12-31T22:59:00Z")), "2026");
  assert.equal(anneeCopyright(new VraieDate("2026-12-31T23:00:00Z")), "2027");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
