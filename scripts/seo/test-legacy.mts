// Anciennes adresses (oct. 2026) : 301 en une seule etape, jamais de boucle.
// Appelle proxy.ts directement (sans serveur). Aucun fichier de cles ni vraie
// base (28 dec. 2026, H6) : trois biens inventes dans la fausse base en
// memoire, deux publies et un non publie.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/seo/test-legacy.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { OLD_LEGAL_SUBPAGES, OLD_SITE_PAGES, V28_PAGES, legacyPropertyId, resolveLegacyPath } from "../../lib/legacy-redirects";
import { compteur } from "../test-helpers/compteur";
import { installFakeSupabase } from "../test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..", "..");
const bien = (n: number, o: Record<string, unknown>) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, archived_at: null, is_published: true, bedrooms: null, surface: 100, living_surface: 100, price: 1000, price_on_demand: false, ...o,
});
const db = installFakeSupabase({
  properties: [
    bien(1, { slug: "86816538", apimo_id: 86816538, property_type: "bureau", transaction: "rent", city: "Luxembourg" }),
    bien(2, { slug: "86388715", apimo_id: 86388715, property_type: "maison", transaction: "sale", city: "Steinfort", bedrooms: 4 }),
    bien(3, { slug: "86155464", apimo_id: 86155464, property_type: "maison", transaction: "sale", city: "Esch-sur-Alzette", bedrooms: 3, is_published: false }),
  ],
});
const { default: proxy } = await import("../../proxy");
const B = "https://mapaproperty.lu";
const { test, fin } = compteur();
const run = async (path: string) => {
  const r = (await proxy(new NextRequest(B + path))) as Response;
  const loc = r.headers.get("location");
  return { status: r.status, to: loc ? new URL(loc).pathname + new URL(loc).search : null };
};
// Pages actuelles : dossiers de app/[locale], segments dynamiques ([type]) compris.
const currentPage = (p: string) => {
  const parts = p.split("?")[0].split("/").filter(Boolean).slice(1);
  let dir = join(root, "app", "[locale]");
  for (const seg of parts) {
    if (existsSync(join(dir, seg))) dir = join(dir, seg);
    else {
      const dyn = readdirSync(dir).find((d) => /^\[[^.\]]+\]$/.test(d));
      if (!dyn) return false;
      dir = join(dir, dyn);
    }
  }
  return existsSync(join(dir, "page.tsx"));
};

// En premier : une lecture reussie reste 5 minutes en memoire, un echec non.
await test("base en panne : la liste des biens, meme langue, jamais une erreur", async () => {
  db.missing.add("properties");
  try {
    for (const [de, vers] of [["/fr/propriete/location+bureau+luxembourg+86816538", "/fr/biens"], ["/de/immobilie/verkauf%20haus%20steinfort%2086388715.html", "/de/biens"]]) {
      const r = await run(de);
      assert.deepEqual([r.status, r.to], [301, vers], de);
    }
  } finally {
    db.missing.delete("properties");
  }
});

await test("separateurs et numero final", () => {
  assert.equal(legacyPropertyId("rental office luxembourg 86682133"), "86682133");
  assert.equal(legacyPropertyId("rental%20office%20luxembourg%2086682133"), "86682133");
  assert.equal(legacyPropertyId("rental/office/luxembourg/86682133"), "86682133");
  assert.equal(legacyPropertyId("vente+immeuble+hesperange+investissement-a-hesperange-4-unites-garages+85878623"), "85878623");
  assert.equal(legacyPropertyId("sale house niederkorn semi-detached-house-in-niederkorn"), null);
  assert.equal(legacyPropertyId("%E9%ZZ 86682133"), "86682133");
});

await test("destinations : pages actuelles, jamais une ancienne adresse", () => {
  for (const to of [...Object.values(OLD_SITE_PAGES), ...Object.values(OLD_LEGAL_SUBPAGES)]) {
    for (const l of ["fr", "en", "de"]) {
      const d = `/${l}${to}`;
      assert.equal(resolveLegacyPath(d.split("?")[0]), null, d);
      assert.ok(currentPage(d), `page absente : ${d}`);
    }
  }
  for (const to of Object.values(V28_PAGES)) assert.ok(currentPage(`/fr${to}`), `page absente : /fr${to}`);
  // Aucune cle d'ancienne page n'est une page actuelle (journal : page de
  // renvoi vers /blog, en dernier recours).
  for (const seg of Object.keys(OLD_SITE_PAGES)) if (seg !== "journal") assert.ok(!existsSync(join(root, "app", "[locale]", seg, "page.tsx")), seg);
});

// Adresses signalees en 404 par la Search Console (2026-10-17).
const SEARCH_CONSOLE: [string, string][] = [
  ["/fr/recherche", "/fr/biens"],
  ["/fr/mentions-legales/honoraires", "/fr/legal/honoraires"],
  ["/en/our-agency", "/en/qui-sommes-nous"],
  ["/en/contact-us", "/en/contact"],
  ["/en/property/sale%20house%20niederkorn%20semi-detached-house-in-niederkorn", "/en/biens"],
  ["/en/property/rental%20office%20luxembourg%2086682133", "/en/biens"],
  ["/en/property/rental%20office%20luxembourg%2086682093", "/en/biens"],
  ["/en/property/sale%20building%20hesperange%2085878623", "/en/biens"],
  ["/en/property/rental%20office%20luxembourg%2085640554", "/en/biens"],
  ["/fr/propriete/vente%20maison%20esch-sur-alzette%2086155464", "/fr/biens"],
  ["/fr/propriete/vente%20immeuble%20hesperange%20investissement-a-hesperange-4-unites-garages%2085878623", "/fr/biens"],
  ["/fr/propriete/location%20bureau%20luxembourg%2086682093", "/fr/biens"],
  ["/fr/propriete/location%20bureau%20luxembourg%2086682133", "/fr/biens"],
];

await test("13 adresses de la Search Console : 301 en une etape vers une page finale", async () => {
  for (const [from, to] of SEARCH_CONSOLE) {
    const r = await run(from);
    assert.equal(r.status, 301, from);
    assert.equal(r.to, to, from);
    const again = await run(r.to!);
    assert.equal(again.to, null, `${r.to} redirige encore vers ${again.to}`);
  }
});

await test("bien publie : adresse actuelle de la fiche, meme langue, une etape", async () => {
  // Adresse EXACTE de la fiche : la simple liste des biens ne suffit pas.
  for (const [de, vers] of [
    ["/fr/propriete/location+bureau+luxembourg+86816538", "/fr/biens/bureau-luxembourg-86816538"],
    ["/en/property/rental/office/luxembourg/86816538", "/en/biens/office-luxembourg-86816538"],
    ["/de/immobilie/verkauf%20haus%20steinfort%2086388715.html", "/de/biens/haus-4-schlafzimmer-steinfort-86388715"],
  ]) {
    const r = await run(de);
    assert.deepEqual([r.status, r.to], [301, vers], de);
    assert.equal((await run(vers)).to, null, `${vers} redirige encore`);
  }
});

await test("bien non publie : la liste des biens, son adresse n'est pas donnee", async () => {
  const r = await run("/fr/propriete/vente+maison+esch-sur-alzette+86155464");
  assert.deepEqual([r.status, r.to], [301, "/fr/biens"]);
  assert.deepEqual(db.blocked, []);
});

await test("parametres : ceux de la destination gardes, ceux d'une ancienne fiche retires", async () => {
  assert.equal((await run("/fr/ventes")).to, "/fr/biens?transaction=sale");
  assert.equal((await run("/en/our-agency?utm_source=x")).to, "/en/qui-sommes-nous?utm_source=x");
  assert.equal((await run("/fr/propriete/vente+maison+esch+86155464?ref=apimo")).to, "/fr/biens");
});

await test("pages actuelles : aucune redirection", async () => {
  for (const p of ["/fr/biens", "/fr/recherches", "/fr/contact", "/en/contact", "/fr/legal/honoraires", "/en/qui-sommes-nous", "/fr/legal/mentions-legales", "/de/biens"]) {
    assert.equal((await run(p)).to, null, p);
  }
});

await test("/en/legals/fees (404 en ligne le 13/11/2026) : 301 vers /en/legal/honoraires, en une etape", async () => {
  const r = await run("/en/legals/fees");
  assert.equal(r.status, 301);
  assert.equal(r.to, "/en/legal/honoraires");
  assert.equal((await run("/en/legals/fees/")).to, "/en/legal/honoraires");
  // Variantes fr et de non prouvees : pas de redirection inventee.
  assert.equal(resolveLegacyPath("/fr/legals/fees"), null);
  assert.equal(resolveLegacyPath("/de/legals/fees"), null);
});

await fin();
