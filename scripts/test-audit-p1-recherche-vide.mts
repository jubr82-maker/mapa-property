// Audit du 28 dec. 2026, priorite 1, defaut IA80 : la fiche d'une recherche
// dont la partie privee ne se lisait pas s'ouvrait vide ; l'enregistrer
// effacait le nom, le contact, le budget et les notes du client.
// Ecrans et actions s'executent vraiment, sur la fausse base en memoire :
// aucun reseau, aucun fichier de cles, personnes inventees, cle creee ici.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-p1-recherche-vide.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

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

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ mandats: [], property_search_private: [], property_searches: [], security_journal: [], bo_audit_log: [], listing_models: [] });
const panne = installerPanneLecture();

const { ouvrirFormulaire, scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const { saveSearch } = await import("../app/admin/recherches/actions");
const { loadSearch } = await import("../app/admin/recherches/load");
const { SearchForm } = await import("../components/admin/SearchForm");
const { default: Fiche } = await import("../app/admin/recherches/[id]/page");
const { default: Nouvelle } = await import("../app/admin/recherches/new/page");
as("admin");

const S = "00000000-0000-4000-8000-000000000401";
const M = "00000000-0000-4000-8000-000000000402";
const CLIENT = { name: "Personne Inventee", email: "exemple401@domaine-test.lu", phone: "+352 000 000 401", budget_exact: 850000, current_address: "99 rue Inventee", notes: "Texte invente", source_mandate_id: null };

const remettre = (prive = true) => {
  panne.tables.clear();
  panne.apresLecture = undefined;
  const t = "Texte";
  db.tables.property_searches = [{ id: S, reference: "R-2026-401", status: "draft", transaction: "sale", property_type: "maison", communes: ["Mamer"], title_fr: t, title_en: t, title_de: t, description_fr: t, description_en: t, description_de: t, criteria_fr: "Garage", consent_anonymous: false, search_data: { v: 1, auto: {} }, updated_at: "2026-12-01T08:00:00+00:00" }];
  db.tables.property_search_private = prive
    ? [scellerFormulaire("property_search_private", { search_id: S, client_name: CLIENT.name, client_email: CLIENT.email, client_phone: CLIENT.phone, budget_exact: CLIENT.budget_exact, current_address: CLIENT.current_address, notes: CLIENT.notes, source_mandate_id: null, updated_at: "2026-12-01T08:00:00+00:00" }) as Ligne]
    : [];
  db.tables.mandats = [scellerFormulaire("mandats", { id: M, client_name: CLIENT.name, client_email: CLIENT.email, client_phone: CLIENT.phone, client_city: "Villefictive", client_country: "LU", property_type: "maison", budget_min: 1, budget_max: 850000, zones: ["Mamer"], notes: CLIENT.notes, type_transaction: "recherche" }) as Ligne];
};
const etat = () => JSON.stringify([db.tables.property_searches, db.tables.property_search_private]);
const enBase = () => {
  const p = ouvrirFormulaire("property_search_private", db.tables.property_search_private[0] as Ligne) as Ligne;
  return { name: p.client_name, email: p.client_email, phone: p.client_phone, budget_exact: p.budget_exact, current_address: p.current_address, notes: p.notes, source_mandate_id: p.source_mandate_id ?? null };
};
/** Formulaire pose dans l'ecran, ou null. */
function formulaire(n: unknown, vus = new Set<object>()): Ligne | null {
  if (!n || typeof n !== "object" || vus.has(n)) return null;
  vus.add(n);
  if ((n as { type?: unknown }).type === SearchForm) return (n as { props: Ligne }).props;
  for (const [k, v] of Object.entries(n)) {
    if (k === "_owner" || k === "_store") continue;
    const f = formulaire(v, vus);
    if (f) return f;
  }
  return null;
}
/** Message d'erreur lisible (role alert) pose dans l'ecran. */
function alerte(n: unknown, vus = new Set<object>()): boolean {
  if (!n || typeof n !== "object" || vus.has(n)) return false;
  vus.add(n);
  if ((n as { props?: { role?: string; children?: unknown } }).props?.role === "alert") return true;
  return Object.entries(n).some(([k, v]) => k !== "_owner" && k !== "_store" && alerte(v, vus));
}
const ouvrir = () => Fiche({ params: Promise.resolve({ id: S }) });
type Saisie = Parameters<typeof saveSearch>[1];
const charger = async () => (await loadSearch(S)) as unknown as Saisie & { client: typeof CLIENT };
const ecritures = (depuis: number) => db.calls.slice(depuis).filter((c) => /^property_search\w*:(POST|PATCH|DELETE)$/.test(c));

await test("temoin : lecture normale, la fiche s'ouvre avec les donnees du client", async () => {
  remettre();
  const f = formulaire(await ouvrir());
  assert.deepEqual((f?.initial as { client: unknown }).client, CLIENT);
});
for (const table of ["property_search_private", "property_searches"]) {
  await test(`ecran : lecture de ${table} en panne, aucun formulaire, un message d'erreur, jamais « introuvable »`, async () => {
    remettre();
    panne.tables.add(table);
    const page = await ouvrir().catch((e: unknown) => assert.fail(`page en exception : ${e instanceof Error ? e.message : e}`));
    assert.equal(formulaire(page), null, "un formulaire est affiche");
    assert.ok(alerte(page), "aucun message d'erreur");
  });
}
await test("serveur : formulaire vide envoye sans preuve de lecture, refuse, rien n'est ecrit", async () => {
  remettre();
  const s = await charger();
  const avant = etat();
  const n = db.calls.length;
  for (const version of [undefined, null, "", "aucune", "x"]) {
    const r = await saveSearch(S, { ...s, version, client: { name: "", email: "", phone: "", budget_exact: null, current_address: "", notes: "", source_mandate_id: null } } as unknown as Saisie);
    assert.equal(r.ok, false, `accepte avec la preuve « ${version} »`);
  }
  assert.equal(etat(), avant, "les donnees ont change");
  assert.deepEqual(ecritures(n), []);
});
await test("serveur : lecture en panne au moment d'enregistrer, echec dit, rien n'est ecrit", async () => {
  for (const table of ["property_search_private", "property_searches"]) {
    remettre();
    const s = await charger();
    const avant = etat();
    const n = db.calls.length;
    panne.tables.add(table);
    const r = await saveSearch(S, s);
    assert.ok(!r.ok && r.error.length > 10, `${table} : ${JSON.stringify(r)}`);
    assert.equal(etat(), avant, table);
    assert.deepEqual(ecritures(n), [], table);
  }
});
await test("saisie normale : modifiee deux fois de suite sans recharger, un champ vide expres est bien vide", async () => {
  remettre();
  const s = await charger();
  const r1 = await saveSearch(S, { ...s, client: { ...s.client, name: "Autre Inventee" } });
  assert.ok(r1.ok, JSON.stringify(r1));
  const r2 = await saveSearch(S, { ...s, version: (r1 as unknown as { version: string }).version, client: { ...s.client, name: "Autre Inventee", notes: "" } } as Saisie);
  assert.ok(r2.ok, JSON.stringify(r2));
  assert.deepEqual(enBase(), { ...CLIENT, name: "Autre Inventee", notes: null });
  assert.equal(db.tables.property_search_private.length, 1);
});
await test("deux fiches ouvertes en meme temps : la seconde n'ecrase pas la premiere", async () => {
  remettre();
  const a = await charger();
  const b = await charger();
  assert.ok((await saveSearch(S, { ...a, client: { ...a.client, notes: "Ajout de la premiere" } })).ok);
  const avant = etat();
  const r = await saveSearch(S, { ...b, client: { ...b.client, phone: "+352 000 000 999" } });
  assert.equal(r.ok, false, "la seconde fiche est acceptee");
  assert.equal(etat(), avant);
  assert.equal(enBase().notes, "Ajout de la premiere");
});
await test("modification faite entre la verification et l'ecriture : partie privee gardee, echec dit", async () => {
  remettre();
  const s = await charger();
  panne.apresLecture = (t) => {
    if (t !== "property_search_private") return;
    panne.apresLecture = undefined;
    Object.assign(db.tables.property_search_private[0], scellerFormulaire("property_search_private", { notes: "Ecrit entre-temps" }), { updated_at: "2026-12-02T08:00:00+00:00" });
  };
  const r = await saveSearch(S, s);
  assert.equal(r.ok, false);
  assert.equal(enBase().notes, "Ecrit entre-temps");
});
await test("recherche sans partie privee : la fiche s'ouvre, l'enregistrement la cree", async () => {
  remettre(false);
  const s = await charger();
  const r = await saveSearch(S, { ...s, client: CLIENT });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(enBase(), CLIENT);
});
await test("recherche sans partie privee a l'ouverture, creee entre-temps : jamais ecrasee", async () => {
  remettre(false);
  const s = await charger();
  db.tables.property_search_private = [scellerFormulaire("property_search_private", { search_id: S, client_name: CLIENT.name, notes: "Cree ailleurs", updated_at: "2026-12-02T08:00:00+00:00" }) as Ligne];
  assert.equal((await saveSearch(S, s)).ok, false);
  assert.equal(enBase().notes, "Cree ailleurs");
});
await test("creation : nouvelle recherche enregistree, puis modifiee avec la preuve rendue", async () => {
  remettre();
  const s = await charger();
  db.tables.property_searches = [];
  db.tables.property_search_private = [];
  const r = await saveSearch(null, s);
  assert.ok(r.ok, JSON.stringify(r));
  const id = "00000000-0000-4000-8000-000000000403";
  db.tables.property_searches[0].id = id;
  db.tables.property_search_private[0].search_id = id;
  assert.ok((await saveSearch(id, { ...s, version: (r as unknown as { version: string }).version } as Saisie)).ok);
});
await test("nouvelle recherche depuis un mandat illisible : message d'erreur, jamais un formulaire vide", async () => {
  remettre();
  const page = () => Nouvelle({ searchParams: Promise.resolve({ mandat: M }) });
  assert.equal(((formulaire(await page())?.initial as { client: { name: string } }).client.name), CLIENT.name, "temoin");
  panne.tables.add("mandats");
  const p = await page();
  assert.equal(formulaire(p), null);
  assert.ok(alerte(p));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
