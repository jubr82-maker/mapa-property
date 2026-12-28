// Audit du 28 dec. 2026, lot 1 : affaires.
// C21 (journal avant d'ouvrir un nom), I162 et I176 (pannes dites), IA8, IA7,
// IA6, A33 et IA5 (journal d'abord, pas de doublon), C15 (contact fusionne),
// IA3, IA4, IA12.
// Pages et actions sur la fausse base : aucun reseau, personnes inventees.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-affaires.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const RACINE = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8");
const fichiers = (d: string): string[] => readdirSync(join(RACINE, d)).flatMap((e) => (statSync(join(RACINE, d, e)).isDirectory() ? fichiers(`${d}/${e}`) : [`${d}/${e}`]));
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
const panne = installerPanneLecture();
const { sceller } = await import("../lib/conformite/chiffrement");
const A = await import("../app/admin/affaires/actions");
const { chargerListeAffaires, chargerFicheAffaire } = await import("../lib/crm/affaires");
const { supabaseService } = await import("../lib/supabase-service");
const { default: PageEnvoi } = await import("../app/admin/affaires/[ref]/envoi/page");
const { default: PagePartie } = await import("../app/admin/affaires/[ref]/partie/page");
const { default: PageFiche } = await import("../app/admin/affaires/[ref]/page");
const { default: PageNouvelle } = await import("../app/admin/affaires/nouvelle/page");

const REF = "A-2026-0001";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [AFFAIRE, CONTACT, PARTIE, DOSSIER, PIECE, FUSIONNE] = [1, 2, 3, 4, 5, 6].map(uuid);
const journal = () => db.tables.journal_acces_conformite;
const TABLES = ["crm_affaires", "crm_parties", "crm_contacts", "kyc_dossiers", "kyc_pieces", "kyc_alertes", "properties", "envois_documents_client", "conformite_reglages", "journal_acces_conformite", "security_journal"];
const remettre = () => {
  for (const t of TABLES) db.tables[t] = [];
  db.missing.clear();
  panne.tables.clear();
  as("admin");
  const contact = sceller("crm_contacts", { id: CONTACT, reference: "C-2026-0001", type_contact: "personne_physique", nom: "Inventee", prenom: "Personne", email: "exemple601@domaine-test.lu", langue: "fr", fusionne_dans: null });
  const dossier = { id: DOSSIER, reference: "KYC-2026-0001", partie_id: PARTIE, kyc_pieces: [], kyc_filtrages: [] };
  const partie = { id: PARTIE, affaire_id: AFFAIRE, role: "acquereur", avec_pret: null, contact, societe: null, kyc_dossiers: dossier };
  db.tables.crm_contacts.push(contact, { ...contact, id: FUSIONNE, reference: "C-2026-0002", fusionne_dans: CONTACT });
  db.tables.crm_parties.push(partie);
  db.tables.kyc_dossiers.push(dossier);
  db.tables.crm_affaires.push({ id: AFFAIRE, reference: REF, type_affaire: "vente", prix: 500000, statut: "en_cours", property_id: null, properties: null, cree_le: "2026-12-01T23:30:00Z", date_compromis_prevue: "2026-12-10", compromis_etat: "signe", charge_par: null, date_acte: null, fin_relation: null, crm_parties: [partie] });
  db.tables.kyc_pieces.push({ id: PIECE, dossier_id: DOSSIER, type_piece: "piece_identite", statut: "manque", bloquante: true, demandee_le: null, relance_le: null, dossier: { reference: "KYC-2026-0001", partie: { contact, affaire: { reference: REF } } } });
};
const ouvrir = (page: unknown, sp: Ligne = {}) => (page as (p: unknown) => Promise<unknown>)({ params: Promise.resolve({ ref: REF }), searchParams: Promise.resolve(sp) });
function parcourir(n: unknown, f: (x: { type?: unknown }) => void, vus = new Set<object>()): void {
  if (!n || typeof n !== "object" || vus.has(n)) return;
  vus.add(n);
  f(n as { type?: unknown });
  for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") parcourir(v, f, vus);
}
const composants = async (p: Promise<unknown>): Promise<string[]> => {
  const out: string[] = [];
  const page = await p.catch(() => null);
  if (page === null) return ["introuvable"];
  parcourir(page, (x) => typeof x.type === "function" && out.push((x.type as { name: string }).name));
  return out;
};
const svc = () => supabaseService();

for (const [nom, page, sp, vue] of [["envoi", PageEnvoi, { partie: PARTIE }, "EnvoiView"], ["partie", PagePartie, { q: "inventee" }, "PartieView"]] as const) {
  await test(`C21 (${nom}) : une ligne au journal avant l'ouverture ; journal en panne, aucun nom`, async () => {
    remettre();
    assert.ok((await composants(ouvrir(page, sp))).includes(vue));
    assert.deepEqual(journal().map((l) => [l.objet, l.action, l.cible_reference]), [["affaire", "ouverture", REF]]);
    assert.ok(!/inventee/i.test(JSON.stringify(journal())), "aucune donnee au journal");
    remettre();
    db.missing.add("journal_acces_conformite");
    db.calls.length = 0;
    const c = await composants(ouvrir(page, sp));
    assert.ok(c.includes("FicheMessage") && !c.includes(vue), c.join());
    assert.ok(!db.calls.some((x) => x === "crm_contacts:GET" || x === "crm_parties:GET"), "rien n'est lu");
  });
  await test(`IA8, I176 (${nom}) : une panne n'est pas une page introuvable ; une affaire absente l'est`, async () => {
    for (const t of ["crm_affaires", "crm_parties", ...(nom === "partie" ? ["crm_contacts"] : [])]) {
      remettre();
      panne.tables.add(t);
      assert.ok((await composants(ouvrir(page, sp))).includes("LectureImpossible"), t);
    }
    remettre();
    db.tables.crm_affaires = [];
    assert.deepEqual(await composants(ouvrir(page, sp)), ["introuvable"]);
  });
}
await test("C21 : la liste ne demande ni nom, ni e-mail, ni telephone a la base", async () => {
  remettre();
  const vrai = globalThis.fetch;
  const demandes: string[] = [];
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    demandes.push(decodeURIComponent(String(i instanceof Request ? i.url : i)));
    return vrai(i, init);
  }) as typeof fetch;
  try {
    const r = await chargerListeAffaires(svc(), "autre@domaine-test.lu");
    assert.ok(r.ok && r.lignes.length === 1);
  } finally {
    globalThis.fetch = vrai;
  }
  for (const u of demandes) assert.ok(!/crm_contacts[^(]*\((\*|[^)]*\b(nom|prenom|email|telephone|adresse)\b)|\(\*/.test(u), u.slice(0, 300));
});
await test("C21 : toute page de clients qui ouvre des donnees chiffrees ecrit au journal", () => {
  const DOSSIERS = ["affaires", "contacts", "arcova", "liste-attente", "leads", "mandats", "recherches", "vendeurs"];
  const pages = DOSSIERS.flatMap((d) => fichiers(`app/admin/${d}`)).filter((f) => f.endsWith("page.tsx"));
  assert.ok(pages.length >= 20, String(pages.length));
  const ouvre = /\b(ouvrir\w*|chargerAffaire|chargerFiche\w*|chercherContacts|chargerListeEnrichie|loadSearch\w*|chargerContact\w*)\(/;
  // Ces trois fonctions ecrivent elles-memes au journal avant de dechiffrer : prouve ici, puis acceptees dans les pages.
  for (const [f, nom] of [["lib/crm/contacts.ts", "ouvrirFiche"], ["lib/crm/contacts.ts", "ouvrirPourModifier"], ["lib/crm/kyc4-serveur.ts", "chargerFicheKyc"]]) {
    const corps = lire(f).split(`export async function ${nom}(`)[1]?.split("\n}\n")[0] ?? "";
    const j = corps.indexOf("await journaliser(");
    const l = corps.search(/await lireContact\w*\(/);
    assert.ok(j > 0 && l > j, `${nom} : le journal vient avant la lecture`);
  }
  // chargerFichesEntrees lit les listes publiques de sanctions, pas nos clients.
  const reste = (f: string) => lire(f).replace(/\b(ouvrirFiche|ouvrirPourModifier|chargerFicheKyc|chargerFichesEntrees)\(/g, "journalise(");
  const sans = pages.filter((f) => ouvre.test(reste(f)) && !/journaliser\(|logSensitive\(/.test(lire(f)));
  assert.deepEqual(sans, []);
});
await test("I162 : 1 200 affaires listees ; une panne est dite, jamais une ligne manquante", async () => {
  remettre();
  const modele = db.tables.crm_affaires[0];
  db.tables.crm_affaires = Array.from({ length: 1200 }, (_, n) => ({ ...modele, id: uuid(100 + n), reference: `A-2026-${String(n + 1).padStart(4, "0")}` }));
  const r = await chargerListeAffaires(svc(), "autre@domaine-test.lu");
  assert.ok(r.ok);
  assert.equal(r.lignes.length, 1200);
  assert.deepEqual(r.lignes[0].parties, ["C-2026-0001"]);
  assert.ok(r.lignes[0].points > 0);
  panne.tables.add("crm_affaires");
  assert.deepEqual(await chargerListeAffaires(svc(), "autre@domaine-test.lu"), { ok: false, erreur: "lecture" });
});
await test("I162 : fiche, une piece ou un envoi illisible n'est pas « rien ne manque » ni « pas envoye »", async () => {
  for (const t of ["kyc_pieces", "envois_documents_client", "crm_parties"]) {
    remettre();
    panne.tables.add(t);
    assert.deepEqual(await chargerFicheAffaire(svc(), "autre@domaine-test.lu", REF), { ok: false, erreur: "lecture" }, t);
    assert.ok((await composants(ouvrir(PageFiche))).includes("LectureImpossible"), t);
  }
  remettre();
  assert.ok((await chargerFicheAffaire(svc(), "autre@domaine-test.lu", REF)).ok);
});
await test("I155 : biens illisibles, la page Nouvelle affaire le dit", async () => {
  remettre();
  panne.tables.add("properties");
  assert.ok((await composants(ouvrir(PageNouvelle))).includes("LectureImpossible"));
});
await test("IA7 : un compromis signe n'est pas « prevu » dans la liste", async () => {
  remettre();
  const r = await chargerListeAffaires(svc(), "autre@domaine-test.lu");
  assert.ok(r.ok && r.lignes[0].compromisSigne === true);
  assert.ok(/compromisSigne/.test(lire("app/admin/affaires/_components/ListeView.tsx")));
});
await test("IA6 : dates de Luxembourg, pas en temps universel", async () => {
  const { jour } = await import("../app/admin/affaires/_components/commun");
  assert.equal(jour("2026-12-01T23:30:00Z"), "02/12/2026");
  assert.equal(jour("2026-12-10"), "10/12/2026");
  assert.equal(jour(null), "");
  assert.ok(!/toISOString\(\)\.slice/.test(lire("app/admin/affaires/actions.ts")));
});
await test("A33 : journal en panne, aucune ecriture dans les affaires", async () => {
  const essais: [string, () => Promise<{ ok: boolean }>][] = [
    ["creer", () => A.creerAffaireAction({ type: "vente" })],
    ["partie", () => A.ajouterPartieAction({ affaireId: AFFAIRE, contactId: CONTACT, role: "vendeur" })],
    ["relance", () => A.relancerPieceAction({ pieceId: PIECE })],
    ["controle", () => A.enregistrerControleAction({ affaireId: AFFAIRE, champ: "prix_conforme_marche", valeur: true })],
    ["cloture", () => A.enregistrerClotureAction({ affaireId: AFFAIRE, dateActe: "2026-12-20", finRelation: null })],
    ["details", () => A.enregistrerDetailsAffaireAction({ affaireId: AFFAIRE, prix: "1" })],
  ];
  for (const [nom, f] of essais) {
    remettre();
    db.missing.add("journal_acces_conformite");
    const avant = JSON.stringify(TABLES.map((t) => db.tables[t]));
    const r = (await f()) as { ok: boolean; raison?: string };
    assert.deepEqual([r.ok, r.raison], [false, "journal"], nom);
    assert.equal(JSON.stringify(TABLES.map((t) => db.tables[t])), avant, nom);
    remettre();
    assert.equal((await f()).ok, true, `${nom} : passe quand le journal marche`);
    assert.ok(journal().length >= 1, nom);
  }
  remettre();
  db.tables.kyc_dossiers = [];
  db.missing.add("journal_acces_conformite");
  assert.equal((await A.ouvrirDossierPartieAction({ partieId: PARTIE })).ok, false);
  assert.equal(db.tables.kyc_dossiers.length, 0);
});
await test("A9, E9 (demande du lot 2) : la fin de relation saisie est reportee sur les dossiers de l'affaire, et sur eux seuls", async () => {
  const cloture = (fin: string | null) => A.enregistrerClotureAction({ affaireId: AFFAIRE, dateActe: null, finRelation: fin });
  const dossiers = () => db.tables.kyc_dossiers.map((d) => d.fin_relation ?? null);
  const preparer = () => {
    remettre();
    db.tables.crm_parties.push({ id: uuid(21), affaire_id: AFFAIRE, role: "vendeur" }, { id: uuid(22), affaire_id: uuid(99), role: "vendeur" });
    // Le deuxieme dossier porte deja sa propre date ; le troisieme est celui d'une autre affaire.
    db.tables.kyc_dossiers.push({ id: uuid(31), reference: "KYC-2026-0002", partie_id: uuid(21), fin_relation: "2027-05-01" }, { id: uuid(32), reference: "KYC-2026-0003", partie_id: uuid(22) });
  };
  preparer();
  assert.deepEqual(await cloture("2026-12-20"), { ok: true });
  assert.deepEqual(dossiers(), ["2026-12-20", "2027-05-01", null]);
  assert.equal(db.tables.crm_affaires[0].fin_relation, "2026-12-20");
  assert.ok(journal().some((l) => l.objet === "dossier" && l.cible_reference === "KYC-2026-0001"));
  // Date corrigee, puis retiree : le dossier suit, la date propre au deuxieme reste.
  await cloture("2026-12-22");
  assert.deepEqual(dossiers(), ["2026-12-22", "2027-05-01", null]);
  await cloture(null);
  assert.deepEqual(dossiers(), [null, "2027-05-01", null]);
  // Dossiers illisibles : echec dit, rien n'est ecrit.
  preparer();
  panne.tables.add("kyc_dossiers");
  assert.deepEqual(await cloture("2026-12-20"), { ok: false, raison: "echec" });
  assert.equal(db.tables.crm_affaires[0].fin_relation, null);
});
await test("IA5 : la partie ne peut pas etre ajoutee, l'affaire creee est rendue avec un avertissement, pas un echec", async () => {
  remettre();
  db.missing.add("crm_parties");
  const r = await A.creerAffaireAction({ type: "vente", contact: "C-2026-0001", role: "vendeur" });
  assert.equal(r.ok, true);
  assert.equal((r as { avertissement?: string }).avertissement, "partie");
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_affaires;
    assert.ok(m.nouvelle.avertissement.partie && m.nouvelle.avertissement.adresse && m.erreurs.reseau, l);
  }
});
await test("I176 : un dossier illisible n'est jamais cree une seconde fois", async () => {
  remettre();
  panne.tables.add("kyc_dossiers");
  assert.equal((await A.ouvrirDossierPartieAction({ partieId: PARTIE })).ok, false);
  assert.equal(db.tables.kyc_dossiers.length, 1);
});
await test("C15 : une fiche fusionnee n'entre jamais dans une affaire", async () => {
  remettre();
  assert.deepEqual(await A.ajouterPartieAction({ affaireId: AFFAIRE, contactId: FUSIONNE, role: "vendeur" }), { ok: false, raison: "introuvable" });
  assert.equal(db.tables.crm_parties.length, 1);
});
await test("IA3 : chaque appel d'une action depuis un ecran des affaires prevoit la coupure du reseau", () => {
  for (const f of fichiers("app/admin/affaires/_components").filter((x) => x.endsWith(".tsx"))) {
    const s = lire(f);
    const appels = s.match(/await \w+Action\(|\? await \w+Action\(|: await \w+Action\(/g)?.length ?? 0;
    assert.equal(appels, 0, `${f} : ${appels} appel(s) sans secours`);
  }
});
await test("IA4, IA12 : « Voir » ne change plus la page en cours ; pas de second envoi sans le vouloir", () => {
  assert.ok(!/window\.open\([^)]*"noopener"\)/.test(lire("app/admin/affaires/_components/BienSection.tsx")));
  assert.ok(/disabled=\{enCours \|\| coches\.length === 0\}/.test(lire("app/admin/affaires/_components/EnvoiForm.tsx")));
  assert.ok(/resultat\?\.ok/.test(lire("app/admin/affaires/_components/EnvoiForm.tsx")));
});
await test("G38 : l'apercu montre a l'administrateur est l'e-mail envoye, objet et texte, en fr, en et de", async () => {
  const { chargerAffaire } = await import("../lib/conformite/donnees");
  const { envoyerDocumentsAJulien } = await import("../lib/conformite/mail");
  const objets = new Set<string>();
  for (const langue of ["fr", "en", "de"] as const) {
    remettre();
    const partie = db.tables.crm_parties[0] as { contact: Ligne };
    partie.contact.langue = langue;
    Object.assign(db.tables.crm_affaires[0], { compromis_etat: "prevu", date_compromis_prevue: "2099-01-20", properties: { id: uuid(7), reference: "B-2026-0001", title: null, city: "Dudelange", commune: "Dudelange" } });
    let form: { sujet: string; corps: Record<string, string>; docs: { code: string; fichiers: { nom: string }[] }[] } | undefined;
    parcourir(await ouvrir(PageEnvoi, { partie: PARTIE }), (x) => {
      if (typeof x.type === "function" && x.type.name === "EnvoiView") form = (x as { props: { form: typeof form } }).props.form;
    });
    assert.ok(form, langue);
    assert.equal(Object.keys(form.corps).length, 7, "toutes les combinaisons");
    const a = await chargerAffaire(svc(), AFFAIRE);
    assert.ok(a.ok);
    for (const [cle, corps] of Object.entries(form.corps)) {
      const noms = form.docs.filter((d) => cle.split("+").includes(d.code)).flatMap((d) => d.fichiers.map((f) => f.nom));
      const partis: { subject: string; text?: string; locale?: string }[] = [];
      const envoi = await envoyerDocumentsAJulien(svc(), {
        affaire: a.valeur, partieId: PARTIE, langue: "fr", envoyePar: "autre@domaine-test.lu",
        fichiers: noms.map((nom) => ({ nom, type: "application/pdf" as const, contenu: new Uint8Array([1]) })),
        envoyer: async (m) => (partis.push(m), { ok: true }),
      });
      assert.equal(envoi.ok, true);
      assert.equal(partis[0].locale, langue);
      assert.equal(form.sujet, partis[0].subject, `${langue} ${cle}`);
      assert.equal(corps, partis[0].text, `${langue} ${cle}`);
    }
    objets.add(form.sujet);
  }
  assert.equal(objets.size, 3, "trois langues, trois objets");
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
