// Audit du 28 dec. 2026, lot 1 : accord des contacts et fusion des fiches.
// IA29 et G5 (accord), G3, F7 et F11 (refus et inscription), I156 (fusion),
// I153 et I154 (jamais a anonymiser par erreur), I163, I176 et I177 (pannes).
// Fausse base : aucun reseau, personnes inventees.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-accord-fusion.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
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
// Comme la base : delai de 30 jours et reference poses a la creation.
db.defauts.crm_fusions = () => ({ fusionne_le: new Date().toISOString(), annulable_jusqu: "2099-01-01T00:00:00Z", annulee_le: null });
db.defauts.crm_contacts = () => ({ reference: "C-2026-0900" });
/** Identifiant de la fusion faite, en UUID comme dans la vraie base. */
const idFusion = (): string => (db.tables.crm_fusions[0].id = uuid(900));
const panne = installerPanneLecture();
const { preparerContact, ouvrir, empreinteEmail } = await import("../lib/conformite/chiffrement");
const C = await import("../lib/crm/contacts");
const A = await import("../app/admin/contacts/actions");
const AP = await import("../lib/crm/avant-premiere");
const L = await import("../lib/crm/liste-enrichie");
const { anonymiserContact } = await import("../lib/crm/anonymiser");
const { ligneCriteres } = await import("../lib/crm/recherche-acquereur");
const { valeursDe } = await import("../app/admin/contacts/_components/valeurs");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
const QUI = "autre@domaine-test.lu";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TABLES = ["crm_contacts", "crm_historique", "crm_fusions", "crm_parties", "crm_affaires", "kyc_dossiers", "kyc_pieces", "kyc_beneficiaires", "crm_demandes", "crm_doublons_ecartes", "email_preferences", "email_reglages", "email_envois", "email_envoi_destinataires", "leads", "properties", "crm_recherche_details", "journal_acces_conformite", "security_journal", "effacements"];
const contact = (n: number, plus: Ligne = {}): Ligne => ({
  id: uuid(n), reference: `C-2026-${String(n).padStart(4, "0")}`, cree_le: `2020-01-0${n}T08:00:00Z`, modifie_le: "2020-01-09T08:00:00Z", fusionne_dans: null, roles: ["acheteur"], types_bien: [], communes: [], options_bien: [],
  consentement_offres: null, consentement_le: null, anonymise_le: null, client_mapa: false, fiche_complete: null, reference_apimo: null, reference_externe: null, charge_par: null, prochaine_action: null, prochaine_action_le: null,
  vend_types_bien: [], vend_commune: null, vend_prix: null, adresse_rue: null, adresse_code_postal: null, adresse_ville: null, adresse_pays: null,
  ...preparerContact({ type_contact: "personne_physique", langue: "fr", source: null, nom: `Inventee ${n}`, prenom: "Personne", email: `exemple70${n}@domaine-test.lu`, telephone: null, adresse: null, ...plus }),
});
const poser = (...l: Ligne[]) => {
  for (const t of TABLES) db.tables[t] = [];
  db.missing.clear();
  panne.tables.clear();
  as("admin");
  db.tables.crm_contacts = l;
};
const c = (n: number) => db.tables.crm_contacts.find((x) => x.id === uuid(n))!;
const clair = (n: number) => ouvrir("crm_contacts", c(n)) as Ligne;
const journal = () => db.tables.journal_acces_conformite;
const REF = "C-2026-0001";
const saisie = (plus: Ligne = {}) => ({ type_contact: "personne_physique", nom: "Inventee 1", prenom: "Personne", email: "exemple701@domaine-test.lu", roles: ["acheteur"], langue: "fr", ...plus });
const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg" }).format(new Date());

await test("IA29 : modifier un contact dont l'accord est a demander ne note jamais un non", async () => {
  poser(contact(1));
  assert.equal(valeursDe(C.contactLu(c(1))).consentement_offres, null);
  assert.equal((await A.enregistrerContactAction({ reference: REF, saisie: saisie() })).ok, true);
  assert.equal(c(1).consentement_offres, null);
  poser(contact(1, { consentement_offres: true, consentement_le: "2025-02-03" }));
  assert.equal((await A.enregistrerContactAction({ reference: REF, saisie: saisie() })).ok, true);
  assert.deepEqual([c(1).consentement_offres, c(1).consentement_le], [true, "2025-02-03"]);
  assert.ok(!/type="checkbox"[^>]*consentement_offres/.test(lire("app/admin/contacts/_components/ContactForm.tsx")), "trois choix, plus une case");
});
await test("G5 : un refus ne devient un accord que sur confirmation, et le changement est au journal", async () => {
  for (const v of [true, null]) {
    poser(contact(1, { consentement_offres: false, consentement_le: "2025-02-03" }));
    const r = await A.enregistrerContactAction({ reference: REF, saisie: saisie({ consentement_offres: v, nom: "Exemple 2" }) });
    assert.deepEqual([r.ok, (r as { erreur?: string }).erreur], [false, "accord_a_confirmer"]);
    assert.deepEqual([c(1).consentement_offres, c(1).consentement_le, clair(1).nom], [false, "2025-02-03", "Inventee 1"], "rien ecrit");
  }
  const r = await A.enregistrerContactAction({ reference: REF, accordConfirme: true, saisie: saisie({ consentement_offres: true }) });
  assert.equal(r.ok, true);
  assert.deepEqual([c(1).consentement_offres, c(1).consentement_le], [true, jour]);
  assert.ok(journal().some((l) => l.detail === "consentement:non>oui" && l.cible_reference === REF));
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_contacts;
    assert.ok(m.erreurs.accord_a_confirmer && m.accord_confirme && m.consentement_non_depuis, l);
  }
});
await test("G5 : un non a sa date ; journal en panne, l'accord ne change pas", async () => {
  poser(contact(1, { consentement_offres: true, consentement_le: "2025-02-03" }));
  assert.equal((await A.enregistrerContactAction({ reference: REF, saisie: saisie({ consentement_offres: false }) })).ok, true);
  assert.deepEqual([c(1).consentement_offres, c(1).consentement_le], [false, jour]);
  poser(contact(1));
  db.missing.add("journal_acces_conformite");
  assert.deepEqual(await A.enregistrerContactAction({ reference: REF, saisie: saisie({ consentement_offres: true }) }), { ok: false, erreur: "journal", doublons: undefined });
  assert.equal(c(1).consentement_offres, null);
});
await test("I176 : ancien accord illisible, rien n'est enregistre", async () => {
  poser(contact(1, { consentement_offres: false, consentement_le: "2025-02-03" }));
  panne.tables.add("crm_contacts");
  const r = await C.enregistrerContact(svc, QUI, saisie({ consentement_offres: true }) as never, { reference: REF });
  assert.deepEqual(r, { ok: false, erreur: "lecture" });
  assert.equal(c(1).consentement_offres, false);
});
await test("G3, F7 : une fiche creee pour une adresse desinscrite nait en refus", async () => {
  for (const pref of [{ email: "exemple709@domaine-test.lu" }, { email: null, email_empreinte: empreinteEmail("exemple709@domaine-test.lu") }]) {
    poser();
    db.tables.email_preferences = [{ ...pref, token: null, topics: [], unsubscribed_all: true }];
    const r = await C.enregistrerContact(svc, QUI, saisie({ email: "Exemple709@domaine-test.lu", consentement_offres: true }) as never);
    assert.ok(r.ok);
    assert.deepEqual([db.tables.crm_contacts[0].consentement_offres, db.tables.crm_contacts[0].consentement_le], [false, jour]);
  }
  poser();
  panne.tables.add("email_preferences");
  assert.deepEqual(await C.enregistrerContact(svc, QUI, saisie({ consentement_offres: true }) as never), { ok: false, erreur: "lecture" }, "refus illisible : pas d'accord note");
  assert.equal(db.tables.crm_contacts.length, 0);
});
await test("G3 : la reprise des demandes note aussi le refus", async () => {
  poser();
  db.tables.email_preferences = [{ email: "exemple709@domaine-test.lu", token: null, topics: [], unsubscribed_all: true }];
  const d = { origine_table: "leads", origine_id: uuid(50), le: "2026-01-01T00:00:00Z", nom: "Inventee", prenom: null, telephone: null, email: "exemple709@domaine-test.lu", roles: [], source: "site_internet", texte: null };
  assert.ok((await C.executerReprise(svc, QUI, [d as never])).ok);
  assert.equal(db.tables.crm_contacts[0].consentement_offres, false);
});
await test("F11 : l'accord d'une inscription vient de la date du serveur, jamais du texte du visiteur", async () => {
  const { adminLuPlaces } = await import("../lib/admin/property-location");
  const p = adminLuPlaces()[0];
  const message = `${ligneCriteres({ projet: "achat", types: ["maison"], lieux: [{ name: p.name, commune: p.commune }], budget: 900000, chambres: 3, delai: "annee" } as never)}\n[AVANT_PREMIERE] accord donné le 2020-01-01T10:00:00.000Z`;
  for (const [le, source, attendu] of [[null, "waitlist-home", [null, null]], ["2026-12-01T23:30:00.000Z", "waitlist-home", [true, "2026-12-02"]], ["2026-12-01T23:30:00.000Z", "autre", [null, null]]] as const) {
    poser();
    db.tables.leads = [{ id: uuid(60), type: "waitlist", source, email: "exemple708@domaine-test.lu", first_name: "Personne", last_name: "Inventee", lang: "fr", message, rgpd_consent_at: le }];
    const r = await AP.contactDepuisInscription(svc, QUI, uuid(60));
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual([db.tables.crm_contacts[0].consentement_offres ?? null, db.tables.crm_contacts[0].consentement_le ?? null], [...attendu]);
  }
  db.tables.email_preferences = [{ email: null, email_empreinte: empreinteEmail("exemple708@domaine-test.lu"), token: null, topics: [], unsubscribed_all: true }];
  assert.deepEqual(await AP.contactDepuisInscription(svc, QUI, uuid(60)), { ok: false, erreur: "desinscrit" });
  assert.ok(!("reporterRefus" in AP), "une seule regle, lib/email/refus.ts");
});

const LIB = { titre: "Fusion avec la fiche", ...Object.fromEntries(C.CHAMPS_FUSION.map((x) => [x, x])) } as never;
const FICHE_B = JSON.stringify({ profession: "metier-b", nationalites: ["LU"], piece_numero: "PIECE-B" });
const riche = () => contact(2, { adresse: "1, rue B, L-1111 Ville-B", adresse_rue: "1, rue B", adresse_code_postal: "L-1111", adresse_ville: "Ville-B", adresse_pays: "LU", fiche_complete: FICHE_B, vend_types_bien: ["maison"], vend_commune: "Mamer", vend_prix: 500000, prochaine_action: "action-b", prochaine_action_le: "2027-01-01T10:00:00Z", charge_par: "Julien Brebion", reference_externe: "EXT-B" });
const tousB = Object.fromEntries(C.CHAMPS_FUSION.map((x) => [x, "b"])) as never;
await test("I156 : choisir la fiche B reprend tout, l'adresse entiere comprise", async () => {
  poser(contact(1), riche());
  const r = await C.fusionner(svc, QUI, REF, "C-2026-0002", tousB, LIB);
  assert.ok(r.ok, JSON.stringify(r));
  const g = clair(1);
  assert.deepEqual([g.adresse_rue, g.adresse_code_postal, g.adresse_ville, g.adresse_pays], ["1, rue B", "L-1111", "Ville-B", "LU"]);
  assert.deepEqual([g.vend_types_bien, g.vend_commune, g.vend_prix, g.prochaine_action, g.charge_par, g.reference_externe], [["maison"], "Mamer", 500000, "action-b", "Julien Brebion", "EXT-B"]);
  assert.equal(C.contactLu(c(1)).fiche.profession, "metier-b");
});
await test("I156 : garder la fiche A complete ses vides et note le reste dans l'historique", async () => {
  poser(contact(1, { fiche_complete: JSON.stringify({ profession: "metier-a" }), charge_par: "Frédéric Mannis" }), riche());
  const r = await C.fusionner(svc, QUI, REF, "C-2026-0002", {}, LIB);
  assert.ok(r.ok);
  const f = C.contactLu(c(1)).fiche;
  assert.deepEqual([f.profession, f.piece_numero, f.nationalites], ["metier-a", "PIECE-B", ["LU"]]);
  assert.equal(c(1).reference_externe, "EXT-B");
  const h = (ouvrir("crm_historique", db.tables.crm_historique.find((x) => x.type_echange === "fusion")!) as Ligne).texte as string;
  for (const v of ["metier-b", "1, rue B", "Mamer", "action-b", "Julien Brebion"]) assert.ok(h.includes(v), v);
});
await test("I156, G3 : un refus gagne toujours dans une fusion", async () => {
  for (const [ga, gb, ch] of [[true, false, "a"], [false, true, "b"], [null, false, "a"]] as const) {
    poser(contact(1, { consentement_offres: ga, consentement_le: "2025-01-01" }), contact(2, { consentement_offres: gb, consentement_le: "2025-01-02" }));
    assert.ok((await C.fusionner(svc, QUI, REF, "C-2026-0002", { consentement: ch }, LIB)).ok);
    assert.deepEqual([c(1).consentement_offres, c(1).consentement_le], [false, ga === false ? "2025-01-01" : "2025-01-02"]);
  }
});
await test("I155 : 1 200 lignes d'historique suivent la fusion et reviennent a l'annulation", async () => {
  poser(contact(1), contact(2));
  db.tables.crm_historique = Array.from({ length: 1200 }, (_, n) => ({ id: uuid(1000 + n), contact_id: uuid(2), le: "2026-01-01T00:00:00Z", type_echange: "note", texte: null }));
  const r = await C.fusionner(svc, QUI, REF, "C-2026-0002", {}, LIB);
  assert.ok(r.ok);
  assert.equal(db.tables.crm_historique.filter((h) => h.contact_id === uuid(2)).length, 0);
  assert.ok((await C.annulerFusion(svc, QUI, idFusion(), { confirmee: true, titre: "Annulation" })).ok);
  assert.equal(db.tables.crm_historique.filter((h) => h.contact_id === uuid(2)).length, 1200);
});
await test("I156 : une fiche modifiee depuis la fusion demande une confirmation, et garde une trace", async () => {
  poser(contact(1), contact(2));
  const r = await C.fusionner(svc, QUI, REF, "C-2026-0002", {}, LIB);
  assert.ok(r.ok);
  Object.assign(c(1), preparerContact({ telephone: "+352691000077" }), { modifie_le: new Date(Date.now() + 3_600_000).toISOString() });
  assert.deepEqual(await C.annulerFusion(svc, QUI, idFusion()), { ok: false, erreur: "fusion_modifiee" });
  assert.equal(c(2).fusionne_dans, uuid(1), "rien n'a bouge");
  assert.ok((await C.annulerFusion(svc, QUI, idFusion(), { confirmee: true, titre: "Annulation" })).ok);
  assert.equal(c(1).telephone, null);
  assert.ok(db.tables.crm_historique.some((h) => String((ouvrir("crm_historique", h) as Ligne).texte ?? "").includes("+352691000077")), "la valeur remplacee est dans l'historique");
});
await test("I163, I176 : une lecture en panne est dite sur la fiche, une panne n'est pas « introuvable »", async () => {
  for (const [t, quoi] of [["crm_historique", "historique"], ["crm_parties", "conformite"], ["crm_demandes", "demandes"]]) {
    poser(contact(1));
    panne.tables.add(t);
    const r = await C.ouvrirFiche(svc, QUI, REF);
    assert.ok(r.ok, t);
    assert.deepEqual(r.valeur.nonLus, [quoi]);
  }
  poser(contact(1));
  assert.deepEqual(((await C.ouvrirFiche(svc, QUI, REF)) as { valeur: { nonLus: string[] } }).valeur.nonLus, []);
  panne.tables.add("crm_contacts");
  for (const f of [C.ouvrirFiche(svc, QUI, REF), C.ouvrirPourModifier(svc, QUI, REF), C.marquerFait(svc, QUI, REF), C.ajouterEchange(svc, QUI, REF, "appel", "x")]) assert.deepEqual(await f, { ok: false, erreur: "lecture" });
});
await test("I177 : une fiche abimee est illisible, jamais ouverte vide puis ecrasee", async () => {
  poser(contact(1, { fiche_complete: "{abime" }));
  assert.ok(C.contactLu(c(1)).illisibles.includes("fiche_complete"));
  assert.deepEqual(await C.ouvrirPourModifier(svc, QUI, REF), { ok: false, erreur: "illisible" });
});

const ligneDe = async () => {
  db.tables.email_reglages = [{ id: 1 }];
  const e = await L.chargerContactsEnrichis(svc, [REF]);
  return { e, l: e.lignes[0] };
};
await test("I153 : une panne de lecture bloque l'anonymisation et l'envoi", async () => {
  poser(contact(1));
  assert.equal((await ligneDe()).l.a_anonymiser, true, "temoin : ancien contact sans affaire");
  for (const t of ["crm_parties", "crm_affaires", "kyc_dossiers", "email_envois", "crm_historique", "kyc_beneficiaires"]) {
    poser(contact(1));
    db.tables.crm_parties = [{ id: uuid(70), affaire_id: uuid(71), contact_id: t === "kyc_beneficiaires" ? uuid(9) : uuid(1), role: "vendeur" }];
    panne.tables.add(t);
    const { e, l } = await ligneDe();
    assert.equal(e.incomplet, true, t);
    assert.equal(l.a_anonymiser, false, t);
    assert.equal((await anonymiserContact(svc, QUI, REF, REF)).ok, false, t);
  }
});
await test("I154 : societe representee, representant ou beneficiaire d'une cliente : jamais a anonymiser", async () => {
  poser(contact(1));
  db.tables.crm_parties = [{ id: uuid(70), affaire_id: uuid(71), contact_id: uuid(9), societe_representee_id: uuid(1), role: "mandataire" }];
  assert.equal((await ligneDe()).l.a_anonymiser, false, "societe representee");
  for (const col of ["personne_id", "societe_id"]) {
    poser(contact(1));
    db.tables.kyc_beneficiaires = [{ id: uuid(72), personne_id: null, societe_id: null, [col]: uuid(1) }];
    assert.equal((await ligneDe()).l.a_anonymiser, false, col);
  }
  for (const fiche of [{ representants: [REF] }, { beneficiaires: [{ reference: REF, pourcentage: 50 }] }]) {
    poser(contact(1), contact(3, { type_contact: "societe", fiche_complete: JSON.stringify(fiche) }));
    db.tables.crm_parties = [{ id: uuid(70), affaire_id: uuid(71), contact_id: uuid(3), role: "vendeur" }];
    assert.equal((await ligneDe()).l.a_anonymiser, false, JSON.stringify(fiche));
    assert.equal((await L.chargerListeEnrichie(svc)).lignes.find((x) => x.reference === REF)!.a_anonymiser, false);
  }
});
await test("I2 N1 : demande, suivi, choix et lien KYC d'une fiche absorbee (meme deux fois) comptent pour la fiche gardee", async () => {
  // 3 absorbee par 2, 2 absorbee par 1 : toute la chaine est la meme personne.
  const chaine = () => poser(contact(1), contact(2, { fusionne_dans: uuid(1) }), contact(3, { fusionne_dans: uuid(2) }));
  const partout = async () => [(await ligneDe()).l, (await L.chargerListeEnrichie(svc)).lignes.find((x) => x.reference === REF)!];
  chaine();
  for (const l of await partout()) assert.deepEqual([l.a_anonymiser, l.nb_demandes], [true, 0], "temoin");
  const recent = new Date(Date.now() - 86_400_000).toISOString();
  for (const n of [2, 3]) {
    chaine();
    db.tables.crm_demandes = [{ id: uuid(80), contact_id: uuid(n), recue_le: recent }, { id: uuid(81), contact_id: uuid(1), recue_le: "2020-01-01T00:00:00Z" }];
    for (const l of await partout()) assert.deepEqual([l.a_anonymiser, l.nb_demandes, l.demande?.le], [false, 2, recent], `demande de la fiche ${n}`);
    assert.deepEqual(await anonymiserContact(svc, QUI, REF, REF), { ok: false, erreur: "pas_a_anonymiser" });
    assert.ok(clair(1).email && clair(n).email, "rien n'est efface");
    chaine();
    db.tables.email_envois = [{ id: uuid(82), modele: "suivi-demande" }];
    db.tables.email_envoi_destinataires = [{ envoi_id: uuid(82), contact_id: uuid(n), etat: "envoye", choix_le: recent }];
    for (const l of await partout()) assert.deepEqual([l.suivi_envoye, l.a_anonymiser], [true, false], `suivi et choix de la fiche ${n}`);
    chaine();
    db.tables.kyc_beneficiaires = [{ id: uuid(72), personne_id: uuid(n), societe_id: null }];
    for (const l of await partout()) assert.equal(l.a_anonymiser, false, `beneficiaire, fiche ${n}`);
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
