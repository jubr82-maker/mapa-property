// Audit du 28 dec. 2026, reprise 3, IA N2 : formulaires de l'admin envoyes par
// <form action={...}>. React remettait les champs libres a zero apres chaque
// envoi, meme refuse : saisie perdue, et second enregistrement avec les valeurs
// de l'ouverture de la page. Vrais formulaires, vraies actions, fausse base,
// donnees inventees. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-r3-formulaires.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { Ecran } from "./test-helpers/navigateur";
import { texteDe } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
db.rpc.security_journal_add = () => null;
// L'action des avis lit le nombre de lignes modifiees, que la fausse base ne rend pas.
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const r = await suite(input, init);
  if (init?.method !== "PATCH" || !(new Headers(init.headers).get("prefer") ?? "").includes("count=exact")) return r;
  return new Response(null, { status: 204, headers: { "content-range": "0-0/1" } });
}) as typeof fetch;

const { ReviewForm } = await import("../components/admin/ReviewForm");
const { PropertyCreateForm } = await import("../components/admin/PropertyCreateForm");
const { NouvelleForm } = await import("../app/admin/affaires/_components/NouvelleForm");
const { DocumentsManager } = await import("../components/admin/DocumentsManager");
const alerte = (e: Ecran) => e.rendu.tous((n) => n.props.role === "alert").map(texteDe).join(" ");

// ---------------------------------------------------------------------------
const AVIS = "00000000-0000-4000-8000-000000000941";
const avis = () => db.tables.reviews[0];
const ouvrirAvis = () => {
  as("admin");
  db.tables.reviews = [{ id: AVIS, name: "Personne Inventee", rating: 5, review_date: "2026-11-02", comment: "Texte exemple", comment_en: null, comment_de: null, source_lang: "fr", is_published: true, reviewed_at: "2026-11-03T00:00:00Z" }];
  return new Ecran(ReviewForm, { review: { ...avis() }, mode: "edit" });
};
/** Enregistre, puis la page relit l'avis (router.refresh). */
const enregistrerAvis = async (e: Ecran) => {
  await e.envoyer();
  assert.equal(alerte(e), "");
  e.rafraichir({ review: { ...avis() }, mode: "edit" });
};
await test("avis : note et langue changees, puis second enregistrement : rien ne revient en arriere", async () => {
  const e = ouvrirAvis();
  e.saisir("rating", "3");
  e.saisir("lang", "en");
  await enregistrerAvis(e);
  assert.deepEqual([avis().rating, avis().source_lang, avis().comment_en, avis().comment], [3, "en", "Texte exemple", null]);
  assert.deepEqual([e.lire("rating"), e.lire("lang"), e.lire("previous_lang")], ["3", "en", "en"], "ce que l'ecran montre");
  e.saisir("name", "Autre Personne");
  await enregistrerAvis(e);
  assert.deepEqual([avis().name, avis().rating, avis().source_lang, avis().comment_en, avis().comment], ["Autre Personne", 3, "en", "Texte exemple", null]);
});
await test("avis : retire du carrousel, puis second enregistrement : reste retire", async () => {
  const e = ouvrirAvis();
  e.saisir("carousel", false);
  await enregistrerAvis(e);
  await enregistrerAvis(e);
  assert.equal(avis().is_published, false);
});
await test("avis : enregistrement refuse : note, langue et texte saisis restent", async () => {
  const e = ouvrirAvis();
  e.saisir("rating", "2");
  e.saisir("lang", "de");
  e.saisir("text", "Nouveau texte");
  as("anonymous");
  await e.envoyer();
  assert.notEqual(alerte(e), "");
  assert.deepEqual([e.lire("rating"), e.lire("lang"), e.lire("text")], ["2", "de", "Nouveau texte"]);
});

// ---------------------------------------------------------------------------
await test("nouveau bien : ville manquante : titre, transaction, type et prix restent", async () => {
  as("admin");
  const e = new Ecran(PropertyCreateForm, { luPlaces: [], foreignSuggestions: {}, cityPages: [] });
  e.saisir("title_fr", "Bien exemple");
  e.saisir("transaction", "sale");
  e.saisir("property_type", "maison");
  e.saisir("price", "640000");
  await e.envoyer();
  assert.ok(e.rendu.tous((n) => n.type === "p" && /localit/i.test(texteDe(n)) && String(n.props.className).includes("red")).length > 0, "le motif est ecrit");
  assert.deepEqual([e.lire("title_fr"), e.lire("transaction"), e.lire("property_type"), e.lire("price")], ["Bien exemple", "sale", "maison", "640000"]);
  assert.equal(db.tables.properties?.length ?? 0, 0);
});

// ---------------------------------------------------------------------------
await test("nouvelle affaire : creation refusee : bien et notaire restent", async () => {
  as("anonymous");
  const BIEN = "00000000-0000-4000-8000-000000000942";
  const e = new Ecran(NouvelleForm, { biens: [{ id: BIEN, reference: "EXEMPLE-1", titre: "Bien exemple", commune: "Exemple" }], cle: true });
  e.saisir("bien", BIEN);
  e.saisir("notaire", "Notaire exemple");
  e.saisir("prix", "640000");
  await e.envoyer();
  assert.notEqual(alerte(e), "");
  assert.deepEqual([e.lire("bien"), e.lire("notaire"), e.lire("prix")], [BIEN, "Notaire exemple", "640000"]);
});

// ---------------------------------------------------------------------------
const ouvrirDocuments = (contenu: string) => {
  as("admin");
  db.tables.documents = [];
  const e = new Ecran(DocumentsManager, { documents: [] });
  e.saisir("title", "Plaquette exemple");
  e.saisir("category", "plaquette");
  e.saisir("is_public", true);
  e.saisir("file", new File([contenu], "exemple.pdf"));
  return e;
};
await test("documents : fichier refuse : titre, categorie, case et fichier restent", async () => {
  const e = ouvrirDocuments("pas un pdf");
  await e.envoyer();
  assert.notEqual(alerte(e), "");
  assert.equal(db.tables.documents.length, 0);
  assert.deepEqual([e.lire("title"), e.lire("category"), e.lire("is_public"), (e.lire("file") as File).name], ["Plaquette exemple", "plaquette", true, "exemple.pdf"]);
  assert.equal(e.remises, 0);
});
await test("documents : envoi reussi : formulaire vide, pas de second envoi du meme fichier", async () => {
  const e = ouvrirDocuments("%PDF-1.4\nexemple\n%%EOF");
  await e.envoyer();
  assert.equal(alerte(e), "");
  assert.deepEqual([db.tables.documents.length, db.tables.documents[0]?.title, db.tables.documents[0]?.is_public], [1, "Plaquette exemple", true]);
  assert.equal(e.remises, 1);
  assert.deepEqual([e.lire("title"), e.lire("category"), e.lire("is_public"), e.lire("file")], ["", "autre", false, ""]);
});

// ---------------------------------------------------------------------------
// I2 N2 : une description Google ecrite a la main au-dela de la limite est
// signalee a l'ecran, sans jamais bloquer l'enregistrement.
await test("fiche : description Google trop longue : alerte des 156 caracteres, disparait a 155, n'empeche pas d'enregistrer", async () => {
  as("admin");
  const { ouvrirFiche } = await import("./test-helpers/fiche-bien");
  const { META_MAX } = await import("../lib/listing/listing-seo");
  const fiche = await ouvrirFiche();
  const alertes = () => fiche.ecran.tous((n) => "data-seo-meta-long" in n.props).map(texteDe);
  const champ = () => fiche.ecran.tous((n) => "data-seo-meta-field" in n.props)[0];
  assert.deepEqual(alertes(), [], "rien d'ecrit a la main : pas d'alerte");
  fiche.ecran.taper(champ(), "a".repeat(META_MAX));
  assert.deepEqual(alertes(), [], "a la limite : pas d'alerte");
  fiche.ecran.taper(champ(), "a".repeat(META_MAX + 1));
  assert.equal(alertes().length, 1, "une seule langue concernee");
  assert.ok(alertes()[0].includes(String(META_MAX + 1)) && alertes()[0].includes(String(META_MAX)), alertes()[0]);
  const ecrit = await fiche.enregistrer();
  assert.equal((ecrit.listing_data as { written: { fr: { seo_description: string } } }).written.fr.seo_description.length, META_MAX + 1);
});
await test("fiche : l'alerte existe dans les trois langues, sans tiret long", async () => {
  for (const l of ["fr", "en", "de"]) {
    const m = (await import(`../messages/${l}.json`, { with: { type: "json" } })).default as { admin_listing: Record<string, string> };
    const texte = m.admin_listing.seo_meta_long ?? "";
    assert.ok(texte.includes("{count}") && texte.includes("{max}") && !/[–—]/.test(texte), l);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
