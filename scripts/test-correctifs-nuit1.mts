// Correctifs de la nuit 1 (28 dec. 2026) : off-market et documents, sur la
// fausse base en memoire. Les vraies actions serveur s'executent, sans reseau,
// sans base reelle, avec des donnees visiblement fausses.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-correctifs-nuit1.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { as } from "./test-helpers/fake-next";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const sortie = console.log;
Object.assign(console, { error: () => {}, warn: () => {}, info: () => {} });
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    sortie(`OK    ${nom}`);
  } catch (e) {
    ko++;
    sortie(`ECHEC ${nom}\n      ${e instanceof Error ? e.message.split("\n").slice(0, 6).join("\n      ") : e}`);
  }
};

const BIEN = "00000000-0000-4000-8000-0000000000f1";
const DOC = "00000000-0000-4000-8000-0000000000d1";
const db = installFakeSupabase({ properties_offmarket: [], offmarket_audit_log: [], documents: [] });
const O = await import("../app/admin/offmarket/actions");
const D = await import("../app/admin/documents/actions");

const logements = [{ type: "appartement", surface: 80 }];
/** Une fiche publiee et complete, puis l'onglet enregistre avec ces champs. */
const fiche = (plus: Record<string, unknown> = {}) => {
  as("admin");
  db.tables.properties_offmarket = [{
    id: BIEN, reference: "OM-EXEMPLE-1", title: "Bien Exemple 1", country: "LU", property_type: "immeuble", type: "immeuble",
    status: "published", is_published: true, price_mode: "exact", price_estimate: 1000000, price_on_demand: false,
    surface_terrain: 500, surface_terrain_ares: 5, is_coup_de_coeur: true, photos_locked: true, buanderie: true, cuisine: true,
    composition_commerces: [{ surface: 40 }], composition_bureaux: [], composition_logements: logements, ...plus,
  }];
};
const enregistrer = async (champs: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ property_type: "immeuble", ...champs })) f.set(k, v);
  // Enregistre, mais traduction bloquee (aucune IA ici) : l'action finit par une redirection.
  const r = await O.updateOffmarket(BIEN, f).catch((e: Error) => {
    if (e.message.includes(`/admin/offmarket/${BIEN}/edit?traduction=`)) return { ok: true as const };
    throw e;
  });
  return { r, ligne: db.tables.properties_offmarket[0] };
};

await test("a) onglet sans le statut : chaque statut est garde", async () => {
  for (const status of ["published", "sold", "withdrawn", "draft"]) {
    fiche({ status, is_published: status === "published" });
    const { r, ligne } = await enregistrer({ city_real: "Commune Exemple" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual([ligne.status, ligne.is_published, ligne.city_real], [status, status === "published", "Commune Exemple"]);
  }
});
await test("a) le statut envoye est applique, une valeur inconnue vaut brouillon", async () => {
  fiche();
  assert.equal((await enregistrer({ status: "sold" })).ligne.status, "sold");
  fiche();
  const { ligne } = await enregistrer({ status: "pirate" });
  assert.deepEqual([ligne.status, ligne.is_published], ["draft", false]);
});
await test("a) garde de publication : une fiche incomplete n'est toujours pas publiee", async () => {
  fiche({ status: "draft", is_published: false, price_estimate: null });
  const { r, ligne } = await enregistrer({ status: "published" });
  assert.equal(r.ok, false);
  assert.deepEqual([ligne.status, ligne.is_published], ["draft", false]);
});
await test("a) garde de publication : un autre onglet ne peut pas retirer le prix d'une fiche publiee", async () => {
  fiche();
  const { r, ligne } = await enregistrer({ price_estimate: "" });
  assert.equal(r.ok, false);
  assert.deepEqual([ligne.status, ligne.price_estimate], ["published", 1000000]);
});
await test("b) autre onglet que Contenu : composition de l'immeuble et surface en ares gardees", async () => {
  fiche();
  const { ligne } = await enregistrer({ city_real: "Commune Exemple" });
  assert.deepEqual([ligne.composition_commerces, ligne.composition_bureaux, ligne.composition_logements, ligne.surface_terrain_ares], [[{ surface: 40 }], [], logements, 5]);
});
await test("b) onglet de la composition : une liste videe est bien enregistree vide", async () => {
  fiche();
  const { ligne } = await enregistrer({ composition_commerces: "[]", composition_logements: JSON.stringify([{ surface: 90 }]) });
  assert.deepEqual([ligne.composition_commerces, ligne.composition_logements], [[], [{ surface: 90 }]]);
});
await test("c) cases decochees enregistrees, cochees gardees", async () => {
  fiche();
  const vide = await enregistrer({ is_coup_de_coeur_present: "1", photos_locked_present: "1", buanderie_present: "1" });
  assert.deepEqual([vide.ligne.is_coup_de_coeur, vide.ligne.photos_locked, vide.ligne.buanderie, vide.ligne.cuisine], [false, false, false, true]);
  const plein = await enregistrer({ is_coup_de_coeur_present: "1", is_coup_de_coeur: "on", photos_locked_present: "1", photos_locked: "on" });
  assert.deepEqual([plein.ligne.is_coup_de_coeur, plein.ligne.photos_locked], [true, true]);
});
await test("c) cases absentes de l'onglet : valeur gardee", async () => {
  fiche();
  const { ligne } = await enregistrer({ city_real: "Commune Exemple" });
  assert.deepEqual([ligne.is_coup_de_coeur, ligne.photos_locked, ligne.buanderie], [true, true, true]);
});
await test("c) le formulaire envoie bien le temoin de chaque case", () => {
  const f = lire("components/admin/OffmarketForm.tsx");
  assert.ok(f.includes('name="photos_locked_present"'));
  assert.ok(f.includes("name={`${name}_present`}"));
  for (const c of ["is_coup_de_coeur", "buanderie", "dressing", "cuisine", "has_piscine"]) {
    assert.ok(new RegExp(`<Toggle[^>]*name="${c}"`).test(f) || f.includes(`name="${c}_present"`), c);
  }
});

const CHEMIN = "2026/fichier exemple.pdf";
const document = (file_url = `${FAKE_SUPABASE_URL}/storage/v1/object/public/documents/${encodeURI(CHEMIN)}`) => {
  as("admin");
  db.storagePanne = false;
  db.storage = { [`documents/${CHEMIN}`]: Buffer.from("%PDF-exemple"), "documents/autre.pdf": Buffer.from("%PDF-autre") };
  db.tables.documents = [{ id: DOC, title: "Document Exemple 1", file_url }];
};
await test("d) supprimer un document efface le fichier et la ligne, rien d'autre", async () => {
  document();
  assert.deepEqual(await D.deleteDocument(DOC), { ok: true });
  assert.deepEqual([db.tables.documents.length, Object.keys(db.storage)], [0, ["documents/autre.pdf"]]);
});
await test("d) effacement du fichier en echec : la ligne reste, message clair", async () => {
  document();
  db.storagePanne = true;
  const r = await D.deleteDocument(DOC);
  assert.ok(!r.ok && r.error === JSON.parse(lire("messages/fr.json")).admin_documents.err_file_delete, JSON.stringify(r));
  assert.deepEqual([db.tables.documents.length, Object.keys(db.storage).length], [1, 2]);
});
await test("d) chemin du fichier illisible : la ligne reste", async () => {
  document(`${FAKE_SUPABASE_URL}/storage/v1/object/public/autre-espace/x.pdf`);
  assert.equal((await D.deleteDocument(DOC)).ok, false);
  assert.equal(db.tables.documents.length, 1);
});
await test("d) fichier utilise aussi par un autre document : la ligne part, le fichier reste", async () => {
  document();
  db.tables.documents.push({ ...db.tables.documents[0], id: "00000000-0000-4000-8000-0000000000d2" });
  assert.deepEqual(await D.deleteDocument(DOC), { ok: true });
  assert.deepEqual([db.tables.documents.length, Object.keys(db.storage).length], [1, 2]);
});
await test("d) adresse d'un autre domaine ou modifiee : rien n'est efface", async () => {
  const bonne = `${FAKE_SUPABASE_URL}/storage/v1/object/public/documents/autre.pdf`;
  for (const url of [bonne.replace(FAKE_SUPABASE_URL, "http://autre-projet.test"), `${bonne}?x=1`, bonne.replace("autre.pdf", "%61utre.pdf")]) {
    document(url);
    assert.equal((await D.deleteDocument(DOC)).ok, false, url);
    assert.deepEqual([db.tables.documents.length, Object.keys(db.storage).length], [1, 2], url);
  }
});
await test("d) sans session complete : ni fichier ni ligne effaces", async () => {
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    document();
    as(qui);
    await D.deleteDocument(DOC).then((r) => assert.equal(r.ok, false), () => {});
    assert.deepEqual([db.tables.documents.length, Object.keys(db.storage).length], [1, 2], qui);
  }
});
await test("message d'echec present en trois langues", () => {
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).admin_documents.err_file_delete, l);
});
await test("aucun appel exterieur", () => assert.deepEqual(db.blocked, []));

sortie(`\n${ok} reussis, ${ko} echec(s).`);
if (ko) process.exit(1);
