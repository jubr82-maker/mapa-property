// Audit du 28 dec. 2026, lot 2 : sanctions.
//   - I197 : un nom que le site ne sait pas lire (cyrillique, arabe, chinois,
//     lettre inconnue, vide, initiales seules) n'est JAMAIS « aucune
//     correspondance » : ni a la recherche, ni sur la fiche du contact, ni
//     dans le dossier KYC, ni a la validation, ni au recontrole de la nuit ;
//   - I198 : le recontrole des clients valides non fini reprend le lendemain.
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-sanctions.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const { sceller } = await import("../lib/conformite/chiffrement");
const { rechercherNom } = await import("../lib/conformite/sanctions/recherche");
const { filtrerPersonne } = await import("../lib/conformite/sanctions/filtrer");
const K = await import("../lib/crm/controles");
const R = await import("../lib/crm/controles-regles");
const D = await import("../lib/conformite/ecrans/dossier");
const P = await import("../lib/conformite/sanctions/planification");
const { verifierNomAction } = await import("../app/admin/conformite/espace-actions");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const QUI = "exemple154@domaine-test.lu";
const MAINTENANT = new Date("2026-12-28T06:00:00Z");
const ENTREES = [
  { identifiant_source: "T.1", nom_principal: "Ivan Fiktivov", noms_normalises: ["FIKTIVOV IVAN"], dates_naissance: [], nationalites: [], type_entree: "personne" as const },
  { identifiant_source: "T.2", nom_principal: "Exempla Trading", noms_normalises: ["EXEMPLA TRADING"], dates_naissance: [], nationalites: [], type_entree: "entite" as const },
];
const ILLISIBLES = ["Иван Фиктивов", "إيفان مثال", "王小明", "Ιβάν Παράδειγμα", "Ivan Фиктивов", "Ivan Fiktivəv", "", "   ", "I. F.", "- '"];
const LISIBLES = ["Client Exemple", "Đorđe Čović", "Łucja Żółć", "Gülşen Ğ. Ünlü", "Zoë O’Brien-Åström", "José Ñandú", "ʻOkina Exemple", "3M Exemple"];

await test("I197 : un nom non lisible est a examiner, avec sa raison ; les noms latins accentues restent compares", () => {
  for (const n of ILLISIBLES) {
    const r = rechercherNom(n, ENTREES) as { resultat: string; raison?: string };
    assert.equal(r.resultat, "a_examiner", n);
    assert.equal(r.raison, "nom_non_lisible", n);
  }
  for (const n of LISIBLES) assert.equal(rechercherNom(n, ENTREES).resultat, "aucune_correspondance", n);
  assert.equal(rechercherNom("Ivan Fiktivov", ENTREES).correspondances.length, 1);
});

const ID = (n: number) => `00000000-0000-4000-8000-00000000070${n}`;
const REF = (n: number) => `C-2026-070${n}`;
const fiche = (nom: string, prenom: string) => JSON.stringify({ nom_naissance: nom, prenoms: [prenom], date_naissance: "1984-03-14", ville_naissance: "Mamer", pays_naissance: "LU", nationalites: ["LU"], profession: "Architecte", piece_type: "passeport", piece_numero: "PX1", piece_pays: "LU", piece_expiration: "2031-01-01", ppe_reponse: "non" });
const contact = (n: number, nom: string, prenom: string, plus: Ligne = {}): Ligne => ({
  id: ID(n), reference: REF(n), cree_le: "2026-01-01T08:00:00Z", type_contact: "personne_physique", langue: "fr", roles: ["vendeur"], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, valide_le: null,
  ...sceller("crm_contacts", { nom, prenom, telephone: `+352 000 000 70${n}`, email: null, adresse_rue: "1 rue de l'Exemple", adresse_code_postal: "L-8210", adresse_ville: "Mamer", adresse_pays: "LU", fiche_complete: fiche(nom, prenom) }),
  ...plus,
});
const semer = (contacts: Ligne[]) => {
  panne.tables.clear();
  Object.assign(db.tables, {
    crm_contacts: contacts, crm_historique: [], crm_controles: [], crm_sanctions_revues: [], crm_controles_manuels: [], crm_validations: [], journal_acces_conformite: [], security_journal: [], cron_runs: [],
    conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85 }],
    sanctions_listes: [{ id: "l-ue", liste: "ue", version: "v1", telecharge_le: "2026-12-28T05:00:00Z", active: true }, { id: "l-onu", liste: "onu", version: "v1", telecharge_le: "2026-12-28T05:00:00Z", active: true }],
    sanctions_entrees: ["l-ue", "l-onu"].flatMap((liste_id) => ENTREES.map((e, i) => ({ id: `${liste_id}-${i}`, liste_id, ...e }))),
    crm_parties: [{ id: "00000000-0000-4000-8000-000000000711", contact_id: ID(1), affaire_id: "00000000-0000-4000-8000-000000000712", role: "vendeur", societe_representee_id: null, contact: { type_contact: "personne_physique" } }],
    crm_affaires: [], kyc_beneficiaires: [], kyc_filtrages: [], kyc_dossiers: [{ id: "00000000-0000-4000-8000-000000000713", reference: "KYC-2026-0701", partie_id: "00000000-0000-4000-8000-000000000711" }],
  });
};
const ligne = (l: { code: string; etat: string; raison: string }[], code: string) => l.find((x) => x.code === code)!;

await test("I197 : fiche du contact, jamais verte ; client impossible a valider", async () => {
  semer([contact(1, "Фиктивов", "Иван")]);
  await K.enregistrerManuel(svc, QUI, REF(1), { controle: "presse", resultat: "rien_trouve", note: null });
  const r = await K.lancerControles(svc, QUI, REF(1), "bouton", { maintenant: MAINTENANT });
  assert.ok(r.ok, JSON.stringify(r));
  const l = r.valeur.lignes;
  for (const c of ["sanctions_ue", "sanctions_onu"]) assert.deepEqual([ligne(l, c).etat, ligne(l, c).raison], ["a_faire", "nom_non_lisible"], c);
  assert.equal(ligne(l, "sanctions_lu").etat, "a_faire");
  assert.deepEqual(await K.validerClient(svc, QUI, REF(1), "julien_brebion", { maintenant: MAINTENANT }), { ok: false, erreur: "controles_pas_verts" });
});
await test("I197 : dossier KYC, filtrage enregistre « a examiner » et compte comme tel", async () => {
  semer([contact(1, "王", "小明")]);
  const r = await D.lancerFiltrage(svc, QUI, { dossierId: "00000000-0000-4000-8000-000000000713" }, MAINTENANT);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.info?.a_examiner, 2);
  assert.deepEqual(db.tables.kyc_filtrages.map((f) => f.resultat), ["a_examiner", "a_examiner"]);
  db.tables.kyc_filtrages = [];
  const f = await filtrerPersonne(svc, { dossierId: "D1", contactId: ID(1), nom: "王小明" });
  assert.ok(f.every((x) => x.recherche?.resultat === "a_examiner"));
  assert.ok(db.tables.kyc_filtrages.every((x) => x.resultat === "a_examiner"));
});
await test("I197 : « Verifier un nom » dit que le nom n'est pas lisible", async () => {
  semer([]);
  const r = await verifierNomAction("Фиктивов Иван");
  assert.ok(r.ok);
  for (const l of r.listes as { resultat: string | null; raison?: string }[]) assert.deepEqual([l.resultat, l.raison], ["a_examiner", "nom_non_lisible"]);
  assert.match(lire("app/admin/conformite/_components/VerifierNom.tsx"), /verifier\.nom_non_lisible/);
});
await test("I197 : un nom latin sans rapport reste vert ; une entree confirmee passe avant", async () => {
  semer([contact(1, "Exemple", "Clientine")]);
  const r = await K.lancerControles(svc, QUI, REF(1), "bouton", { maintenant: MAINTENANT });
  assert.ok(r.ok && ligne(r.valeur.lignes, "sanctions_ue").etat === "ok");
  const c = R.ligneSanctions("sanctions_ue", { disponible: true, version: "v", nom_non_lisible: true, correspondances: [{ identifiant: "T.1", score: 1, classement: { decision: "a_examiner" }, revue: "confirme" }] } as never);
  assert.equal(c.etat, "bloquant");
  const f = R.ligneSanctions("sanctions_ue", { disponible: true, version: "v", nom_non_lisible: true, correspondances: [{ identifiant: "T.1", score: 1, classement: { decision: "a_examiner" }, revue: "faux_positif" }] } as never);
  assert.deepEqual([f.etat, f.raison], ["a_faire", "nom_non_lisible"]);
});
await test("I197 : messages ecrits en francais, anglais et allemand", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const c of ["sanctions_ue", "sanctions_onu"]) assert.ok(m.admin_contact_complet.raisons[c].nom_non_lisible?.length > 20, `${l} ${c}`);
    assert.ok(m.admin_conformite.verifier.nom_non_lisible?.length > 20, l);
    assert.ok(m.admin_kyc.details.f_nom_non_lisible?.length > 20, l);
  }
});

const VALIDE = { valide_le: "2026-12-01T08:00:00Z", valide_par: "julien_brebion", dernier_controle_le: "2026-12-01T08:00:00Z", dernier_controle_etat: "ok" };
await test("I197 : recontrole de la nuit, la validation d'un client au nom non lisible est retiree", async () => {
  semer([contact(1, "Фиктивов", "Иван", VALIDE)]);
  const r = await K.recontrolerValides(svc, { maintenant: MAINTENANT });
  assert.equal(r.retraits, 1);
  assert.equal(db.tables.crm_contacts[0].valide_le, null);
});

// ---------------------------------------------------------------------------
// I198 : reprise du recontrole
// ---------------------------------------------------------------------------
const planifier = P as unknown as { recontroleDuMatin?: (svc: unknown, debutMs: number, opts: { maintenant: Date; budgetS?: number; horloge?: () => number }) => Promise<{ etat: string; controles: number; reportes: number; echecs: number }>; detailRecontrole?: (b: unknown) => { ok: boolean; detail: string } };
const valider = (n: number, prenom: string, plus: Ligne = {}) => contact(n, "Exemple", prenom, { ...VALIDE, ...plus });
await test("I198 : liste inchangee mais clients pas encore recontroles sur la version active : le recontrole reprend", async () => {
  semer([valider(1, "Anna"), valider(2, "Berta")]);
  assert.ok(planifier.recontroleDuMatin, "reprise absente");
  const b = await planifier.recontroleDuMatin(svc, 0, { maintenant: MAINTENANT, horloge: () => 1000 });
  assert.deepEqual([b.etat, b.controles, b.reportes, b.echecs], ["fait", 2, 0, 0]);
  // Le lendemain, meme version : rien a refaire.
  const b2 = await planifier.recontroleDuMatin(svc, 0, { maintenant: new Date("2026-12-29T06:00:00Z"), horloge: () => 1000 });
  assert.equal(b2.controles, 0);
  assert.equal(b2.etat, "fait");
});
await test("I198 : plus de temps, rien n'est perdu : reporte, ligne en echec au journal des taches, puis repris", async () => {
  semer([valider(1, "Anna"), valider(2, "Berta")]);
  assert.ok(planifier.recontroleDuMatin && planifier.detailRecontrole, "reprise absente");
  const b = await planifier.recontroleDuMatin(svc, 0, { maintenant: MAINTENANT, horloge: () => 269_000 });
  assert.equal(b.controles, 0);
  assert.equal(b.reportes, 2);
  assert.equal(planifier.detailRecontrole(b).ok, false);
  const b2 = await planifier.recontroleDuMatin(svc, 0, { maintenant: new Date("2026-12-29T06:00:00Z"), horloge: () => 1000 });
  assert.equal(b2.controles, 2);
});
await test("I198 : lecture en panne : jamais « fait », toujours une ligne en echec", async () => {
  assert.ok(planifier.recontroleDuMatin && planifier.detailRecontrole, "reprise absente");
  for (const table of ["crm_contacts", "sanctions_listes", "crm_controles"]) {
    semer([valider(1, "Anna")]);
    panne.tables.add(table);
    const b = await planifier.recontroleDuMatin(svc, 0, { maintenant: MAINTENANT, horloge: () => 1000 });
    assert.equal(planifier.detailRecontrole(b).ok, false, table);
  }
});
await test("I198 : la tache du matin (liste par liste) recontrole apres la derniere liste, avec sa ligne au journal des taches", async () => {
  semer([valider(1, "Anna")]);
  const opts = { maintenant: MAINTENANT, horloge: () => 1000, fetcher: async () => new Response("", { status: 503 }) };
  await P.mettreAJourDansLeBudget(svc, "ue", 0, opts);
  assert.equal(db.tables.cron_runs.length, 0);
  await P.mettreAJourDansLeBudget(svc, "onu", 0, opts);
  assert.deepEqual(db.tables.cron_runs.map((r) => [r.task, r.ok, r.detail]), [["sanctions_recontrole", true, "fait:controles=1,retraits=1,reportes=0,echecs=0"]]);
  // Plus de temps : ligne en echec, visible dans le rapport du jour (sanctions_%).
  await P.mettreAJourDansLeBudget(svc, "onu", 0, { ...opts, horloge: () => 269_000 });
  assert.equal(db.tables.cron_runs[1].ok, false);
});
await test("I198 : panne pendant un controle : la validation n'est pas retiree a tort, l'echec est compte et repris", async () => {
  semer([valider(1, "Anna")]);
  panne.tables.add("sanctions_entrees");
  // Autre version que celle deja en memoire.
  db.tables.sanctions_listes[0].id = "l-ue-2";
  const r = await K.recontrolerValides(svc, { maintenant: MAINTENANT });
  assert.deepEqual([r.echecs, r.retraits], [1, 0]);
  assert.ok(db.tables.crm_contacts[0].valide_le);
});

await test("I158 : « non » sur la fiche mais « oui » dans un dossier : la reponse la plus prudente compte", async () => {
  for (const [dossiers, etat] of [[["oui_famille"], "a_faire"], [["non", "oui_lui_meme"], "a_faire"], [["non"], "ok"], [["sans_reponse"], "ok"]] as const) {
    semer([contact(1, "Exemple", "Clientine")]);
    const partie = db.tables.crm_parties[0];
    db.tables.crm_parties = dossiers.map((_, i) => ({ ...partie, id: ID(i + 3) }));
    db.tables.kyc_dossiers = dossiers.map((ppe_reponse, i) => ({ id: ID(i + 5), reference: `KYC-2026-070${i + 5}`, partie_id: ID(i + 3), ppe_reponse }));
    const r = await K.lancerControles(svc, QUI, REF(1), "bouton", { maintenant: MAINTENANT });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(ligne(r.valeur.lignes, "ppe").etat, etat, dossiers.join());
  }
});
await test("I160 : meme nom et date qui concorde : la nationalite seule n'ecarte jamais", () => {
  const c = (date_naissance: string | null, dates_naissance: string[]) => R.classerCorrespondance({ date_naissance, nationalites: ["LU"] }, { dates_naissance, nationalites: ["IR"] }).decision;
  assert.equal(c("1961-02-03", ["1961-02-03"]), "a_examiner");
  assert.equal(c("1961-02-03", ["1961"]), "a_examiner", "annee seule");
  assert.equal(c("1961-02-03", ["vers 1961"]), "a_examiner", "date illisible");
  assert.equal(c(null, ["1961-02-03"]), "date_manquante", "date du client a demander d'abord");
  assert.equal(c("1961-02-03", ["1975-01-01"]), "faux_positif", "date differente");
  assert.equal(c("1961-02-03", []), "faux_positif", "aucune date dans la liste");
});
await test("I157 : decisions illisibles : le controle s'arrete, « C'est lui » reste", async () => {
  semer([contact(1, "Fiktivov", "Ivan")]);
  db.tables.crm_sanctions_revues = [{ contact_id: ID(1), liste: "ue", identifiant_source: "T.1", decision: "confirme", automatique: false, empreinte_entree: null }];
  panne.tables.add("crm_sanctions_revues");
  assert.deepEqual(await K.lancerControles(svc, QUI, REF(1), "bouton", { maintenant: MAINTENANT }), { ok: false, erreur: "lecture" });
  assert.deepEqual(db.tables.crm_sanctions_revues.map((x) => x.decision), ["confirme"]);
});
await test("I159 : personne modifiee, sa societe validee est revue meme au-dela de 500 societes", async () => {
  const societe = (i: number, plus: Ligne = {}): Ligne => ({ ...contact(1, "Exemple SA", ""), id: `s${i}`, reference: `C-2025-${String(i).padStart(4, "0")}`, type_contact: "societe", ...VALIDE, fiche_complete: null, ...plus });
  const liee = sceller("crm_contacts", { fiche_complete: JSON.stringify({ representants: [REF(1)] }) });
  semer([contact(1, "Exemple", "Clientine", { empreinte_controle: "h1:ancienne" }), ...Array.from({ length: 501 }, (_, i) => societe(i + 1)), societe(502, liee)]);
  const r = await K.apresModification(svc, QUI, REF(1));
  assert.equal(db.tables.crm_contacts.at(-1)!.valide_le, null, JSON.stringify(r));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
