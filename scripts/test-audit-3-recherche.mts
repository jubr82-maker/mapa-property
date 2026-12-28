// Audit du 28 dec. 2026, defauts B14 et I144, recherche en texte libre : le
// texte incompris d'un visiteur ne va jamais dans l'adresse de la page (gardee
// par le navigateur, la mesure d'audience et les journaux), et « max 2
// chambres » n'est pas « au moins 2 chambres ».
// Personnes et numeros inventes, fausse base, sans reseau ni cle.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-recherche.mts
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";

delete process.env.ANTHROPIC_API_KEY;
installFakeSupabase({ crm_contacts: [], claude_usage: [] });
const { POST } = await import("../app/api/search-ia/route");
const { searchFromParams } = await import("../lib/search/url");
const { parseQuery } = await import("../lib/search/parse-query");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
const chercher = async (query: string) =>
  (await (await POST(new Request("https://mapaproperty.lu/api/search-ia", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.7" }, body: JSON.stringify({ query }) }))).json()) as { url: string; understood: boolean };

await test("B14 : aucun mot d'une phrase incomprise dans l'adresse, la page sait quand meme qu'elle est incomprise", async () => {
  for (const q of ["Oskar Kronsteg", "rappelez Kronsteg svp", "exemple9@domaine-test.invalid", "+352 621 000 001", "divorce en cours, urgent"]) {
    const r = await chercher(q);
    if (r.understood) { // Un numero peut etre lu comme un prix : alors aucun texte n'est ajoute.
      assert.ok(!new URL(r.url, "https://x.invalid").searchParams.has("q"), q);
      continue;
    }
    const sp = Object.fromEntries(new URL(r.url, "https://x.invalid").searchParams);
    for (const mot of q.split(/[^\p{L}\d]+/u).filter((m) => m.length > 2)) assert.ok(!decodeURIComponent(r.url).includes(mot), `${mot} dans ${r.url}`);
    assert.equal(searchFromParams(sp).criteria.notUnderstood, true, r.url);
  }
});

await test("B14 : une recherche comprise garde ses criteres, sans le texte", async () => {
  const r = await chercher("maison 3 chambres Steinfort pour Kronsteg");
  assert.equal(r.understood, true);
  assert.match(r.url, /city=Steinfort/);
  assert.ok(!r.url.includes("ronsteg"));
});

await test("I144 : un nombre maximal de chambres n'est jamais un minimum", () => {
  for (const q of ["appartement max 2 chambres", "appartement 2 chambres maximum", "flat up to 2 bedrooms", "Wohnung hochstens 2 Zimmer", "maison, pas plus de 2 chambres"]) assert.equal(parseQuery(q).bedroomsMin, null, q);
  for (const q of ["maison 3 chambres max 900k", "maison 3 chambres, max 900 000", "maison min 3 chambres", "maison max 900k 3 chambres"]) assert.equal(parseQuery(q).bedroomsMin, 3, q);
  assert.equal(parseQuery("maison 3 chambres max 900k").budgetMax, 900000);
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
