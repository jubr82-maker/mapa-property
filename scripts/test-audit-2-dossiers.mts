// Audit du 28 dec. 2026, lot 2 : dossiers KYC (liste, ouverture, filtrage,
// pieces, conservation). Fausse base en memoire, personnes inventees, aucun
// reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-dossiers.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  db.missing.clear();
  db.storagePanne = false;
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
// Liste d'un dossier du stockage (non geree par la fausse base) et ecriture refusee d'une table.
let listePanne = false;
const ecriturePanne = new Set<string>();
const suite = globalThis.fetch;
globalThis.fetch = (async (i: RequestInfo | URL, o?: RequestInit) => {
  const u = new URL(String(i instanceof Request ? i.url : i));
  const methode = (o?.method ?? "GET").toUpperCase();
  if (u.origin === FAKE_SUPABASE_URL && u.pathname.startsWith("/storage/v1/object/list/")) {
    if (listePanne) return new Response(JSON.stringify({ message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
    const { prefix } = JSON.parse(String(o?.body)) as { prefix: string };
    const base = `${u.pathname.slice("/storage/v1/object/list/".length)}/${prefix.replace(/\/$/, "")}/`;
    const noms = Object.keys(db.storage).filter((k) => k.startsWith(base) && !k.slice(base.length).includes("/")).map((k) => ({ name: k.slice(base.length), id: k }));
    return new Response(JSON.stringify(noms), { status: 200, headers: { "content-type": "application/json" } });
  }
  const table = u.pathname.replace("/rest/v1/", "");
  if (["POST", "PATCH", "DELETE"].includes(methode) && ecriturePanne.has(table)) return new Response(JSON.stringify({ code: "57014", message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
  // La base rend 1 000 lignes au plus par lecture.
  if (methode === "GET" && u.pathname.startsWith("/rest/v1/") && (!u.searchParams.has("limit") || Number(u.searchParams.get("limit")) > 1000)) u.searchParams.set("limit", "1000");
  return suite(u, o);
}) as typeof fetch;

const { sceller } = await import("../lib/conformite/chiffrement");
const D = await import("../lib/conformite/ecrans/dossier");
const A = await import("../app/admin/conformite/dossiers/actions");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const QUI = ADMIN.email;
const U = (n: number) => `00000000-0000-4000-8000-000000000${String(n).padStart(3, "0")}`;
const jour = (n: number) => D.ajouterJours(D.aujourdhuiLux(), n);
/** Fin de relation dont les 5 ans finissent dans n jours. */
const finRelation = (n: number) => {
  const d = jour(n);
  return `${Number(d.slice(0, 4)) - 5}${d.slice(4)}`;
};
const dossier = (n: number, plus: Ligne = {}, affaire: Ligne = {}): Ligne => ({
  id: U(n), reference: `KYC-2020-${String(n).padStart(4, "0")}`, partie_id: U(200 + n), kyc_filtrages: [], prochaine_revue: null, piece_expiration: null, fin_conservation: null, ppe_preuve_chemin: null,
  crm_parties: { role: "vendeur", contact: { reference: `C-2020-${String(n).padStart(4, "0")}`, ...sceller("crm_contacts", { nom: "Exemple", prenom: "Client" }) }, crm_affaires: { reference: "A-2020-0001", type_affaire: "vente", prix: 1, date_acte: null, fin_relation: null, ...affaire } },
  ...plus,
});
const semer = (dossiers: Ligne[]) => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  Object.assign(db.tables, { kyc_dossiers: dossiers, conformite_reglages: [{ id: 1, responsable_email: "responsable@domaine-test.lu" }] });
};
type Page = (p: { searchParams: Promise<{ filtre?: string }> }) => Promise<unknown>;
const Liste = (await import("../app/admin/conformite/dossiers/page")).default as unknown as Page;
type Props = { lignes: { reference: string }[]; rappels: { type: string; dossier: string }[]; compteurs: Record<string, number> | null; erreur?: string };
const page = async (filtre?: string): Promise<Props> => {
  const e = (await Liste({ searchParams: Promise.resolve({ filtre }) })) as { props: { children: { props: Props }[] } };
  return e.props.children[1].props;
};

// ---------------------------------------------------------------------------
await test("IA19 : la liste des noms laisse une ligne au journal avant la lecture ; journal en panne, aucun nom", async () => {
  semer([dossier(1)]);
  db.calls.length = 0;
  const p = await page();
  assert.equal(p.lignes.length, 1);
  const j = db.tables.journal_acces_conformite ?? [];
  assert.equal(j.length, 1, "aucune ligne au journal");
  assert.deepEqual([j[0].objet, j[0].action], ["dossier", "ouverture"]);
  assert.ok(db.calls.indexOf("journal_acces_conformite:POST") < db.calls.indexOf("kyc_dossiers:GET"), "journal apres la lecture");
  db.missing.add("journal_acces_conformite");
  const r = await page();
  assert.deepEqual([r.lignes.length, r.erreur], [0, "journal"]);
});
await test("IA19 : le rapport du jour (sans utilisateur) ne lit aucun nom et n'ecrit aucune ligne", async () => {
  semer([dossier(1)]);
  const demandes: string[] = [];
  const avant = globalThis.fetch;
  globalThis.fetch = ((i: RequestInfo | URL, o?: RequestInit) => (demandes.push(decodeURIComponent(String(i))), avant(i, o))) as typeof fetch;
  try {
    const r = await D.chargerListeDossiers(svc);
    assert.equal(r.lignes[0].contact_nom, "");
    assert.equal(r.lignes[0].contact_reference, "C-2020-0001");
  } finally {
    globalThis.fetch = avant;
  }
  assert.ok(!demandes.some((x) => /\bnom\b|prenom/.test(x)), "noms demandes a la base");
  assert.equal((db.tables.journal_acces_conformite ?? []).length, 0);
});
await test("I168 : lecture en panne, jamais « aucun dossier » ni 0 ; le rapport du jour voit l'echec", async () => {
  semer([dossier(1)]);
  panne.tables.add("kyc_dossiers");
  const p = await page();
  assert.equal(p.erreur, "lecture");
  assert.equal(p.compteurs, null);
  await assert.rejects(async () => D.chargerListeDossiers(svc));
});
await test("I168 : plus de 1 000 dossiers, tous lus", async () => {
  semer(Array.from({ length: 1005 }, (_, i) => ({ id: `d${i}`, reference: `KYC-2020-${String(i + 1).padStart(4, "0")}`, crm_parties: null, kyc_filtrages: [] })));
  assert.equal((await page()).lignes.length, 1005);
});

// ---------------------------------------------------------------------------
await test("A9, A37, E9 : dossier echu hier dans la liste et en alerte, echeance demain absente", async () => {
  semer([dossier(1, { fin_conservation: jour(-1) }), dossier(2, { fin_conservation: jour(1) }), dossier(3)]);
  const p = await page("a_effacer");
  assert.deepEqual(p.lignes.map((l) => l.reference), ["KYC-2020-0001"]);
  assert.equal(p.compteurs?.a_effacer, 1);
  assert.deepEqual(p.rappels.filter((r) => r.type === "conservation").map((r) => r.dossier), ["KYC-2020-0001"]);
});
await test("A9 : fin de relation notee sur l'affaire seulement, elle compte aussi ; la date la plus tardive gagne", async () => {
  semer([dossier(1, {}, { fin_relation: finRelation(-1) }), dossier(2, { fin_conservation: jour(-1) }, { fin_relation: finRelation(10) }), dossier(3, {}, { fin_relation: finRelation(1) })]);
  assert.deepEqual((await page("a_effacer")).lignes.map((l) => l.reference), ["KYC-2020-0001"]);
});
await test("A9 : espace conformite, meme compte et lien vers la liste filtree", async () => {
  semer([dossier(1, {}, { fin_relation: finRelation(-1), statut: "acte_signe" })]);
  const Espace = (await import("../app/admin/conformite/page")).default;
  const e = (await Espace()) as unknown as { props: { children: { props: { echeances: { cle: string; n?: number; statut: string }[] } }[] } };
  assert.deepEqual(e.props.children[1].props.echeances.find((x) => x.cle === "conservation"), { cle: "conservation", etat: "todo", statut: "dossiers", n: 1 });
  assert.match(lire("app/admin/conformite/_components/EspaceView.tsx"), /dossiers\?filtre=a_effacer/);
});

const REF1 = "KYC-2020-0001";
const semerEchu = (n = -1) => {
  semer([dossier(1, { fin_conservation: jour(n), ppe_preuve_chemin: `${REF1}/ppe/p.enc` }), dossier(2, { fin_conservation: jour(-1) })]);
  Object.assign(db.tables, {
    crm_parties: [{ id: U(201), affaire_id: U(301), crm_affaires: { fin_relation: null } }, { id: U(202), affaire_id: U(302), crm_affaires: { fin_relation: null } }],
    kyc_pieces: [{ id: "pi1", dossier_id: U(1), fichier_chemin: `${REF1}/piece/a.enc` }, { id: "pi2", dossier_id: U(2), fichier_chemin: "KYC-2020-0002/piece/x.enc" }],
    kyc_filtrages: [{ id: "f1", dossier_id: U(1), preuve_chemin: null }],
    kyc_parcours_attentes: [{ id: "at1", dossier_id: U(1) }],
  });
  // « ancien » : piece remplacee autrefois, plus citee nulle part en base.
  for (const c of [`${REF1}/piece/a.enc`, `${REF1}/piece/ancien.enc`, `${REF1}/ppe/p.enc`, "KYC-2020-0002/piece/x.enc"]) db.storage[`conformite/${c}`] = Buffer.from("x");
};
type Effacer = (i: { dossierId: string; confirmation: string }) => Promise<{ ok: boolean; erreur?: string }>;
const effacer = (confirmation = REF1) => {
  const f = (A as unknown as { effacerDossierEchuAction?: Effacer }).effacerDossierEchuAction;
  assert.ok(f, "aucun effacement confirme");
  return f({ dossierId: U(1), confirmation });
};
const intact = (quoi: string) => {
  assert.deepEqual([db.tables.kyc_dossiers.length, db.tables.kyc_pieces.length, db.tables.kyc_filtrages.length, Object.keys(db.storage).length], [2, 2, 1, 4], quoi);
};
await test("E9 : effacement confirme, fichiers (anciens compris) puis lignes de ce dossier seulement, avec trace", async () => {
  semerEchu();
  assert.deepEqual(await effacer(), { ok: true });
  assert.deepEqual(db.tables.kyc_dossiers.map((d) => d.id), [U(2)]);
  assert.deepEqual(db.tables.kyc_pieces.map((d) => d.id), ["pi2"]);
  assert.equal(db.tables.kyc_filtrages.length + db.tables.kyc_parcours_attentes.length, 0);
  assert.deepEqual(Object.keys(db.storage), ["conformite/KYC-2020-0002/piece/x.enc"]);
  const j = db.tables.journal_acces_conformite;
  assert.equal(j.length, 1);
  assert.equal(j[0].cible_reference, REF1);
  assert.match(String(j[0].detail), /^effacement/);
});
await test("E9 : refus sans confirmation exacte, avant l'echeance, sans administrateur, journal ou lecture en panne : rien n'est efface", async () => {
  semerEchu();
  assert.deepEqual(await effacer("KYC-2020-0002"), { ok: false, erreur: "confirmation" });
  intact("confirmation");
  as("anonymous" as never);
  const r = await effacer().finally(() => as("admin"));
  assert.deepEqual(r, { ok: false, erreur: "interdit" });
  intact("administrateur");
  for (const t of ["kyc_dossiers", "crm_parties", "kyc_alertes", "kyc_pieces", "kyc_filtrages"]) {
    panne.tables.add(t);
    assert.deepEqual(await effacer(), { ok: false, erreur: "lecture" }, t);
    panne.tables.clear();
    intact(t);
  }
  listePanne = true;
  assert.deepEqual(await effacer(), { ok: false, erreur: "lecture" });
  listePanne = false;
  intact("liste des fichiers");
  db.missing.add("journal_acces_conformite");
  assert.deepEqual(await effacer(), { ok: false, erreur: "journal" });
  db.missing.clear();
  intact("journal");
  semerEchu(0);
  assert.deepEqual(await effacer(), { ok: false, erreur: "pas_echu" });
  intact("jour de l'echeance");
});
await test("E9 : dossier ou affaire liee a une alerte interne : refus, sans dire qu'une alerte existe", async () => {
  for (const lien of [{ dossier_id: U(1) }, { dossier_id: null, affaire_id: U(301) }]) {
    semerEchu();
    db.tables.kyc_alertes = [{ id: "al", ...lien }];
    assert.deepEqual(await effacer(), { ok: false, erreur: "effacement_reserve" });
    intact("alerte");
  }
  for (const l of ["fr", "en", "de"]) assert.doesNotMatch(String(JSON.parse(lire(`messages/${l}.json`)).admin_dossier.erreurs.effacement_reserve), /alert|soup|suspic|verdacht/i);
});
await test("E9 : fichiers ineffacables, les lignes restent ; un second essai termine", async () => {
  semerEchu();
  db.storagePanne = true;
  assert.deepEqual(await effacer(), { ok: false, erreur: "effacement" });
  intact("stockage");
  db.storagePanne = false;
  ecriturePanne.add("kyc_filtrages");
  assert.deepEqual(await effacer(), { ok: false, erreur: "effacement" });
  ecriturePanne.clear();
  assert.equal(db.tables.kyc_dossiers.length, 2);
  assert.deepEqual(await effacer(), { ok: true });
  assert.equal(db.tables.kyc_dossiers.length, 1);
});
await test("E9 : aucun effacement automatique d'un dossier KYC", () => {
  assert.doesNotMatch(lire("lib/pilotage/retention.ts") + lire("lib/pilotage/daily-task.ts"), /kyc_|effacerDossierEchu/);
});

// ---------------------------------------------------------------------------
const ID1 = U(1);
const semerPiece = () => {
  semer([dossier(1)]);
  db.tables.kyc_pieces = [{ id: "pi1", dossier_id: ID1, type_piece: "accord_pret", statut: "recue", date_reception: "2026-01-01", fichier_chemin: `${REF1}/piece/a.enc` }];
};
const deposer = (octets = 20) => {
  const f = new FormData();
  f.set("dossierId", ID1);
  f.set("typePiece", "accord_pret");
  f.set("fichier", new Blob([Buffer.concat([Buffer.from("%PDF-1.4 essai"), Buffer.alloc(octets)])], { type: "application/pdf" }), "essai.pdf");
  return A.deposerPieceAction(f);
};
await test("IA21 : la limite annoncee passe vraiment (4 Mo, sous la limite de 4,5 Mo de l'hebergeur), dite avant l'envoi", async () => {
  const { TAILLE_MAX_PREUVE } = await import("../lib/conformite/ppe");
  assert.equal(D.TAILLE_MAX_PIECE, 4 * 1024 * 1024);
  assert.equal(TAILLE_MAX_PREUVE, 4 * 1024 * 1024);
  for (const f of ["app/admin/conformite/dossiers/_components/DossierFormulaires.tsx", "app/admin/conformite/_components/ActionSigner.tsx"]) assert.match(lire(f), /fichierTropGros\(/, f);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_dossier;
    for (const t of [m.b.deposer, m.erreurs.fichier_trop_gros, m.erreurs.preuve_trop_grosse]) assert.match(t, /\b4\sM/, `${l} : ${t}`);
  }
});
await test("E10, I174 : ecriture en panne apres le depot, le nouveau fichier est retire", async () => {
  semerPiece();
  ecriturePanne.add("kyc_pieces");
  const r = await deposer();
  ecriturePanne.clear();
  assert.deepEqual(r, { ok: false, erreur: "ecriture" });
  assert.equal(Object.keys(db.storage).length, 0, "fichier orphelin");
  assert.ok(db.tables.journal_acces_conformite.some((j) => j.cible_reference === REF1 && String(j.detail).startsWith(`fichier_retire:${REF1}/piece/`)), "retrait sans trace");
});
await test("E10 : piece remplacee, l'ancien fichier reste retrouvable par le journal", async () => {
  semerPiece();
  assert.deepEqual(await deposer(), { ok: true });
  assert.ok(db.tables.journal_acces_conformite.some((j) => String(j.detail).includes(`${REF1}/piece/a.enc`)), "ancien fichier sans trace");
  assert.notEqual(db.tables.kyc_pieces[0].fichier_chemin, `${REF1}/piece/a.enc`);
});
await test("E10 : preuve PPE, meme retrait si l'ecriture echoue", async () => {
  const { enregistrerControlePpe } = await import("../lib/conformite/ppe");
  semer([dossier(1)]);
  db.tables.crm_parties = [{ id: U(201), contact_id: U(401) }];
  ecriturePanne.add("kyc_dossiers");
  const r = await enregistrerControlePpe(svc, { qui: QUI, dossierId: ID1, contactId: U(401), reponse: "non", resultat: "aucune_correspondance", preuvePdf: Buffer.from("%PDF-1.4 essai") });
  ecriturePanne.clear();
  assert.equal(r.ok, false);
  assert.equal(Object.keys(db.storage).length, 0, "preuve orpheline");
});
await test("C15 : preuve PPE d'un contact qui n'est pas la partie du dossier : refusee", async () => {
  const { enregistrerControlePpe } = await import("../lib/conformite/ppe");
  semer([dossier(1)]);
  db.tables.crm_parties = [{ id: U(201), contact_id: U(401) }];
  const r = await enregistrerControlePpe(svc, { qui: QUI, dossierId: ID1, contactId: U(402), reponse: "non", resultat: "aucune_correspondance", preuvePdf: Buffer.from("%PDF-1.4 essai") });
  assert.deepEqual(r, { ok: false, erreur: "contact" });
  assert.equal((db.tables.kyc_filtrages ?? []).length + Object.keys(db.storage).length, 0);
});
await test("E37 : lecture des pieces en panne, aucun doublon ; « recue » sans fichier est dit a l'ecran", async () => {
  semerPiece();
  panne.tables.add("kyc_pieces");
  assert.deepEqual(await A.changerStatutPieceAction({ dossierId: ID1, typePiece: "accord_pret", statut: "manque" }), { ok: false, erreur: "lecture" });
  assert.deepEqual(await deposer(), { ok: false, erreur: "lecture" });
  assert.equal(db.tables.kyc_pieces.length, 1);
  assert.equal(Object.keys(db.storage).length, 0);
  assert.match(lire("app/admin/conformite/dossiers/_components/DossierView.tsx"), /b\.sans_fichier/);
});

// ---------------------------------------------------------------------------
const semerEcran = () => {
  const c = { id: U(401), reference: "C-2020-0001", type_contact: "societe", langue: "fr", ...sceller("crm_contacts", { nom: "Exemple SA" }) };
  semer([{ ...dossier(1), cree_le: "2020-01-01T08:00:00Z", piece_vue_original_le: null }]);
  Object.assign(db.tables, {
    crm_contacts: [c],
    crm_parties: [{ id: U(201), role: "vendeur", affaire_id: U(301), contact_id: U(401), societe_representee_id: null, contact: c, societe: null, kyc_dossiers: [] }],
    crm_affaires: [{ id: U(301), reference: "A-2020-0001", type_affaire: "vente", prix: 1, statut: "en_cours", properties: null }],
    kyc_filtrages: [{ id: "f1", dossier_id: ID1, contact_id: U(401), source: "ppe", fait_le: "2026-01-01T08:00:00Z", resultat: "aucune_correspondance" }],
  });
};
await test("I170 : dossier ouvert avec une lecture en panne : « lecture impossible », jamais un dossier vide", async () => {
  semerEcran();
  const r = await D.chargerEcranDossier(svc, QUI, REF1);
  assert.ok(r.ok, JSON.stringify(r));
  for (const t of ["kyc_dossiers", "crm_parties", "crm_contacts", "crm_affaires", "kyc_pieces", "kyc_filtrages", "kyc_beneficiaires", "conformite_reglages", "envois_documents_client", "journal_acces_conformite"]) {
    semerEcran();
    panne.tables.clear();
    panne.tables.add(t);
    assert.deepEqual(await D.chargerEcranDossier(svc, QUI, REF1), { ok: false, erreur: "lecture" }, t);
  }
});
await test("I170 : modifier un dossier illisible repond « lecture », pas « introuvable »", async () => {
  semerEcran();
  panne.tables.add("kyc_dossiers");
  assert.deepEqual(await A.changerEtatPartieAction({ dossierId: ID1, lettre: "A", etat: "fait" }), { ok: false, erreur: "lecture" });
  assert.deepEqual(await A.lancerFiltrageAction({ dossierId: ID1 }), { ok: false, erreur: "lecture" });
});

const listes = () =>
  Object.assign(db.tables, {
    crm_sanctions_revues: [],
    conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85 }],
    sanctions_listes: ["ue", "onu"].map((l) => ({ id: `l-${l}`, liste: l, version: "v1", telecharge_le: "2026-12-28T05:00:00Z", active: true })),
    sanctions_entrees: ["ue", "onu"].map((l) => ({ id: `e-${l}`, liste_id: `l-${l}`, identifiant_source: "T.1", nom_principal: "Ivan Fiktivov", noms_normalises: ["FIKTIVOV IVAN"], dates_naissance: [], nationalites: [], type_entree: "personne" })),
  });
await test("I169 : filtrage incomplet (personnes, contact ou enregistrement en panne) : jamais annonce comme fait", async () => {
  for (const t of ["crm_parties", "kyc_beneficiaires", "crm_contacts", "sanctions_entrees", "sanctions_listes"]) {
    semerEcran();
    listes();
    db.tables.kyc_filtrages = [];
    if (t === "sanctions_entrees") db.tables.sanctions_listes.forEach((l) => (l.id = `${l.id}-bis`));
    panne.tables.clear();
    panne.tables.add(t);
    assert.deepEqual(await A.lancerFiltrageAction({ dossierId: ID1 }), { ok: false, erreur: "lecture" }, t);
  }
  semerEcran();
  listes();
  panne.tables.clear();
  ecriturePanne.add("kyc_filtrages");
  const r = await A.lancerFiltrageAction({ dossierId: ID1 });
  ecriturePanne.clear();
  assert.deepEqual(r, { ok: false, erreur: "ecriture" });
});
await test("I169 : une seule liste disponible : l'ecran le dit", async () => {
  semerEcran();
  listes();
  db.tables.sanctions_listes = db.tables.sanctions_listes.slice(0, 1);
  const r = await A.lancerFiltrageAction({ dossierId: ID1 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.info?.listes_absentes, 1);
  assert.match(lire("app/admin/conformite/dossiers/_components/DossierFormulaires.tsx"), /d\.lance_incomplet/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
