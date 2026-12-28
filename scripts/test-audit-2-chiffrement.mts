// Audit du 28 dec. 2026, lot 2, A16 : les textes libres de la conformite qui
// peuvent porter un nom (justification du risque, conditions de la decision,
// description d'un incident, objet d'une demande d'autorite) sont chiffres
// dans la base, lus en clair a l'ecran et dans l'export, et une valeur
// illisible n'est jamais montree ni remplacee. Reprise des lignes existantes.
// Fausse base en memoire, donnees inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-chiffrement.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const CLE = randomBytes(32).toString("base64");
const test = async (nom: string, fn: () => void | Promise<void>) => {
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = CLE;
const db = installFakeSupabase({});
const { ouvrir, sceller } = await import("../lib/conformite/chiffrement");
const { SIGNAUX } = await import("../lib/conformite/listes");
const D = await import("../lib/conformite/ecrans/dossier");
const P = await import("../lib/conformite/parcours/serveur");
const X = await import("../lib/conformite/export-aed");
const E = await import("../app/admin/conformite/espace-actions");
const Registre = (await import("../app/admin/conformite/registres/[registre]/page")).default as unknown as (p: { params: Promise<{ registre: string }> }) => Promise<unknown>;
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const ID = "00000000-0000-4000-8000-000000000001";
const QUI = "agent@domaine-test.lu";
const TEXTE = "Client Exemple connu depuis dix ans, revenus réguliers";
const signaux = (v: boolean | null) => Object.fromEntries(SIGNAUX.map((s) => [s.colonne, v]));
const semer = (plus: Ligne = {}) => {
  db.tables.kyc_dossiers = [{ id: ID, reference: "KYC-2026-0001", partie_id: "p1", niveau_risque: null, niveau_risque_mode: null, justification_risque: null, conditions_decision: null, valide_le: null, ...signaux(null), ...plus }];
  db.tables.crm_parties = [{ id: "p1", role: "acquereur", affaire_id: "a1", contact_id: "c1", societe_representee_id: null }];
  db.tables.crm_contacts = [{ id: "c1", reference: "C-2026-0001", type_contact: "personne" }];
  db.tables.crm_affaires = [{ id: "a1", type_affaire: "vente", prix: 750000 }];
};
const ligne = () => db.tables.kyc_dossiers[0];
const clair = (champ: string) => (ouvrir("kyc_dossiers" as never, ligne()) as Ligne)[champ];
const chiffre = (v: unknown, quoi: string) => assert.match(String(v), /^f1:/, `${quoi} en clair dans la base`);
/** Colonnes d'un registre telles que l'ecran les recoit. */
const ecran = async (registre: string) => {
  const e = (await Registre({ params: Promise.resolve({ registre }) })) as { props: { children: { props: { lignes: Ligne[]; illisible?: boolean } }[] } };
  return e.props.children[1].props;
};

await test("dossier : justification et conditions chiffrees, relues en clair", async () => {
  semer(signaux(false));
  assert.deepEqual(await D.enregistrerRisque(svc, QUI, { dossierId: ID, niveau: "moyen", justification: TEXTE }), { ok: true });
  chiffre(ligne().justification_risque, "justification");
  assert.equal(clair("justification_risque"), TEXTE);
  assert.deepEqual(await D.enregistrerDecision(svc, QUI, { dossierId: ID, decision: "sous_conditions", validePar: "responsable", conditions: "Virement de Client Exemple" }), { ok: true });
  chiffre(ligne().conditions_decision, "conditions");
  assert.equal(clair("conditions_decision"), "Virement de Client Exemple");
});

await test("parcours : niveau choisi a la main chiffre ; un signal a Oui puis a Non le retablit mot pour mot", async () => {
  semer(signaux(false));
  assert.deepEqual(await P.enregistrerRisqueManuel(svc, QUI, { dossierId: ID, niveau: "moyen", justification: TEXTE }), { ok: true });
  chiffre(ligne().justification_risque, "justification");
  const cle = SIGNAUX[0].colonne;
  assert.equal((await P.enregistrerSignaux(svc, QUI, { dossierId: ID, signaux: { [cle]: true } })).ok, true);
  chiffre(ligne().justification_risque, "justification calculee");
  assert.equal(ligne().niveau_risque, "eleve");
  assert.ok(String(clair("justification_risque")).endsWith(TEXTE), "niveau d'origine perdu");
  assert.equal((await P.enregistrerSignaux(svc, QUI, { dossierId: ID, signaux: { [cle]: false } })).ok, true);
  assert.deepEqual([ligne().niveau_risque, ligne().niveau_risque_mode, clair("justification_risque")], ["moyen", "manuel", TEXTE]);
});

await test("ancienne justification en clair : toujours lue, et chiffree a la prochaine ecriture", async () => {
  semer({ ...signaux(false), niveau_risque: "moyen", niveau_risque_mode: "manuel", justification_risque: TEXTE });
  assert.equal((await P.enregistrerSignaux(svc, QUI, { dossierId: ID, signaux: { [SIGNAUX[0].colonne]: true } })).ok, true);
  chiffre(ligne().justification_risque, "justification");
  assert.ok(String(clair("justification_risque")).endsWith(TEXTE));
});

await test("justification illisible : refus, jamais remplacee ; cle absente : rien n'est ecrit", async () => {
  semer({ ...signaux(false), niveau_risque: "moyen", niveau_risque_mode: "manuel", justification_risque: "f1:illisible" });
  assert.deepEqual(await P.enregistrerSignaux(svc, QUI, { dossierId: ID, signaux: { [SIGNAUX[0].colonne]: true } }), { ok: false, erreur: "cle_absente" });
  assert.equal(ligne().justification_risque, "f1:illisible");
  semer(signaux(false));
  delete process.env.FIELD_ENCRYPTION_KEY;
  assert.deepEqual(await D.enregistrerRisque(svc, QUI, { dossierId: ID, niveau: "moyen", justification: TEXTE }), { ok: false, erreur: "cle_absente" });
  assert.deepEqual(await P.enregistrerRisqueManuel(svc, QUI, { dossierId: ID, niveau: "moyen", justification: TEXTE }), { ok: false, erreur: "cle_absente" });
  assert.equal(ligne().justification_risque, null);
  assert.equal((db.tables.journal_acces_conformite ?? []).length, 0, "ligne au journal pour une ecriture refusee");
});

await test("decision du parcours : conditions scellees avant toute ecriture", () => {
  const src = readFileSync("lib/conformite/parcours/serveur.ts", "utf8");
  const corps = src.slice(src.indexOf("export async function enregistrerDecisionParcours"));
  const i = corps.indexOf('sceller("kyc_dossiers"');
  assert.ok(i > 0 && i < corps.indexOf("await journaliser("), "conditions non scellees avant le journal");
});

await test("registres : incident et demande d'autorite chiffres, lus en clair a l'ecran", async () => {
  assert.deepEqual(await E.ajouterLigneRegistreAction("incidents-donnees", { decouvert_le: "2026-12-01", description: TEXTE, gravite: "faible" }), { ok: true });
  assert.deepEqual(await E.ajouterLigneRegistreAction("demandes-autorites", { recue_le: "2026-12-01", autorite: "aed", objet: TEXTE }), { ok: true });
  chiffre(db.tables.registre_incidents_donnees[0].description, "incident");
  chiffre(db.tables.registre_demandes_autorites[0].objet, "demande");
  assert.equal((await ecran("incidents-donnees")).lignes[0].description, TEXTE);
  assert.equal((await ecran("demandes-autorites")).lignes[0].objet, TEXTE);
  // Ancienne ligne en clair : toujours lisible. Illisible : annoncee, jamais le texte chiffre.
  db.tables.registre_incidents_donnees = [{ id: "i1", decouvert_le: "2026-12-01", description: TEXTE, gravite: "faible" }];
  assert.equal((await ecran("incidents-donnees")).lignes[0].description, TEXTE);
  db.tables.registre_incidents_donnees[0].description = "f1:illisible";
  const e = await ecran("incidents-donnees");
  assert.equal(e.lignes[0].description, null);
  assert.equal(e.illisible, true);
});

await test("registres : cle absente, rien n'est ecrit et l'ecran a un message", async () => {
  delete process.env.FIELD_ENCRYPTION_KEY;
  assert.deepEqual(await E.ajouterLigneRegistreAction("incidents-donnees", { decouvert_le: "2026-12-01", description: TEXTE, gravite: "faible" }), { ok: false, raison: "cle_absente" });
  assert.equal((db.tables.registre_incidents_donnees ?? []).length, 0);
  // Un registre sans texte personnel ne depend pas de la cle.
  assert.deepEqual(await E.ajouterLigneRegistreAction("veille", { date_veille: "2026-12-01", source: "AED", texte_reference: "Circulaire" }), { ok: true });
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(`messages/${l}.json`, "utf8")) as { admin_conformite: { registres: { erreurs: Record<string, string> } } };
    assert.ok((m.admin_conformite.registres.erreurs.cle_absente ?? "").length > 10, l);
  }
});

await test("export AED : textes en clair dans le fichier ; un texte illisible refuse l'export au lieu de laisser une case vide", async () => {
  semer();
  await D.enregistrerRisque(svc, QUI, { dossierId: ID, niveau: "moyen", justification: TEXTE });
  await E.ajouterLigneRegistreAction("incidents-donnees", { decouvert_le: "2026-12-01", description: TEXTE, gravite: "faible" });
  await E.ajouterLigneRegistreAction("demandes-autorites", { recue_le: "2026-12-01", autorite: "aed", objet: TEXTE });
  for (const t of ["kyc_filtrages", "kyc_beneficiaires", "registre_formations", "registre_controles_internes", "registre_veille", "registre_reprise_dossiers"]) db.tables[t] ??= [];
  const d = await X.chargerDonneesExport(svc);
  assert.deepEqual([d?.dossiers[0].justification_risque, d?.incidents[0].description, d?.demandes[0].objet], [TEXTE, TEXTE, TEXTE]);
  db.tables.registre_incidents_donnees[0].description = "f1:illisible";
  assert.equal(await X.chargerDonneesExport(svc), null);
});

await test("reprise des lignes existantes : essai sans ecriture, application, relance sans effet, aucune valeur affichee", async () => {
  const { principal } = (await import("./chiffrer-existant-kyc" + ".mts")) as { principal: (a: string[], env: Ligne, s: { info: (l: string) => void; erreur: (l: string) => void }, o?: { taillePage?: number }) => Promise<number> };
  const env = { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: randomBytes(24).toString("hex"), FIELD_ENCRYPTION_KEY: CLE };
  const sorties: string[] = [];
  const s = { info: (l: string) => void sorties.push(l), erreur: (l: string) => void sorties.push(l) };
  semer({ justification_risque: TEXTE, conditions_decision: TEXTE });
  db.tables.kyc_dossiers.push({ id: "00000000-0000-4000-8000-000000000002", reference: "KYC-2026-0002", justification_risque: TEXTE, conditions_decision: null });
  db.tables.registre_incidents_donnees = [{ id: "i1", description: TEXTE }];
  db.tables.registre_demandes_autorites = [{ id: "d1", objet: TEXTE }];
  // Valeur deja chiffree par le site : sans elle, la reprise s'arrete (controle neutre N1).
  db.tables.crm_historique = [{ id: "h1", ...sceller("crm_historique", { texte: TEXTE }) }];
  assert.equal(await principal([], env, s, { taillePage: 1 }), 0);
  assert.equal(ligne().justification_risque, TEXTE, "l'essai a ecrit");
  assert.equal(await principal(["--appliquer"], env, s, { taillePage: 1 }), 0);
  for (const l of db.tables.kyc_dossiers) chiffre(l.justification_risque, "reprise");
  assert.equal(clair("conditions_decision"), TEXTE);
  assert.equal(db.tables.kyc_dossiers[1].conditions_decision, null);
  chiffre(db.tables.registre_incidents_donnees[0].description, "incident");
  chiffre(db.tables.registre_demandes_autorites[0].objet, "demande");
  const avant = JSON.stringify(db.tables);
  assert.equal(await principal(["--appliquer"], env, s), 0);
  assert.equal(JSON.stringify(db.tables), avant, "la relance a change une ligne");
  assert.ok(!sorties.some((l) => l.includes("Exemple") || /f1:/.test(l)), "valeur affichee");
  // Base coupee : le script le dit, sans code 0.
  assert.equal(await principal([], { ...env, FIELD_ENCRYPTION_KEY: "" }, s), 1);
});

await test("SQL 82 : les quatre champs proteges, refus si du clair reste, en transaction", () => {
  const sql = readFileSync("supabase/manual/82_chiffrement_textes_kyc.sql", "utf8");
  for (const c of ["justification_risque", "conditions_decision", "'description'", "'objet'"]) assert.ok(sql.includes(c), c);
  assert.match(sql, /RAISE EXCEPTION/);
  assert.match(sql, /^BEGIN;[\s\S]*^COMMIT;/m);
  assert.match(sql, /to_regclass/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
