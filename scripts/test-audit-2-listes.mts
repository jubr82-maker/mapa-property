// Audit du 28 dec. 2026, lot 2 : listes de sanctions et de pays a risque.
//   - I202 : details completes a moitie jamais finis ; pannes de lecture dites
//     « liste absente » ou remplacees par le seuil par defaut ;
//   - I171 : listes de pays a risque tenues a la main, rappel quand elles
//     vieillissent.
// Fausse base en memoire, donnees inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-listes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const erreurs: string[] = [];
const erreurConsole = console.error;
console.error = (...a: unknown[]) => void erreurs.push(JSON.stringify(a));
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  refuse.clear();
  erreurs.length = 0;
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
/** Ecritures refusees : « methode table ». */
const refuse = new Set<string>();
const suite = globalThis.fetch;
globalThis.fetch = (async (i: RequestInfo | URL, o?: RequestInit) => {
  const u = new URL(String(i instanceof Request ? i.url : i));
  if (u.origin === FAKE_SUPABASE_URL && refuse.has(`${(o?.method ?? "GET").toUpperCase()} ${u.pathname.replace("/rest/v1/", "")}`)) return new Response(JSON.stringify({ code: "57014", message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
  return suite(i, o);
}) as typeof fetch;

const M = await import("../lib/conformite/sanctions/mise-a-jour");
const { filtrerPersonne } = await import("../lib/conformite/sanctions/filtrer");
const { verifierNomAction, ajouterLigneRegistreAction } = await import("../app/admin/conformite/espace-actions");
const PAYS = (await import("../lib/conformite/pays-risque")) as unknown as { PAYS_RISQUE_REFERENCE: string; listesPaysARelire?: (jour: string) => string[]; A_RELIRE_LE?: Record<string, string> };
const { echeances } = await import("../lib/conformite/ecrans/espace");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const XML = lire("scripts/exemples/exemple-liste-onu.xml");
const EMPREINTE = createHash("sha256").update(Buffer.from(XML)).digest("hex");
const maj = () => M.mettreAJourListe(svc, "onu", { fetcher: async () => new Response(XML), minEntrees: 1 });
const semerListe = async () => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  Object.assign(db.tables, { conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85 }], sanctions_listes: [], sanctions_entrees: [] });
  assert.equal((await maj()).etat, "mise_a_jour");
  assert.equal(db.tables.sanctions_listes[0].empreinte_sha256, EMPREINTE);
  // Identifiants toujours differents, dans l'ordre.
  db.tables.sanctions_entrees.forEach((e, i) => (e.id = i + 1));
};

await test("I202 : details completes a moitie (premiere entree faite, la derniere vide) : finis au passage suivant", async () => {
  await semerListe();
  for (const vide of [[], null]) {
    const derniere = db.tables.sanctions_entrees.at(-1)!;
    derniere.noms = vide;
    const r = await maj();
    assert.equal(r.etat, "a_jour");
    assert.equal(r.detailsCompletes, 3, String(vide));
    assert.ok((db.tables.sanctions_entrees.at(-1)!.noms as string[]).length > 0);
  }
  assert.equal((await maj()).detailsCompletes, undefined, "tout est complet : rien a refaire");
});

await test("I202 : version active illisible : erreur, jamais une nouvelle version enregistree par-dessus", async () => {
  await semerListe();
  const avant = JSON.stringify(db.tables.sanctions_listes);
  panne.tables.add("sanctions_listes");
  const r = await maj();
  assert.equal(r.etat, "erreur");
  assert.match(String(r.erreur), /^lecture:/);
  assert.equal(JSON.stringify(db.tables.sanctions_listes), avant);
});

await test("I202 : ancienne version impossible a desactiver, ou anciennes entrees impossibles a retirer : dit, pas avale", async () => {
  await semerListe();
  db.tables.sanctions_listes[0].empreinte_sha256 = "0".repeat(64);
  refuse.add("DELETE sanctions_entrees");
  const r = await maj();
  assert.equal(r.etat, "mise_a_jour", "la nouvelle liste sert quand meme");
  assert.ok(erreurs.some((e) => /anciennes entrees/.test(e)), "echec du nettoyage non note");
  refuse.clear();
  db.tables.sanctions_listes.forEach((l) => (l.empreinte_sha256 = "1".repeat(64)));
  refuse.add("PATCH sanctions_listes");
  assert.match(String((await maj()).erreur), /^bascule:/);
});

await test("I202 : filtrage, une panne est dite « lecture », pas « liste absente » ni seuil par defaut", async () => {
  await semerListe();
  const f = () => filtrerPersonne(svc, { dossierId: "D", contactId: "C", nom: "Client Exemple" });
  assert.deepEqual((await f()).map((x) => x.erreur), ["liste_absente", undefined]);
  panne.tables.add("sanctions_listes");
  assert.deepEqual((await f()).map((x) => x.erreur), ["lecture", "lecture"]);
  panne.tables.clear();
  panne.tables.add("conformite_reglages");
  db.tables.kyc_filtrages = [];
  assert.deepEqual((await f()).map((x) => x.erreur), ["lecture", "lecture"]);
  assert.equal(db.tables.kyc_filtrages.length, 0, "filtrage enregistre avec un seuil suppose");
});

await test("I202 : « Verifier un nom », reglages ou liste illisibles : dit, jamais compare au seuil par defaut", async () => {
  await semerListe();
  panne.tables.add("conformite_reglages");
  assert.deepEqual(await verifierNomAction("Client Exemple"), { ok: false, raison: "lecture" });
  panne.tables.clear();
  const l = (await verifierNomAction("Client Exemple")) as { ok: true; listes: { liste: string; disponible: boolean; illisible?: boolean }[] };
  assert.deepEqual(l.listes.map((x) => [x.liste, x.disponible, x.illisible ?? false]), [["ue", false, false], ["onu", true, false]]);
  // Une seule liste illisible (l'autre est deja en memoire) : dite illisible, pas absente.
  panne.tables.add("sanctions_entrees");
  db.tables.sanctions_listes.push({ ...db.tables.sanctions_listes[0], id: "liste-ue", liste: "ue" });
  const k = (await verifierNomAction("Client Exemple")) as { ok: true; listes: { liste: string; disponible: boolean; illisible?: boolean }[] };
  assert.deepEqual(k.listes?.map((x) => [x.liste, x.disponible, x.illisible ?? false]), [["ue", false, true], ["onu", true, false]]);
  // Aucune liste lisible : « lecture », pas « aucune liste telechargee ».
  db.tables.sanctions_listes = [{ ...db.tables.sanctions_listes[0], id: "autre-version" }];
  assert.deepEqual(await verifierNomAction("Client Exemple"), { ok: false, raison: "lecture" });
  assert.match(lire("app/admin/conformite/_components/VerifierNom.tsx"), /r\?\.illisible/);
  for (const c of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${c}.json`)).admin_conformite.verifier.erreurs.lecture?.length > 20, c);
});

await test("I202 : registre, affaire illisible : « lecture », pas « aucune affaire avec cette reference »", async () => {
  db.tables.crm_affaires = [{ id: "a", reference: "A-2026-0001" }];
  panne.tables.add("crm_affaires");
  assert.deepEqual(await ajouterLigneRegistreAction("reprise-dossiers", { annee: 2024, etat: "a_reprendre", affaire_reference: "A-2026-0001" }), { ok: false, raison: "lecture" });
  assert.equal((db.tables.registre_reprise_dossiers ?? []).length, 0);
});

await test("I171 : listes de pays a relire apres leur date, dites dans les echeances ; avant, rien", () => {
  assert.ok(PAYS.listesPaysARelire && PAYS.A_RELIRE_LE, "aucune date de relecture");
  const { gafi, ue } = PAYS.A_RELIRE_LE;
  // Le GAFI publie trois fois par an : jamais plus de 4 mois et demi apres la liste en place.
  assert.ok(Date.parse(gafi) - Date.parse(PAYS.PAYS_RISQUE_REFERENCE) <= 135 * 86400_000, "date du GAFI trop lointaine");
  assert.deepEqual(PAYS.listesPaysARelire("2026-12-28"), []);
  assert.deepEqual(PAYS.listesPaysARelire(gafi), gafi >= ue ? ["gafi", "ue"] : ["gafi"]);
  const e = (jour: string) => echeances({ derniereFormation: null, dossiers: [], maintenant: new Date(`${jour}T10:00:00Z`) }).find((x) => (x.cle as string) === "pays");
  assert.deepEqual([e("2026-12-28")?.etat, e("2027-12-28")?.etat, e("2027-12-28")?.statut], ["na", "todo", "a_relire"]);
  for (const c of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${c}.json`)).admin_conformite.echeances;
    assert.ok(m.pays?.length > 10 && m.statuts.a_relire?.length > 3, c);
  }
});

console.error = erreurConsole;
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
