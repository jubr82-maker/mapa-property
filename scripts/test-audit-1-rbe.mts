// Audit du 28 dec. 2026, lot 1 : depot de l'extrait RBE d'une societe (E10).
// Ecriture du contact en panne : le fichier depose est retire et le journal le
// dit. Lecture en panne : « lecture », jamais « introuvable » (I176).
// Fausse base en memoire, societe inventee, aucun reseau.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-rbe.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
let refuser: ((table: string, methode: string) => boolean) | null = null;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  refuser = null;
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const suite = globalThis.fetch;
globalThis.fetch = (async (i: RequestInfo | URL, o?: RequestInit) => {
  const u = new URL(String(i instanceof Request ? i.url : i));
  if (u.origin === FAKE_SUPABASE_URL && u.pathname.startsWith("/rest/v1/") && refuser?.(u.pathname.replace("/rest/v1/", ""), (o?.method ?? "GET").toUpperCase())) {
    return new Response(JSON.stringify({ code: "57014", message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
  }
  return suite(i, o);
}) as typeof fetch;

const { sceller } = await import("../lib/conformite/chiffrement");
const A = await import("../app/admin/contacts/controles-actions");
const { supabaseService: serveur } = await import("../lib/supabase-service");
const REF = "C-2026-0001";
const semer = () => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  db.storagePanne = false;
  as("admin");
  db.tables.journal_acces_conformite = [];
  db.tables.crm_contacts = [{
    id: "00000000-0000-4000-8000-000000000001", reference: REF, type_contact: "societe", langue: "fr", roles: ["vendeur"], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, rbe_fichier_chemin: null, rbe_depose_le: null,
    ...sceller("crm_contacts", { nom: "Societe Exemple" }),
  }];
};
const formulaire = () => {
  const f = new FormData();
  f.set("reference", REF);
  f.set("fichier", new Blob([Buffer.from("%PDF-1.4\nexemple")], { type: "application/pdf" }));
  return f;
};
const journal = () => db.tables.journal_acces_conformite.map((l) => String(l.detail ?? ""));
const contactRefuse = (t: string, m: string) => t === "crm_contacts" && m === "PATCH";

await test("E10 : ecriture du contact en panne, aucun fichier orphelin, et le retrait est au journal", async () => {
  semer();
  refuser = contactRefuse;
  assert.deepEqual(await A.deposerRbeAction(formulaire()), { ok: false, erreur: "ecriture" });
  assert.deepEqual(Object.keys(db.storage), []);
  assert.ok(journal().some((d) => d.startsWith(`fichier_retire:contacts/${REF}/rbe/`)), journal().join(" | "));
  assert.ok(!/Societe Exemple/.test(JSON.stringify(db.tables.journal_acces_conformite)));
});
await test("E10 : retrait impossible aussi, le journal dit que le fichier reste, jamais qu'il est retire", async () => {
  semer();
  refuser = contactRefuse;
  db.storagePanne = true;
  assert.deepEqual(await A.deposerRbeAction(formulaire()), { ok: false, erreur: "ecriture" });
  assert.equal(Object.keys(db.storage).length, 1);
  assert.ok(journal().some((d) => d.startsWith(`fichier_non_retire:contacts/${REF}/rbe/`)), journal().join(" | "));
  assert.ok(!journal().some((d) => d.startsWith("fichier_retire:")));
});
await test("I176 : societe illisible, « lecture » et jamais « introuvable » ; rien n'est depose ni ecrit", async () => {
  semer();
  refuser = (t, m) => t === "crm_contacts" && m === "GET";
  assert.deepEqual(await A.deposerRbeAction(formulaire()), { ok: false, erreur: "lecture" });
  assert.deepEqual(await A.lierPersonneAction({ societe: REF, lien: "representant", reference: "C-2026-0002" }), { ok: false, erreur: "lecture" });
  assert.deepEqual(Object.keys(db.storage), []);
  assert.deepEqual(journal(), []);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(join(import.meta.dirname, "..", `messages/${l}.json`), "utf8"));
    assert.ok(m.admin_contact_complet.erreurs.lecture, l);
  }
});
await test("I176 : pack, contact ou affaires illisibles : « lecture », rien n'est cree ni envoye ; sinon le pack est cree", async () => {
  const { creerEtEnvoyerPack } = await import("../lib/crm/pack");
  for (const table of ["crm_contacts", "crm_parties", ""]) {
    semer();
    db.tables.crm_parties = [];
    refuser = (t, m) => t === table && m === "GET";
    let envois = 0;
    const r = await creerEtEnvoyerPack(serveur(), "admin", REF, { envoyer: async () => (envois++, { ok: true }) as never });
    if (table) assert.deepEqual([r, envois], [{ ok: false, erreur: "lecture" }, 0], table);
    // Tant qu'un document contient un texte a valider (A44), le pack est cree mais ne part pas : c'est la seule autre reponse admise.
    else assert.ok((r.ok && envois === 1) || (!r.ok && r.erreur === "texte_provisoire" && envois === 0), JSON.stringify(r).slice(0, 200));
  }
});
await test("Le depot normal marche toujours : un seul fichier, son chemin sur la fiche", async () => {
  semer();
  await A.deposerRbeAction(formulaire());
  const [fichier, ...reste] = Object.keys(db.storage);
  assert.equal(reste.length, 0);
  assert.ok(fichier.endsWith(String(db.tables.crm_contacts[0].rbe_fichier_chemin)));
});
await test("E10 : extrait remplace, l'ancien fichier reste et son chemin est au journal ; ancien chemin illisible, rien n'est depose", async () => {
  semer();
  await A.deposerRbeAction(formulaire());
  const ancien = String(db.tables.crm_contacts[0].rbe_fichier_chemin);
  await A.deposerRbeAction(formulaire());
  assert.notEqual(db.tables.crm_contacts[0].rbe_fichier_chemin, ancien);
  assert.equal(Object.keys(db.storage).length, 2);
  const depots = journal().filter((d) => d.startsWith("extrait_rbe"));
  assert.deepEqual(depots, ["extrait_rbe", `extrait_rbe, remplace ${ancien}`]);
  // La fiche se lit, puis la base tombe : sans l'ancien chemin, pas de remplacement.
  semer();
  let lectures = 0;
  refuser = (t, m) => t === "crm_contacts" && m === "GET" && ++lectures > 1;
  assert.deepEqual(await A.deposerRbeAction(formulaire()), { ok: false, erreur: "lecture" });
  assert.deepEqual([Object.keys(db.storage).length, journal().length], [0, 0]);
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
