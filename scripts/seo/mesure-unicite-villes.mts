// Etape 1B, phase 4 : mesure de la ressemblance entre les pages villes, sans
// reseau ni base (textes du depot seulement). Les biens, recherches, questions
// et textes saisis par Julien s'ajoutent dans l'admin « Pages villes ».
// Lancement : node --import tsx scripts/seo/mesure-unicite-villes.mts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cities } from "../../lib/cities";
import { cityHasOwnContent } from "../../lib/city-indexing";
import { CITY_LANGS, cityPageText, type CityLang } from "../../lib/city-page-text";
import { leastUniqueFirst, measureUniqueness, type Uniqueness } from "../../lib/city-uniqueness";

function longText(lang: CityLang): string[] {
  const m = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "messages", `${lang}.json`), "utf8")) as { seo_long: { city_luxembourg_ville: { h2: string; p: string[] }[] } };
  return m.seo_long.city_luxembourg_ville.flatMap((s) => [s.h2, ...s.p]);
}

export function measureAll(): Record<CityLang, Map<string, Uniqueness>> {
  return Object.fromEntries(
    CITY_LANGS.map((l) => [l, new Map(measureUniqueness(cities.map((c) => cityPageText(c, l, c.slug === "luxembourg-ville" ? longText(l) : []))).map((u) => [u.slug, u]))]),
  ) as Record<CityLang, Map<string, Uniqueness>>;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = measureAll();
  const name = (slug: string | null) => cities.find((c) => c.slug === slug)?.name.fr ?? "aucune";
  const rows = leastUniqueFirst(
    cities.map((c) => {
      const u = CITY_LANGS.map((l) => all[l].get(c.slug)!);
      return { slug: c.slug, c, u, score: Math.min(...u.map((x) => x.score)), words: Math.min(...u.map((x) => x.words)) };
    }),
  );
  const table = (list: typeof rows) => {
    console.log("| Page | Unicité FR | EN | DE | Ressemblance la plus forte (FR) | EN | DE | Mots FR |\n|---|---|---|---|---|---|---|---|");
    for (const r of list) {
      console.log(`| ${r.c.name.fr} | ${r.u.map((x) => `${x.score} %`).join(" | ")} | ${r.u.map((x) => `${x.resemblance} % avec ${name(x.closest)}`).join(" | ")} | ${r.u[0].words} |`);
    }
  };
  const shown = (c: (typeof cities)[number]) => c.country === "LU" || cityHasOwnContent(c);
  console.log("### Pages toujours montrées à Google\n");
  table(rows.filter((r) => shown(r.c)));
  console.log("\n### Pages hors du Luxembourg, montrées à Google seulement si un bien y est publié\n");
  table(rows.filter((r) => !shown(r.c)));
}
