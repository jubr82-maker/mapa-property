// Audit du 28 dec. 2026, lot 2 : une lecture en panne n'est jamais lue comme
// « rien » dans la conformite (signature, affaire, doublons, espace AED,
// listes, export, signalement). Fausse base en memoire, personnes inventees,
// aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-lectures.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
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
const panne = installerPanneLecture();
const { sceller, preparerContact } = await import("../lib/conformite/chiffrement");
const Do = await import("../lib/conformite/donnees");
const { changerStatutAffaireAction } = await import("../app/admin/conformite/actions");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");
void ADMIN;

const U = (n: number) => `00000000-0000-4000-8000-000000000${String(n).padStart(3, "0")}`;
const AFFAIRE = U(1);
const contact = (n: number, nom: string): Ligne => ({ id: U(10 + n), reference: `C-2026-000${n}`, type_contact: "personne_physique", langue: "fr", ...sceller("crm_contacts", { nom, prenom: "Client" }) });
const partie = (n: number, role: string): Ligne => ({
  id: U(20 + n), affaire_id: AFFAIRE, role, avec_pret: null, contact: contact(n, `Exemple ${n}`), societe: null,
  kyc_dossiers: [{
    id: U(30 + n), reference: `KYC-2026-000${n}`, decision: "accepter", valide_le: new Date().toISOString(), niveau_risque: "faible", vr_accord_gerant: false, ppe_controle_fait: true, piece_expiration: null, kyc_pieces: [],
    kyc_filtrages: ["sanctions_ue", "sanctions_onu", "ppe"].map((source) => ({ source, fait_le: new Date().toISOString(), resultat: "aucune_correspondance" })),
  }],
});
const semerAffaire = () => {
  Object.assign(db.tables, {
    crm_affaires: [{ id: AFFAIRE, reference: "A-2026-0001", type_affaire: "vente", prix: 500000, statut: "en_cours", date_compromis_prevue: null, notaire: null, properties: null }],
    crm_parties: [partie(1, "vendeur"), partie(2, "acquereur")], kyc_alertes: [], journal_acces_conformite: [],
    conformite_reglages: [{ id: 1, responsable_email: "responsable@domaine-test.lu", suppleant_email: null }],
  });
};
const signer = () => changerStatutAffaireAction({ affaireId: AFFAIRE, statut: "compromis_signe" });

await test("IA17, C13 : signature possible quand tout est lu ; une ligne au journal, sans nom", async () => {
  semerAffaire();
  assert.deepEqual(await signer(), { ok: true });
  assert.equal(db.tables.crm_affaires[0].statut, "compromis_signe");
  const j = db.tables.journal_acces_conformite;
  assert.equal(j.length, 1);
  assert.deepEqual([j[0].objet, j[0].action, j[0].cible_reference, j[0].detail], ["affaire", "modification", "A-2026-0001", "statut:en_cours>compromis_signe"]);
});
await test("IA17, I167 : alertes, parties, affaire ou journal en panne, la signature est refusee", async () => {
  for (const t of ["kyc_alertes", "crm_parties", "crm_affaires"]) {
    semerAffaire();
    panne.tables.clear();
    panne.tables.add(t);
    const r = await signer();
    assert.deepEqual(r, { ok: false, raison: "echec" }, t);
    assert.equal(db.tables.crm_affaires[0].statut, "en_cours", t);
  }
  panne.tables.clear();
  semerAffaire();
  db.missing.add("journal_acces_conformite");
  const r = await signer();
  db.missing.clear();
  assert.deepEqual(r, { ok: false, raison: "journal" });
  assert.equal(db.tables.crm_affaires[0].statut, "en_cours");
});
await test("C11 : affaire absente, jamais « enregistre »", async () => {
  semerAffaire();
  assert.deepEqual(await changerStatutAffaireAction({ affaireId: U(99), statut: "abandonnee" }), { ok: false, raison: "introuvable" });
});
await test("I165 : alertes illisibles, comptees comme ouvertes pour le responsable ; inconnues pour les autres", async () => {
  semerAffaire();
  assert.equal(await Do.alerteOuverteSurAffaire(svc, "responsable@domaine-test.lu", AFFAIRE), false);
  panne.tables.add("kyc_alertes");
  assert.equal(await Do.alerteOuverteSurAffaire(svc, "responsable@domaine-test.lu", AFFAIRE), true);
  assert.equal(await Do.alerteOuverteSurAffaire(svc, "autre@domaine-test.lu", AFFAIRE), undefined);
});
await test("I164, I155 : doublon trouve au-dela de 1 000 contacts ; doublons illisibles, rien n'est cree", async () => {
  const tel = "+352 621 000 099";
  db.tables.crm_contacts = Array.from({ length: 1005 }, (_, i) => ({ id: `x${i}`, reference: `C-2025-${String(i + 1).padStart(4, "0")}`, nom: null, prenom: null, empreinte_telephone: null, empreinte_email: null }));
  Object.assign(db.tables.crm_contacts[1004], preparerContact({ telephone: tel }));
  const saisie = { type_contact: "personne_physique" as const, nom: "Exemple", telephone: tel };
  // La base rend 1 000 lignes au plus par lecture.
  const suite = globalThis.fetch;
  globalThis.fetch = ((i: RequestInfo | URL, o?: RequestInit) => {
    const u = new URL(String(i instanceof Request ? i.url : i));
    if (Number(u.searchParams.get("limit")) > 1000) u.searchParams.set("limit", "1000");
    return suite(u, o);
  }) as typeof fetch;
  try {
    assert.deepEqual(await Do.creerContact(svc, saisie), { ok: false, erreur: "doublon:C-2025-1005" });
  } finally {
    globalThis.fetch = suite;
  }
  panne.tables.add("crm_contacts");
  assert.deepEqual(await Do.creerContact(svc, saisie), { ok: false, erreur: "lecture" });
  assert.equal(db.tables.crm_contacts.length, 1005);
});

// --- IA18 : espace conformite, une panne n'est jamais « pret » ni « 0 » -------
const Espace = (await import("../app/admin/conformite/page")).default;
type Props = import("../app/admin/conformite/_components/EspaceView").EspaceProps;
const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const semerEspace = () => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  Object.assign(db.tables, {
    conformite_reglages: [{ id: 1, responsable_nom: "Gérant Test", suppleant_email: "suppleant@domaine-test.lu", nomination_signee_le: jour(-10), goaml_acces_le: jour(-10), politique_approuvee_le: jour(-10), evaluation_risques_le: jour(-10) }],
    sanctions_listes: ["ue", "onu"].map((liste) => ({ id: liste, liste, version: "v", telecharge_le: new Date().toISOString(), nb_entrees: 5, active: true })),
    registre_formations: [{ id: "f", date_formation: jour(-5) }],
    registre_controles_internes: [{ id: "c", date_controle: jour(-5) }],
  });
};
const props = async (): Promise<Props> => {
  const e = (await Espace()) as unknown as { props: { children: { props: Props }[] } };
  return e.props.children[1].props;
};
await test("IA18 : tout est lu et a jour, 9 points sur 9", async () => {
  semerEspace();
  const p = await props();
  assert.deepEqual(p.bilan, { prets: 9, total: 9, urgent: null });
  assert.equal(p.illisibles?.length, 0);
});
await test("IA18 : chaque lecture en panne rend ses points « lecture impossible », jamais prets", async () => {
  const attendus: Record<string, string[]> = {
    conformite_reglages: ["nomination", "politique", "evaluation", "goaml"],
    kyc_dossiers: ["dossiers", "filtrage"],
    kyc_filtrages: ["filtrage"],
    crm_affaires: ["societes"],
    crm_parties: ["societes"],
    kyc_beneficiaires: ["societes"],
    registre_formations: ["registres"],
    registre_controles_internes: ["registres"],
    sanctions_listes: ["listes"],
  };
  for (const [table, cles] of Object.entries(attendus)) {
    semerEspace();
    panne.tables.clear();
    panne.tables.add(table);
    const p = await props();
    assert.deepEqual(p.points.filter((x) => x.statut === "illisible").map((x) => x.cle), cles, table);
    assert.ok(p.points.every((x) => x.statut !== "illisible" || x.etat !== "pret"), table);
    assert.equal(p.bilan.prets, 9 - cles.length, table);
    assert.ok((p.illisibles?.length ?? 0) > 0, `${table} : aucun bandeau`);
  }
});
await test("IA18 : chiffres, registres, echeances, documents, actes et veille en panne, jamais « 0 » ni « aucun »", async () => {
  const lire = async (t: string) => {
    semerEspace();
    panne.tables.clear();
    panne.tables.add(t);
    return props();
  };
  for (const t of ["crm_affaires", "crm_parties", "kyc_dossiers", "kyc_alertes"]) assert.equal((await lire(t)).chiffres, null, t);
  assert.equal((await lire("registre_incidents_donnees")).registres.find((r) => r.cle === "incidents")?.statut, "illisible");
  assert.equal((await lire("registre_reprise_dossiers")).registres.find((r) => r.cle === "reprise")?.statut, "illisible");
  const d = await lire("kyc_dossiers");
  for (const c of ["revues", "pieces", "conservation"]) assert.equal(d.echeances.find((e) => e.cle === c)?.statut, "illisible", c);
  assert.equal(d.controles, null);
  assert.equal((await lire("registre_formations")).echeances.find((e) => e.cle === "formation")?.statut, "illisible");
  assert.ok((await lire("conformite_reglages")).documents.filter((x) => ["d07", "d08", "d02", "d03"].includes(x.cle)).every((x) => x.statut === "illisible"));
  assert.equal((await lire("crm_affaires")).actes, null);
  assert.equal((await lire("registre_veille")).veille, null);
});
await test("IA18 : plus de 1 000 dossiers, tous comptes (la base rend 1 000 lignes au plus)", async () => {
  semerEspace();
  const { PARTIES_DOSSIER } = await import("../lib/conformite/listes");
  db.tables.kyc_dossiers = Array.from({ length: 1003 }, (_, i) => ({ id: `d${String(i).padStart(5, "0")}`, crm_parties: null, ...Object.fromEntries(PARTIES_DOSSIER.map((x) => [x.colonne, "a_faire"])) }));
  const suite = globalThis.fetch;
  globalThis.fetch = ((i: RequestInfo | URL, o?: RequestInit) => {
    const u = new URL(String(i instanceof Request ? i.url : i));
    if (!u.searchParams.has("limit") || Number(u.searchParams.get("limit")) > 1000) u.searchParams.set("limit", "1000");
    return suite(u, o);
  }) as typeof fetch;
  try {
    const p = await props();
    assert.equal(p.points.find((x) => x.cle === "dossiers")?.n, 1003);
  } finally {
    globalThis.fetch = suite;
  }
});
await test("IA18 : modele 08 prerempli refuse si les chiffres ou les reglages sont illisibles", async () => {
  const { GET } = await import("../app/api/admin/conformite/modeles/[cle]/route");
  const demander = () => GET(new Request("https://exemple.test/x?format=docx"), { params: Promise.resolve({ cle: "evaluation" }) });
  for (const t of ["crm_affaires", "conformite_reglages"]) {
    semerEspace();
    panne.tables.clear();
    panne.tables.add(t);
    assert.equal((await demander()).status, 503, t);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
