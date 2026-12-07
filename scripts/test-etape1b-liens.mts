// Etape 1B, phase 3 : chaque page indexable recoit au moins 3 liens internes,
// dans chaque langue. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1b-liens.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO, LOCALES, hrefsIn, inboundCounts } from "./seo/compte-liens-internes.mjs";
import { followingPosts } from "../lib/blog/related";
import { searchPlaceKeys } from "../lib/searches/data";
import { CONTROLE_MIN_INBOUND_LINKS } from "../lib/pilotage/config";

const read = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8");
let ok = 0;
let ko = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

for (const l of LOCALES) {
  test(`${l} : aucune page indexable sous ${CONTROLE_MIN_INBOUND_LINKS} liens internes`, () => {
    const weak = [...inboundCounts(l)].filter(([, n]) => n < CONTROLE_MIN_INBOUND_LINKS);
    assert.deepEqual(weak, []);
  });
}
test("une seule recherche ouverte, dans une commune sans page : au moins 3 liens", () => {
  const n = inboundCounts("fr", { ...DEMO, properties: DEMO.properties.filter((p) => p.city !== "Hesperange"), searches: [DEMO.searches[1]] });
  assert.ok(n.get("/recherches/R-2026-002")! >= 3, String(n.get("/recherches/R-2026-002")));
});
test("articles suivants : en cercle, jamais l'article lui-meme ni un article deja montre", () => {
  const posts = DEMO.posts;
  assert.deepEqual(followingPosts(posts[0], posts).map((p) => p.slug), ["demo-article-8", "demo-article-7"], "le plus ancien repart du plus recent");
  assert.deepEqual(followingPosts(posts[7], posts, ["demo-article-7"]).map((p) => p.slug), ["demo-article-6"]);
  assert.deepEqual(followingPosts({ ...posts[0], slug: "absent" }, posts), []);
  const seen = new Map<string, number>();
  for (const p of posts) for (const f of followingPosts(p, posts)) seen.set(f.slug, (seen.get(f.slug) ?? 0) + 1);
  assert.ok(posts.every((p) => seen.get(p.slug) === 2));
});
test("recherches : seules les communes sans page ont une cle de localite, rafraichie a l'enregistrement", () => {
  assert.deepEqual(searchPlaceKeys(["Hesperange", "Strassen", null, ""]), ["lieu-hesperange"]);
  assert.ok(read("app/admin/recherches/actions.ts").includes("searchPlaceKeys(c)"));
  assert.ok(read("app/[locale]/biens/[slug]/page.tsx").includes("fetchSearchesForPlace([property.city, propertyFacts.city_commune])"));
});
test("lecture des liens du code", () => {
  assert.deepEqual(hrefsIn('<Link href="/services#x" /> { href: "/biens?transaction=sale" } href={`/villes/${c}`} href="/contact?subject=a"'), ["/services", "/biens?transaction=sale", "/contact"]);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
