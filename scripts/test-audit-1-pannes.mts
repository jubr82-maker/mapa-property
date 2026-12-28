// Audit du 28 dec. 2026, lot 1 : une panne n'est jamais une bonne nouvelle.
// I161 (dossier KYC illisible), I155, G36, IA38, IA89, IA103, I178 (vendeurs),
// A22 (nom d'une vue), IA32, IA36, IA37, IA34 (ecrans).
// Fausse base : aucun reseau, personnes inventees. Comme la vraie base, elle
// ne rend jamais plus de 1 000 lignes par lecture.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-pannes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const base = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.origin === FAKE_SUPABASE_URL && (init?.method ?? "GET") === "GET" && url.pathname.startsWith("/rest/v1/")) {
    url.searchParams.set("limit", String(Math.min(1000, Number(url.searchParams.get("limit") ?? 1000))));
    return base(url, init);
  }
  return base(input, init);
}) as typeof fetch;
const panne = installerPanneLecture();
db.rpc.security_journal_add = (a) => void db.tables.security_journal.push({ action: a.p_action, target_type: a.p_target_type, item_count: a.p_count, created_at: new Date().toISOString() });

const { preparerContact } = await import("../lib/conformite/chiffrement");
const K = await import("../lib/crm/kyc4-serveur");
const V = await import("../lib/crm/vendeurs");
const VC = await import("../lib/crm/vendeurs-crm");
const U = await import("../lib/crm/vues-contacts");
const { resetJournalMemory } = await import("../lib/security/journal");
const { VendeursARappeler } = await import("../app/admin/contacts/_components/VendeursARappeler");
const { default: PageVendeurs } = await import("../app/admin/vendeurs/page");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
const QUI = "autre@domaine-test.lu";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REF = "C-2026-0001";
const NOW = new Date("2026-12-25T08:00:00.000Z");
const poser = () => {
  for (const t of Object.keys(db.tables)) delete db.tables[t];
  db.missing.clear();
  panne.tables.clear();
  db.tables.security_journal = [];
  resetJournalMemory();
  as("admin");
};
const contact = (n: number, plus: Ligne = {}): Ligne => ({
  id: uuid(n), reference: `C-2026-${String(n).padStart(4, "0")}`, cree_le: "2026-01-01T08:00:00Z", fusionne_dans: null, roles: ["vendeur"], types_bien: [], communes: ["Mamer"], options_bien: [], valide_le: null, kyc_refus_motif: null,
  consentement_offres: true, fiche_complete: null, ...preparerContact({ type_contact: "personne_physique", langue: "fr", nom: `Inventee ${n}`, prenom: "Personne", email: `exemple80${n}@domaine-test.lu`, telephone: null, adresse: null }), ...plus,
});
const est = (n: number, delai: string, cree: string): Ligne => ({
  id: uuid(n), status: "new", locale: "fr", created_at: cree, contact_name: `Vendeur Invente ${n}`, contact_email: `vendeur${n}@domaine-test.lu`, contact_phone: null, inputs: { commune: "Mamer", delaiVente: delai, relanceAccord: true, relanceAccordLe: cree },
});
const composants = (n: unknown, out: string[] = [], vus = new Set<object>()): string[] => {
  if (n && typeof n === "object" && !vus.has(n)) {
    vus.add(n);
    const type = (n as { type?: unknown }).type;
    if (typeof type === "function") out.push(type.name);
    for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") composants(v, out, vus);
  }
  return out;
};

await test("I161 : partie, dossier ou motif illisible : la fiche KYC rend une erreur, jamais « sans dossier »", async () => {
  const dossier = () => {
    poser();
    db.tables.crm_contacts = [contact(1)];
    db.tables.crm_parties = [{ id: uuid(20), affaire_id: uuid(21), contact_id: uuid(1), role: "vendeur", cree_le: "2026-01-01", crm_affaires: { reference: "A-2026-0001", type_affaire: "vente", prix: 500000, statut: "en_cours" } }];
    db.tables.kyc_dossiers = [];
  };
  dossier();
  assert.equal((await K.chargerFicheKyc(svc, QUI, REF)).ok, true, "temoin : tout se lit");
  for (const t of ["crm_parties", "kyc_dossiers", "crm_contacts"]) {
    dossier();
    panne.tables.add(t);
    assert.deepEqual(await K.chargerFicheKyc(svc, QUI, REF), { ok: false, erreur: "lecture" }, t);
    const a = await K.accepter(svc, QUI, REF, "julien_brebion", "responsable");
    assert.equal(a.ok, false, t);
    assert.equal(db.tables.crm_contacts[0].valide_le, null, t);
    assert.equal((await K.lancerTout(svc, QUI, REF)).ok, false, `${t} : controles du dossier non lances, dit`);
  }
  // Le dossier existe mais son ecran ne se charge pas.
  dossier();
  db.tables.kyc_dossiers = [{ id: uuid(30), reference: "KYC-2026-0001", partie_id: uuid(20) }];
  panne.tables.add("journal_acces_conformite");
  db.missing.add("journal_acces_conformite");
  const r = await K.chargerFicheKyc(svc, QUI, REF, { journal: false });
  assert.equal(r.ok, false, "dossier non ouvert : pas une fiche sans dossier");
});
await test("I161 : une personne liee illisible n'est pas « sans piece manquante »", async () => {
  poser();
  db.tables.crm_contacts = [contact(1, { ...preparerContact({ type_contact: "societe", nom: "Societe Inventee", fiche_complete: JSON.stringify({ representants: ["C-2026-0002"] }) }) }), contact(2)];
  const k = await K.chargerFicheKyc(svc, QUI, REF);
  assert.ok(k.ok && k.instant.liees.length === 1);
  let n = 0;
  panne.apresLecture = (t) => { if (t === "crm_contacts" && ++n === 2) panne.tables.add("crm_contacts"); };
  const r = await K.chargerFicheKyc(svc, QUI, REF);
  panne.apresLecture = undefined;
  assert.deepEqual(r, { ok: false, erreur: "lecture" });
});
await test("I155, G36 : 1 200 suivis lus en entier ; un vendeur deja rappele ne revient pas", async () => {
  poser();
  db.tables.estimation_requests = Array.from({ length: 1200 }, (_, n) => est(n, "3_mois", new Date(Date.UTC(2026, 10, 1) + n * 60_000).toISOString()));
  db.tables.vendeurs_suivi = Array.from({ length: 1200 }, (_, n) => ({ estimation_id: uuid(n), statut: "rappele", statut_le: "2026-12-01T08:00:00Z" }));
  const e = await V.chargerVendeurs(svc, NOW);
  assert.deepEqual([e.vendeurs.length, e.aRappeler.length, e.erreur], [1200, 0, false]);
});
await test("I178, G36 : suivi ou relances illisibles : panne dite, aucun faux « a rappeler »", async () => {
  for (const t of ["estimation_requests", "vendeurs_suivi", "vendeurs_relances"]) {
    poser();
    db.tables.estimation_requests = [est(1, "3_mois", "2026-12-24T10:00:00.000Z"), est(2, "annee", "2026-06-20T10:00:00.000Z")];
    db.tables.vendeurs_suivi = [{ estimation_id: uuid(1), statut: "rappele", statut_le: "2026-12-24T11:00:00.000Z" }];
    panne.tables.add(t);
    const e = await V.chargerVendeurs(svc, NOW);
    assert.deepEqual([e.erreur, e.aRappeler.length, e.relances.length], [true, 0, 0], t);
    assert.equal(await V.envoyerRelance(svc, { id: uuid(2), palier: "annee_3m", objet: "Votre projet", corps: "Un texte de relance assez long.", qui: QUI }, NOW, (async () => ({ ok: true })) as never), "echec", `${t} : pas « introuvable »`);
  }
});
await test("IA38 : le bandeau des vendeurs a rappeler dit la panne au lieu de disparaitre", async () => {
  poser();
  assert.equal(await VendeursARappeler(), null, "temoin : rien a rappeler");
  panne.tables.add("estimation_requests");
  assert.ok(composants(await VendeursARappeler()).includes("ErreurExpliquee"));
});
await test("IA89, I178 : contacts partis ailleurs illisibles : dit, et pas « aucun »", async () => {
  poser();
  db.tables.crm_contacts = [contact(1)];
  db.tables.crm_vendeurs_partis = [{ contact_id: uuid(1), depuis_le: "2026-06-01T00:00:00Z" }];
  const o = { contact: (async () => ({ id: uuid(1), reference: REF, nom: "Inventee", prenom: "Personne", email: "exemple801@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null })) as never };
  assert.equal((await VC.chargerPartisCrm(svc, NOW, o)).erreur, false);
  for (const t of ["crm_vendeurs_partis", "crm_vendeurs_relances", "crm_contacts"]) {
    panne.tables.clear();
    panne.tables.add(t);
    const r = await VC.chargerPartisCrm(svc, NOW, o);
    assert.deepEqual([r.erreur, r.relances.length], [true, 0], t);
  }
  panne.tables.clear();
  assert.equal((await VC.chargerPartisCrm(svc, NOW, { contact: (async () => undefined) as never })).erreur, true, "fiche illisible");
});
await test("IA103 : la page Vendeurs note aussi les noms de contacts du CRM montres", async () => {
  poser();
  db.tables.crm_contacts = [contact(1)];
  db.tables.crm_vendeurs_partis = [{ contact_id: uuid(1), depuis_le: "2026-06-01T00:00:00Z" }];
  await PageVendeurs();
  assert.deepEqual(db.tables.security_journal.map((l) => [l.action, l.target_type, l.item_count]), [["list", "estimation_requests", 0], ["list", "contacts", 1]]);
});
await test("A22 : le nom d'une vue enregistree n'est plus en clair, et se relit ; ancienne vue lisible", async () => {
  poser();
  assert.deepEqual(await U.enregistrerVue(svc, QUI, "Famille Inventee", "q=Inventee&projet=achat"), { ok: true });
  assert.ok(!JSON.stringify(db.tables.crm_vues_contacts).includes("Inventee"));
  const nom = String(db.tables.crm_vues_contacts[0].nom);
  assert.ok(nom.length >= 1 && nom.length <= 60, "regle du SQL 60");
  const l = await U.listerVues(svc);
  assert.deepEqual(l.vues.map((v) => [v.nom, v.query]), [["Famille Inventee", "q=Inventee&projet=achat"]]);
  const { sceller } = await import("../lib/conformite/chiffrement");
  db.tables.crm_vues_contacts = [sceller("crm_vues_contacts", { id: uuid(3), nom: "Ancien exemple", filtres: "projet=vente" })];
  assert.deepEqual((await U.listerVues(svc)).vues.map((v) => v.nom), ["Ancien exemple"]);
});
await test("I178 : nombre de vues illisible, rien n'est enregistre", async () => {
  poser();
  panne.tables.add("crm_vues_contacts");
  assert.deepEqual(await U.enregistrerVue(svc, QUI, "Vue", "projet=achat"), { ok: false, erreur: "lecture" });
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).admin_liste.erreur.lecture, l);
});
await test("I180 : un investisseur seul est dans la vue des acquereurs", async () => {
  const F = await import("../lib/crm/liste-filtres");
  assert.equal(F.projetDuContact({ projet: null, roles: ["investisseur"] }, []).projet, "achat");
  assert.equal(F.projetDuContact({ projet: null, roles: ["investisseur", "vendeur"] }, []).projet, "vente");
});
await test("IA36 : session expiree ou coupure pendant une action KYC : un message, pas une page d'erreur", () => {
  assert.match(lire("app/admin/contacts/_components/KycView.tsx"), /kycAction\([^)]*\)\.catch\(/);
});
await test("IA32 : une vue enregistree ne disparait pas au premier appui, et un echec est dit", () => {
  const v = lire("app/admin/contacts/_components/ListeContactsView.tsx");
  assert.ok(!/supprimerVueAction\(v\.id\)\.catch\(\(\) => null\)/.test(v));
  assert.match(v, /vue_supprimer_confirmer/);
});
await test("IA37 : l'explication d'une erreur correspond a l'action ratee", () => {
  const v = lire("app/admin/contacts/_components/ControlesPanel.tsx");
  assert.ok(!/<ErreurExpliquee cle="contacts\.pack" suite \/>/.test(v));
});
await test("IA33 : apres un import, le lien ouvre une liste avec un filtre reconnu", async () => {
  const v = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.ok(!v.includes("?f=nouveaux"));
});
await test("I178 : annuler un import pendant une panne ne supprime jamais une fiche deja utilisee", async () => {
  const I = await import("../lib/crm/import-apimo-serveur");
  const m = "2026-12-20T08:00:00.000Z";
  const lot = uuid(90);
  const preparer = () => {
    poser();
    db.tables.crm_imports = [{ id: lot, numero: "IMP-1", statut: "termine", genre: "contacts", details: { crees: [{ id: uuid(1), m }], completes: [], notes: [], valeurs: [] } }];
    db.tables.crm_contacts = [contact(1, { import_lot_id: lot, importe_le: m, modifie_le: m })];
    db.tables.crm_historique = [{ id: uuid(91), contact_id: uuid(1), le: "2026-12-22T08:00:00.000Z", type_echange: "appel" }];
    db.tables.crm_demandes = [];
    db.tables.crm_demandes_valeurs = [];
  };
  preparer();
  const t = await I.annulerLot(svc, QUI, lot);
  assert.ok(t.ok && t.valeur.gardes === 1 && t.valeur.supprimes === 0, "temoin");
  for (const table of ["crm_historique", "crm_contacts", "crm_demandes_valeurs"]) {
    preparer();
    panne.tables.add(table);
    assert.deepEqual(await I.annulerLot(svc, QUI, lot), { ok: false, erreur: "lecture" }, table);
    assert.equal(db.tables.crm_contacts.length, 1, table);
    assert.equal(db.tables.crm_imports[0].statut, "termine", `${table} : l'annulation peut etre refaite`);
  }
});
await test("IA34 : import coupe : bilan de ce qui est fait, bouton « Reprendre », cloture ratee dite", () => {
  const v = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.match(v, /importerLotAction\([^;]*\)\.catch\(/);
  assert.match(v, /terminerLotAction\([^;]*\)\.catch\(/);
  assert.match(v, /t\("reprendre"\)/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_import;
    assert.ok(m.reprendre && m.cloture_ratee, l);
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
