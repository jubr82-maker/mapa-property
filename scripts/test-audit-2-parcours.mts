// Audit du 28 dec. 2026, lot 2 : parcours KYC, controles d'un contact et
// ouverture des pieces. Une lecture en panne repond « lecture » et n'ecrit
// rien ; une ecriture en panne n'est jamais annoncee comme faite.
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-parcours.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
let refuser: ((table: string, methode: string, u: URL) => boolean) | null = null;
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
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
// Panne choisie requete par requete (table, methode, colonnes lues).
const suite = globalThis.fetch;
globalThis.fetch = (async (i: RequestInfo | URL, o?: RequestInit) => {
  const u = new URL(String(i instanceof Request ? i.url : i));
  if (u.origin === FAKE_SUPABASE_URL && u.pathname.startsWith("/rest/v1/") && refuser?.(u.pathname.replace("/rest/v1/", ""), (o?.method ?? "GET").toUpperCase(), u)) {
    return new Response(JSON.stringify({ code: "57014", message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
  }
  return suite(i, o);
}) as typeof fetch;
const enPanne = (table: string) => (refuser = (t, m) => t === table && m === "GET");

const { sceller } = await import("../lib/conformite/chiffrement");
const S = await import("../lib/conformite/parcours/serveur");
const K = await import("../lib/crm/controles");
const Do = await import("../lib/conformite/donnees");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const QUI = ADMIN.email;
const U = (n: number) => `00000000-0000-4000-8000-000000000${String(n).padStart(3, "0")}`;
const DOSSIER = U(1);
const REF = "KYC-2026-0001";
const MAINTENANT = new Date("2026-12-28T09:00:00Z");
const fiche = JSON.stringify({ nom_naissance: "Exemple", prenoms: ["Cliente"], piece_type: "passeport", piece_numero: "PX1", piece_pays: "LU", piece_expiration: "2031-01-01", secteur: "salarie_prive" });
const contact = (n: number, type: string, plus: Ligne = {}): Ligne => ({
  id: U(400 + n), reference: `C-2026-000${n}`, cree_le: "2026-01-01T08:00:00Z", type_contact: type, langue: "fr", roles: ["vendeur"], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, valide_le: null, rbe_depose_le: null,
  ...sceller("crm_contacts", { nom: "Exemple", prenom: "Cliente", fiche_complete: fiche }), ...plus,
});
/** Dossier d'une personne qui represente une societe (ou d'une societe seule). */
const semer = (genre: "personne" | "represente" | "societe" = "personne") => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  const c = contact(1, genre === "societe" ? "societe" : "personne_physique");
  const soc = contact(2, "societe");
  Object.assign(db.tables, {
    crm_contacts: [c, soc],
    crm_affaires: [{ id: U(301), reference: "A-2026-0001", type_affaire: "vente", prix: 500000, statut: "en_cours", date_compromis_prevue: null, notaire: null, properties: null }],
    crm_parties: [{ id: U(201), role: "vendeur", affaire_id: U(301), contact_id: c.id, societe_representee_id: genre === "represente" ? soc.id : null, avec_pret: null, contact: c, societe: genre === "represente" ? soc : null, kyc_dossiers: [] }],
    kyc_dossiers: [{ id: DOSSIER, reference: REF, partie_id: U(201), cree_le: "2026-12-01T08:00:00Z", niveau_risque: null, niveau_risque_mode: null, valide_le: null, piece_vue_original_le: null }],
    kyc_pieces: [{ id: U(501), dossier_id: DOSSIER, type_piece: "justificatif_domicile", statut: "recue", date_reception: "2026-12-02", fichier_chemin: `${REF}/piece/a.enc`, kyc_dossiers: { reference: REF } }],
    kyc_beneficiaires: [{ id: U(601), societe_id: c.id, personne_id: U(402), identite_verifiee: false }],
    kyc_parcours_attentes: [], kyc_filtrages: [], conformite_reglages: [{ id: 1 }], journal_acces_conformite: [],
  });
};
const copie = () => JSON.stringify({ ...db.tables, security_journal: null });
/** L'appel repond « lecture » et la base est inchangee. */
const rien = async (quoi: string, fn: () => Promise<{ ok: boolean; erreur?: string }>) => {
  const avant = copie();
  const r = await fn();
  refuser = null;
  assert.deepEqual([r.ok, r.erreur], [false, "lecture"], quoi);
  assert.equal(copie(), avant, `${quoi} : base modifiee`);
};

// ---------------------------------------------------------------------------
await test("I172 : dossier, partie, contact ou affaire illisibles : « lecture », rien n'est ecrit, jamais « introuvable »", async () => {
  for (const t of ["kyc_dossiers", "crm_parties", "crm_contacts", "crm_affaires"]) {
    for (const [nom, fn] of [
      ["repondre", () => S.repondre(svc, QUI, { dossierId: DOSSIER, question: "rencontre", valeur: "en_personne" })],
      ["attente", () => S.mettreEnAttente(svc, QUI, { dossierId: DOSSIER, question: "rencontre" })],
      ["signaux", () => S.enregistrerSignaux(svc, QUI, { dossierId: DOSSIER, signaux: { signal_ppe: false } })],
      ["risque", () => S.enregistrerRisqueManuel(svc, QUI, { dossierId: DOSSIER, niveau: "moyen", justification: "Justification exemple" })],
      ["trace", () => S.tracerReponse(svc, QUI, { dossierId: DOSSIER, question: "prix" })],
      ["filtrage", () => S.lancerFiltrageParcours(svc, QUI, { dossierId: DOSSIER })],
      ["vigilance", () => S.enregistrerVigilanceAutres(svc, QUI, { dossierId: DOSSIER, champ: "vr_suivi_renforce", valeur: true })],
    ] as const) {
      semer();
      enPanne(t);
      await rien(`${nom}, ${t}`, fn as () => Promise<{ ok: boolean; erreur?: string }>);
    }
  }
  semer();
  assert.deepEqual(await S.repondre(svc, QUI, { dossierId: U(99), question: "rencontre", valeur: "en_personne" }), { ok: false, erreur: "introuvable" });
  assert.deepEqual(await S.repondre(svc, QUI, { dossierId: DOSSIER, question: "rencontre", valeur: "en_personne" }), { ok: true });
});
await test("I172 : pieces illisibles, une piece deja recue n'est jamais remise a « manque »", async () => {
  semer();
  enPanne("kyc_pieces");
  await rien("domicile", () => S.repondre(svc, QUI, { dossierId: DOSSIER, question: "domicile", valeur: "non" }));
  semer();
  assert.deepEqual(await S.repondre(svc, QUI, { dossierId: DOSSIER, question: "domicile", valeur: "non" }), { ok: true });
  assert.equal(db.tables.kyc_pieces[0].statut, "recue");
});
await test("I172 : beneficiaires illisibles, jamais « aucun beneficiaire »", async () => {
  semer("societe");
  enPanne("kyc_beneficiaires");
  await rien("ube", () => S.repondre(svc, QUI, { dossierId: DOSSIER, question: "ube", valeur: "oui_toutes" }));
});
await test("I172 : fiche du contact illisible au moment d'ecrire : « lecture »", async () => {
  for (const [question, valeur] of [["expiration", "2032-01-31"], ["profession", "salarie"]]) {
    semer();
    refuser = (t, m, u) => t === "crm_contacts" && m === "GET" && /fiche_complete/.test(decodeURIComponent(u.search));
    await rien(question, () => S.repondre(svc, QUI, { dossierId: DOSSIER, question, valeur }));
  }
});
await test("I172 : parcours ouvert, partie ou societe illisible : jamais une societe oubliee du filtrage", async () => {
  semer("represente");
  const r = await S.chargerParcours(svc, QUI, REF, MAINTENANT);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.vue.societe?.reference, "C-2026-0002");
  for (const [table, colonne] of [["crm_parties", "societe_representee_id"], ["crm_contacts", "rbe_depose_le"]]) {
    semer("represente");
    refuser = (t, m, u) => t === table && m === "GET" && u.searchParams.get("select")?.replace(/\s/g, "").split(",").length === 2 && !!u.searchParams.get("select")?.includes(colonne);
    assert.deepEqual(await S.chargerParcours(svc, QUI, REF, MAINTENANT), { ok: false, erreur: "lecture" }, table);
    refuser = null;
  }
});

// ---------------------------------------------------------------------------
await test("I178 : contact illisible, les controles et la validation repondent « lecture »", async () => {
  semer();
  enPanne("crm_contacts");
  await rien("controles", () => K.lancerControles(svc, QUI, "C-2026-0001", "bouton", { maintenant: MAINTENANT }));
  await rien("sanction", () => (enPanne("crm_contacts"), K.revoirSanction(svc, QUI, "C-2026-0001", { liste: "ue", identifiant: "T.1", decision: "confirme", motif: null })));
  await rien("manuel", () => (enPanne("crm_contacts"), K.enregistrerManuel(svc, QUI, "C-2026-0001", { controle: "presse", resultat: "rien_trouve", note: null })));
});
await test("I178 : resultat du controle ou retrait de la validation non enregistre : jamais annonce comme fait", async () => {
  semer();
  Object.assign(db.tables.crm_contacts[0], { valide_le: "2026-12-01T08:00:00Z", dernier_controle_etat: "ok" });
  refuser = (t, m) => t === "crm_contacts" && m === "PATCH";
  assert.deepEqual(await K.lancerControles(svc, QUI, "C-2026-0001", "bouton", { maintenant: MAINTENANT }), { ok: false, erreur: "ecriture" });
  refuser = null;
  const r = await K.lancerControles(svc, QUI, "C-2026-0001", "bouton", { maintenant: MAINTENANT });
  assert.ok(r.ok && r.valeur.validationRetiree);
  assert.equal(db.tables.crm_contacts[0].valide_le, null);
});
await test("I161 : client refuse par le parcours mais reste « valide » (ecriture en panne) : jamais annonce comme fait", () => {
  const src = lire("lib/conformite/parcours/serveur.ts");
  const corps = src.slice(src.indexOf("export async function enregistrerDecisionParcours"));
  assert.match(corps, /if \(!\(await retirerValidationApresRefus\(svc, lu\.contact, maintenant\)\)\) return \{ ok: false, erreur: "ecriture" \};/);
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).admin_parcours.erreurs.ecriture, l);
});
await test("I161 : retrait de la validation en panne, la fonction commune repond faux", async () => {
  const { retirerValidationApresRefus } = await import("../lib/crm/kyc4-serveur");
  semer();
  Object.assign(db.tables.crm_contacts[0], { valide_le: "2026-12-01T08:00:00Z" });
  const c = { id: String(db.tables.crm_contacts[0].id), valide_le: "2026-12-01T08:00:00Z" };
  refuser = (t, m) => t === "crm_contacts" && m === "PATCH";
  assert.equal(await retirerValidationApresRefus(svc, c, MAINTENANT), false);
  refuser = null;
  assert.equal(await retirerValidationApresRefus(svc, c, MAINTENANT), true);
  assert.equal(db.tables.crm_contacts[0].valide_le, null);
});
await test("I161 : vrai refus depuis le parcours, dossier complet : retrait en panne dit, un second essai termine", async () => {
  const { MOTIFS_REFUS } = await import("../lib/crm/kyc4-listes");
  const { SIGNAUX } = await import("../lib/conformite/listes");
  semer();
  const identite = { nom_naissance: "Exemple", prenoms: ["Cliente"], date_naissance: "1980-05-04", ville_naissance: "Exempleville", pays_naissance: "LU", nationalites: ["LU"], piece_type: "passeport", piece_numero: "PX1", piece_pays: "LU", piece_expiration: "2031-01-01", secteur: "salarie_prive" };
  Object.assign(db.tables.crm_contacts[0], {
    valide_le: "2026-12-01T08:00:00Z",
    ...sceller("crm_contacts", { fiche_complete: JSON.stringify(identite), adresse_rue: "1 rue Exemple", adresse_code_postal: "L-3450", adresse_ville: "Dudelange", adresse_pays: "LU" }),
  });
  Object.assign(db.tables.kyc_dossiers[0], {
    mode_rencontre: "en_personne", pour_autrui: false, piece_vue_original_le: "2026-12-20", compte_recoit_au_nom: true, ppe_controle_fait: true, niveau_risque: "faible", niveau_risque_mode: "auto",
    ...Object.fromEntries(SIGNAUX.map((s) => [s.colonne, false])),
  });
  db.tables.kyc_pieces.push({ id: U(502), dossier_id: DOSSIER, type_piece: "titre_propriete", statut: "recue", date_reception: "2026-12-02", fichier_chemin: `${REF}/piece/b.enc` });
  db.tables.kyc_filtrages = ["sanctions_ue", "sanctions_onu", "presse_defavorable"].map((source, i) => ({ id: U(701 + i), dossier_id: DOSSIER, contact_id: U(401), source, resultat: "aucune_correspondance", fait_le: "2026-12-27T08:00:00Z", version_liste: "2026-12-27" }));
  const p = await S.chargerParcours(svc, QUI, REF, MAINTENANT);
  assert.ok(p.ok, JSON.stringify(p));
  assert.deepEqual(p.vue.manquesDecision, [], "le dossier d'essai doit etre complet");
  const refuserClient = () => S.enregistrerDecisionParcours(svc, QUI, { reference: REF, decision: "refuser", validePar: "responsable", motif: MOTIFS_REFUS[0] }, MAINTENANT);
  refuser = (t, m) => t === "crm_contacts" && m === "PATCH";
  assert.deepEqual(await refuserClient(), { ok: false, erreur: "ecriture" });
  assert.equal(db.tables.crm_contacts[0].valide_le, "2026-12-01T08:00:00Z");
  refuser = null;
  assert.deepEqual(await refuserClient(), { ok: true });
  assert.equal(db.tables.crm_contacts[0].valide_le, null);
  assert.equal(db.tables.kyc_dossiers[0].decision, "refuser");
});

// ---------------------------------------------------------------------------
await test("I170 : details de l'affaire illisibles, l'affaire n'est pas rendue comme complete", async () => {
  semer();
  refuser = (t, m, u) => t === "crm_affaires" && m === "GET" && !!u.searchParams.get("select")?.includes("compromis_etat");
  assert.deepEqual(await Do.chargerAffaire(svc, U(301)), { ok: false, erreur: "lecture" });
  refuser = null;
  assert.ok((await Do.chargerAffaire(svc, U(301))).ok);
});
await test("I170 : piece ou document signe illisible : 503 « lecture », pas 404 « introuvable »", async () => {
  const piece = await import("../app/api/admin/conformite/pieces/[id]/route");
  const signe = await import("../app/api/admin/conformite/documents-signes/[id]/route");
  const demander = async (route: { GET: (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response> }, id: string) => {
    const r = await route.GET(new Request("http://localhost/x"), { params: Promise.resolve({ id }) });
    return [r.status, ((await r.json()) as { erreur: string }).erreur];
  };
  semer();
  assert.deepEqual(await demander(piece, U(99)), [404, "introuvable"]);
  assert.deepEqual(await demander(signe, U(99)), [404, "introuvable"]);
  enPanne("kyc_pieces");
  assert.deepEqual(await demander(piece, U(501)), [503, "lecture"]);
  enPanne("conformite_documents_signes");
  assert.deepEqual(await demander(signe, U(99)), [503, "lecture"]);
});
await test("IA21 : le parcours dit aussi la limite de 4 Mo avant l'envoi (piece et preuve PPE)", () => {
  const src = lire("app/admin/conformite/parcours/_components/QuestionView.tsx");
  for (const [champ, action] of [["fichier", "deposerDocumentAction(form)"], ["preuve", "enregistrerPpeAction(form)"]]) {
    const garde = src.indexOf(`fichierTropGros(form.get("${champ}"))`);
    assert.ok(garde > 0 && garde < src.indexOf(action, garde), champ);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
