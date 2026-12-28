// Copie hors ligne KYC (dec. 2026) : ecriture, empreinte, relecture, refus,
// date notee dans la base, essai, restauration de test, garde-fous.
// Sans reseau, sans vraie base : fausse base en memoire
// (test-helpers/fake-supabase.ts, y compris l'espace de stockage), donnees
// inventees (Client Exemple 1 et 2), cles generees ici, sorties dans $TMPDIR.
// Lancement :
//   env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" TESTS_SANS_RESEAU=1 node --import tsx scripts/test-copie-hors-ligne-kyc.mts
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase, type FakeDb } from "./test-helpers/fake-supabase";
import { sceller } from "../lib/conformite/chiffrement";
import { chiffrerFichier } from "../lib/conformite/fichiers";
import { compter, dechiffrerCopie, empreinteSha256, TABLES_COPIE } from "../lib/conformite/copie-hors-ligne";
import { pathToFileURL } from "node:url";

// Les deux scripts, charges par leur chemin (fichiers .mts).
type SortieScript = { info: (l: string) => void; erreur: (l: string) => void };
type Env = Record<string, string | undefined>;
type Copier = (args: string[], env: Env, sortie: SortieScript, opts?: { racineDepot?: string; maintenant?: () => Date; taillePage?: number }) => Promise<number>;
type Relire = (args: string[], env: Env, sortie: SortieScript) => Promise<number>;
const charger = async <T,>(f: string) => ((await import(pathToFileURL(join(import.meta.dirname, f)).href)) as { principal: T }).principal;
const copier = await charger<Copier>("copie-hors-ligne-kyc.mts");
const relire = await charger<Relire>("relire-copie-kyc.mts");
// Environnement des scripts lances a part : aucune cle reelle.
const envEnfant = (extra: Env = {}) => ({ PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", TMPDIR: process.env.TMPDIR ?? "", TESTS_SANS_RESEAU: "1", ...extra }) as unknown as NodeJS.ProcessEnv;

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

const racine = join(import.meta.dirname, "..");
const base = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "mapa-kyc-hl-"));
const nouveauDossier = (nom: string) => {
  const d = join(base, nom);
  mkdirSync(d, { recursive: true });
  return d;
};

// Cles de test (jamais de vraie cle) : champs, copie, autre copie.
const CLE_CHAMPS = randomBytes(32);
const CLE_COPIE = randomBytes(32).toString("base64");
const AUTRE_CLE = randomBytes(32).toString("base64");

// Valeurs inventees qui ne doivent JAMAIS apparaitre en clair.
const SECRETS = [
  "Client Exemple 1", "Client Exemple 2", "Exemple 1", "Exemple 2", "Exemple 3",
  "+352 000 000 001", "+352 000 000 002", "352000000001", "352000000002",
  "exemple1@domaine-test.lu", "exemple2@domaine-test.lu",
  "EX000001", "EX000002", "1 rue de l'Exemple", "Faits inventes", "passeport factice",
];

// ---------------------------------------------------------------------------
// Donnees inventees
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
const id = () => randomUUID();
const [c1, c2, c3, aff, p1, p2, d1, d2, ctl] = Array.from({ length: 9 }, id);
const chemin = (ref: string, cat: string) => `${ref}/${cat}/${randomUUID()}.enc`;
const cheminPiece1 = chemin("KYC-2026-0001", "piece");
const cheminPiece2 = chemin("KYC-2026-0002", "piece");
const cheminPieceManquante = chemin("KYC-2026-0002", "piece");
const cheminPpe = chemin("KYC-2026-0001", "ppe");
const cheminDoc = `organisation/politique/${randomUUID()}.enc`;
const cheminRbe = `contacts/C-2026-0002/rbe/${randomUUID()}.enc`;

const contact = (i: string, ref: string, n: number, extra: Ligne = {}) =>
  sceller("crm_contacts", {
    id: i, reference: ref, type_contact: "personne_physique",
    nom: `Client Exemple ${n}`, prenom: `Exemple ${n}`, telephone: `+352 000 000 00${n}`, email: `exemple${n}@domaine-test.lu`,
    adresse_rue: "1 rue de l'Exemple", fusionne_dans: null, rbe_fichier_chemin: null, ...extra,
  }, { key: CLE_CHAMPS });

const TABLES: Record<string, Ligne[]> = {
  conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85, traduction_en_validee: false }],
  conformite_compteurs: [{ prefixe: "C", annee: 2026, dernier: 3 }, { prefixe: "KYC", annee: 2026, dernier: 2 }],
  conformite_documents_signes: [{ id: id(), document: "politique", signe_le: "2026-12-01", signataire: "Gerant Exemple", fichier_chemin: cheminDoc, fichier_type: "application/pdf", fichier_octets: 40, depose_par: "exemple93@domaine-test.lu" }],
  sanctions_listes: [{ id: id(), liste: "ue", version: "2026-12-07", nb_entrees: 0, empreinte_sha256: "0".repeat(64), source_url: "http://liste.exemple.test", active: true }],
  crm_contacts: [
    contact(c1, "C-2026-0001", 1),
    contact(c2, "C-2026-0002", 2, { rbe_fichier_chemin: cheminRbe }),
    contact(c3, "C-2026-0003", 3, { nom: "Client Exemple 1", email: "exemple1@domaine-test.lu", fusionne_dans: c1 }),
  ],
  crm_affaires: [sceller("crm_affaires", { id: aff, reference: "A-2026-0001", type_affaire: "vente", prix: 500000, bien_rue: "1 rue de l'Exemple" }, { key: CLE_CHAMPS })],
  crm_parties: [
    { id: p1, affaire_id: aff, contact_id: c1, role: "vendeur" },
    { id: p2, affaire_id: aff, contact_id: c2, role: "acquereur" },
  ],
  kyc_dossiers: [
    sceller("kyc_dossiers", { id: d1, reference: "KYC-2026-0001", partie_id: p1, piece_numero: "EX000001", ppe_controle_fait: true, ppe_preuve_chemin: cheminPpe }, { key: CLE_CHAMPS }),
    sceller("kyc_dossiers", { id: d2, reference: "KYC-2026-0002", partie_id: p2, piece_numero: "EX000002", ppe_controle_fait: false, ppe_preuve_chemin: null }, { key: CLE_CHAMPS }),
  ],
  effacements: [{ empreinte: "h1:exemple", efface_le: "2026-12-02T10:00:00Z" }],
  crm_imports: [],
  crm_historique: [sceller("crm_historique", { id: id(), contact_id: c1, type_echange: "note", texte: "Client Exemple 1 rappele", par: "exemple93@domaine-test.lu" }, { key: CLE_CHAMPS })],
  crm_fusions: [],
  crm_doublons_ecartes: [],
  crm_demandes_valeurs: [],
  crm_demandes: [sceller("crm_demandes", { id: id(), contact_id: c2, source: "apimo", reference_source: "1", message: "Client Exemple 2 cherche", demande: null }, { key: CLE_CHAMPS })],
  kyc_parcours_attentes: [{ id: id(), dossier_id: d1, question: "rencontre", par: "exemple93@domaine-test.lu", levee_le: null }],
  kyc_beneficiaires: [{ id: id(), societe_id: c2, personne_id: c1, pourcentage: 50, type_controle: "propriete" }],
  kyc_pieces: [
    { id: id(), dossier_id: d1, type_piece: "identite", fichier_chemin: cheminPiece1, statut: "recue", date_reception: "2026-12-01" },
    { id: id(), dossier_id: d2, type_piece: "identite", fichier_chemin: cheminPiece2, statut: "recue", date_reception: "2026-12-02" },
    { id: id(), dossier_id: d2, type_piece: "justificatif_domicile", fichier_chemin: cheminPieceManquante, statut: "recue", date_reception: "2026-12-02" },
    { id: id(), dossier_id: d2, type_piece: "origine_fonds", fichier_chemin: null, statut: "manque" },
  ],
  kyc_filtrages: [
    { id: id(), dossier_id: d1, contact_id: c1, source: "ppe", resultat: "aucune_correspondance", preuve_chemin: cheminPpe },
    { id: id(), dossier_id: d2, contact_id: c2, source: "sanctions_ue", resultat: "aucune_correspondance", version_liste: "2026-12-07", preuve_chemin: null },
  ],
  kyc_alertes: [sceller("kyc_alertes", { id: id(), reference: "AL-2026-001", signale_par: "exemple93@domaine-test.lu", dossier_id: d2, faits: "Faits inventes pour le test", decision: "en_analyse", statut: "ouverte" }, { key: CLE_CHAMPS })],
  crm_controles: [{ id: ctl, contact_id: c1, par: "exemple93@domaine-test.lu", declencheur: "bouton", etat: "ok", lignes: [{ code: "sanctions", etat: "ok" }], versions: {} }],
  crm_sanctions_revues: [],
  crm_controles_manuels: [sceller("crm_controles_manuels", { id: id(), contact_id: c2, controle: "presse", resultat: "rien_trouve", note: "Client Exemple 2 rien trouve", par: "exemple93@domaine-test.lu" }, { key: CLE_CHAMPS })],
  crm_validations: [{ id: id(), contact_id: c1, valide_par: "julien_brebion", saisi_par: "exemple93@domaine-test.lu", controle_id: ctl }],
  envois_documents_client: [],
  registre_controles_internes: [],
  registre_demandes_autorites: [{ id: id(), recue_le: "2026-12-03", autorite: "crf", objet: "Demande inventee", references_concernees: ["KYC-2026-0002"] }],
  registre_incidents_donnees: [],
  registre_veille: [{ id: id(), date_veille: "2026-12-07", source: "Journal officiel (exemple)", texte_reference: "Texte invente" }],
  registre_reprise_dossiers: [],
  journal_acces_conformite: Array.from({ length: 5 }, (_, i) => ({ id: i + 1, le: `2026-12-1${i}T10:00:00Z`, qui: "exemple93@domaine-test.lu", objet: "dossier", action: "ouverture", cible_reference: "KYC-2026-0001", cible_id: d1 })),
};
// registre_formations : table absente (SQL pas encore execute), la copie continue.
const ABSENTE = "registre_formations";

const PIECES: Record<string, Buffer> = {
  [cheminPiece1]: chiffrerFichier(Buffer.from("Client Exemple 1 passeport factice"), cheminPiece1, { key: CLE_CHAMPS }),
  [cheminPiece2]: chiffrerFichier(Buffer.from("Client Exemple 2 passeport factice"), cheminPiece2, { key: CLE_CHAMPS }),
  [cheminPpe]: chiffrerFichier(Buffer.from("preuve PPE Client Exemple 1"), cheminPpe, { key: CLE_CHAMPS }),
  [cheminDoc]: chiffrerFichier(Buffer.from("politique signee factice"), cheminDoc, { key: CLE_CHAMPS }),
  [cheminRbe]: chiffrerFichier(Buffer.from("extrait RBE Client Exemple 2"), cheminRbe, { key: CLE_CHAMPS }),
};

function installerBase(): FakeDb {
  const db = installFakeSupabase(TABLES);
  db.missing.add(ABSENTE);
  for (const [c, b] of Object.entries(PIECES)) db.storage[`conformite/${c}`] = Buffer.from(b);
  return db;
}

const envBase = (extra: Record<string, string | undefined> = {}) => ({
  NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
  KYC_OFFLINE_KEY: CLE_COPIE,
  FIELD_ENCRYPTION_KEY: CLE_CHAMPS.toString("base64"),
  ...extra,
});

type Capture = { lignes: string[]; sortie: { info: (l: string) => void; erreur: (l: string) => void } };
const capture = (): Capture => {
  const lignes: string[] = [];
  return { lignes, sortie: { info: (l) => lignes.push(l), erreur: (l) => lignes.push(l) } };
};
const toutesLesSorties: string[] = [];
const garder = (c: Capture) => {
  toutesLesSorties.push(...c.lignes);
  return c.lignes.join("\n");
};
const sansSecret = (texte: string, ou: string) => {
  for (const s of SECRETS) assert.ok(!texte.includes(s), `valeur inventee en clair dans ${ou}`);
};
const DATE = new Date(2026, 11, 15, 9, 0, 0);
// Ordre stable pour comparer : la copie lit dans l'ordre de la cle primaire.
const cleLigne = (l: Ligne) => (l.prefixe !== undefined ? `${l.prefixe}-${l.annee}` : String(l.empreinte ?? l.id));
const trier = (l: Ligne[]) => [...l].sort((a, b) => cleLigne(a).localeCompare(cleLigne(b)));
const attenduTables = Object.fromEntries(TABLES_COPIE.filter(({ table }) => table !== ABSENTE).map(({ table }) => [table, TABLES[table].length]));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
let db = installerBase();
const dossier = nouveauDossier("disque");
let fichier = "";
let sortieCopie = "";

// Une piece introuvable et une table absente : copie ecrite, mais dite
// incomplete (code 1) et pas notee dans la base (audit du 28 dec. 2026, E17).
await test("la copie s'ecrit : fichier date, droits 600, empreinte .sha256 juste ; incomplete : code 1", async () => {
  const c = capture();
  const code = await copier(["--vers", dossier], envBase(), c.sortie, { maintenant: () => DATE, taillePage: 2 });
  sortieCopie = garder(c);
  assert.equal(code, 1, sortieCopie);
  fichier = join(dossier, "mapa-kyc-2026-12-15.hl1");
  assert.ok(existsSync(fichier), "fichier date absent");
  assert.equal(statSync(fichier).mode & 0o777, 0o600);
  const sha = readFileSync(`${fichier}.sha256`, "utf8");
  assert.equal(sha, `${empreinteSha256(readFileSync(fichier))}  mapa-kyc-2026-12-15.hl1\n`);
  assert.deepEqual(readdirSync(dossier).sort(), ["mapa-kyc-2026-12-15.hl1", "mapa-kyc-2026-12-15.hl1.sha256"], "fichier intermediaire laisse");
  assert.ok(readFileSync(fichier).subarray(0, 12).equals(Buffer.from("MAPA-KYC-HL1")), "en-tete de format");
});

await test("empreinte verifiable par shasum -a 256 -c", () => {
  const r = spawnSync("shasum", ["-a", "256", "-c", "mapa-kyc-2026-12-15.hl1.sha256"], { cwd: dossier, encoding: "utf8" });
  assert.ok(!r.error, "shasum ne se lance pas : la verification decrite a Julien n'est pas faite");
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

await test("la copie contient exactement les lignes lues (pages de 2), les pieces et la table absente", () => {
  const archive = dechiffrerCopie(readFileSync(fichier), Buffer.from(CLE_COPIE, "base64"));
  const c = compter(archive);
  assert.deepEqual(c.tables, attenduTables);
  assert.deepEqual(c.tables_absentes, [ABSENTE]);
  assert.equal(c.pieces, 5, "5 pieces uniques (preuve PPE citee deux fois)");
  assert.equal(c.pieces_introuvables, 1);
  for (const p of archive.manifeste.pieces) {
    const i = archive.manifeste.pieces.indexOf(p);
    assert.ok(archive.contenus[i].equals(PIECES[p.chemin]), "piece copiee octet pour octet");
  }
  for (const [t, lignes] of Object.entries(archive.manifeste.tables)) assert.deepEqual(trier(lignes), trier(TABLES[t]), `lignes de ${t} telles que stockees`);
});

await test("la sortie de la copie ne montre que des nombres et le nom du fichier", () => {
  assert.ok(sortieCopie.includes("kyc_dossiers") && sortieCopie.includes(": 2 lignes"));
  assert.ok(sortieCopie.includes("pieces : 5"));
  assert.ok(sortieCopie.includes("pieces introuvables : 1") && sortieCopie.includes("ATTENTION"));
  assert.ok(sortieCopie.includes("mapa-kyc-2026-12-15.hl1"));
  assert.ok(sortieCopie.includes("COPIE INCOMPLETE") && sortieCopie.includes(ABSENTE) && !sortieCopie.includes("Date de la copie notee"));
  sansSecret(sortieCopie, "la sortie de la copie");
  assert.ok(!/f1:|MAPAF1|KYC-2026-|C-2026-/.test(sortieCopie), "aucune valeur ni reference affichee");
});

await test("aucune valeur inventee en clair dans le fichier ecrit, ni dans l'archive dechiffree", () => {
  const brut = readFileSync(fichier);
  const latin = brut.toString("latin1");
  sansSecret(latin, "le fichier ecrit");
  sansSecret(brut.toString("utf8"), "le fichier ecrit");
  const archive = dechiffrerCopie(brut, Buffer.from(CLE_COPIE, "base64"));
  sansSecret(JSON.stringify(archive.manifeste), "l'archive dechiffree (champs restes chiffres)");
  for (const b of archive.contenus) sansSecret(b.toString("latin1"), "une piece");
  assert.ok(String(archive.manifeste.tables.crm_contacts[0].nom).startsWith("f1:"));
});

/** Base complete : la piece manquante et la table absente sont la. */
const completer = () => {
  db.missing.delete(ABSENTE);
  db.storage[`conformite/${cheminPieceManquante}`] = chiffrerFichier(Buffer.from("justificatif factice"), cheminPieceManquante, { key: CLE_CHAMPS });
};
const incompleter = () => {
  db.missing.add(ABSENTE);
  delete db.storage[`conformite/${cheminPieceManquante}`];
};
await test("copie complete : code 0, date notee dans kyc_copies_hors_ligne avec seulement des nombres ; rien pour l'incomplete", async () => {
  assert.equal((db.tables.kyc_copies_hors_ligne ?? []).length, 0, "la copie incomplete ne doit pas etre notee");
  completer();
  const autre = nouveauDossier("disque-complet");
  const cap = capture();
  const code = await copier(["--vers", autre], envBase(), cap.sortie, { maintenant: () => DATE });
  incompleter();
  assert.equal(code, 0, garder(cap));
  assert.ok(cap.lignes.includes("Date de la copie notee dans la base."));
  const complet = join(autre, "mapa-kyc-2026-12-15.hl1");
  const lignes = db.tables.kyc_copies_hors_ligne ?? [];
  assert.equal(lignes.length, 1);
  const l = lignes[0];
  assert.equal(l.faite_le, DATE.toISOString());
  assert.equal(l.taille_octets, statSync(complet).size);
  assert.equal(l.empreinte_sha256, empreinteSha256(readFileSync(complet)));
  const compteurs = l.compteurs as Record<string, unknown>;
  assert.ok(compteurs && typeof compteurs === "object" && !Array.isArray(compteurs));
  for (const v of Object.values(compteurs)) assert.equal(typeof v, "number", "compteur non numerique");
  assert.equal(compteurs.kyc_dossiers, 2);
  assert.equal(compteurs.pieces, 6);
  assert.equal(compteurs.pieces_introuvables, 0);
  assert.deepEqual(Object.keys(l).filter((k) => !["faite_le", "taille_octets", "empreinte_sha256", "compteurs", "id", "created_at"].includes(k)), []);
});

await test("la relecture compte exactement ce qui a ete exporte, sans rien montrer d'autre", async () => {
  const c = capture();
  const code = await relire([fichier], envBase(), c.sortie);
  const s = garder(c);
  assert.equal(code, 0, s);
  assert.ok(s.includes("Empreinte de controle : conforme."));
  for (const [t, n] of Object.entries(attenduTables)) assert.ok(new RegExp(`${t}\\s+: ${n} ligne`).test(s), `compte de ${t}`);
  assert.ok(s.includes("pieces : 5") && s.includes("pieces introuvables : 1"));
  sansSecret(s, "la sortie de la relecture");
});

await test("une mauvaise cle est refusee proprement (code 1, sans trace technique)", async () => {
  const c = capture();
  const code = await relire([fichier], envBase({ KYC_OFFLINE_KEY: AUTRE_CLE }), c.sortie);
  const s = garder(c);
  assert.equal(code, 1);
  assert.ok(s.includes("Cle incorrecte ou copie abimee."));
  assert.ok(!/Error|at |stack|decrypt|auth/i.test(s.replace("Cle incorrecte ou copie abimee.", "")), "trace technique affichee");
});

await test("un fichier modifie d'un octet est refuse (avec et sans .sha256)", async () => {
  const modifie = join(nouveauDossier("modifie"), "mapa-kyc-2026-12-15.hl1");
  copyFileSync(fichier, modifie);
  copyFileSync(`${fichier}.sha256`, `${modifie}.sha256`);
  const b = readFileSync(modifie);
  b[Math.floor(b.length / 2)] ^= 0x01;
  writeFileSync(modifie, b);
  let c = capture();
  assert.equal(await relire([modifie], envBase(), c.sortie), 1);
  assert.ok(garder(c).includes("Cle incorrecte ou copie abimee."));
  // Sans .sha256 : le chiffrement authentifie detecte seul la modification.
  const seul = join(nouveauDossier("modifie-seul"), "copie.hl1");
  writeFileSync(seul, b);
  c = capture();
  assert.equal(await relire([seul], envBase(), c.sortie), 1);
  const s = garder(c);
  assert.ok(s.includes("Cle incorrecte ou copie abimee.") && s.includes("non verifiee"));
  // En-tete modifie : refuse aussi.
  const entete = Buffer.from(readFileSync(fichier));
  entete[3] ^= 0x01;
  writeFileSync(seul, entete);
  c = capture();
  assert.equal(await relire([seul], envBase(), c.sortie), 1);
});

await test("le script de relecture lance seul refuse une mauvaise cle sans trace technique", () => {
  const r = spawnSync(process.execPath, ["--import", "tsx", join(racine, "scripts/relire-copie-kyc.mts"), fichier], {
    cwd: racine, encoding: "utf8", timeout: 60_000,
    env: envEnfant({ KYC_OFFLINE_KEY: AUTRE_CLE }),
  });
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes("Cle incorrecte ou copie abimee."));
  assert.ok(!/\n\s+at |Error:/.test(r.stdout + r.stderr), "trace technique affichee");
  sansSecret(r.stdout + r.stderr, "la sortie du script");
});

await test("--essai compte sans rien ecrire ni noter", async () => {
  const vide = nouveauDossier("essai");
  const avant = (db.tables.kyc_copies_hors_ligne ?? []).length;
  const c = capture();
  const code = await copier(["--vers", vide, "--essai"], envBase(), c.sortie, { maintenant: () => DATE });
  const s = garder(c);
  assert.equal(code, 0, s);
  assert.deepEqual(readdirSync(vide), []);
  assert.equal((db.tables.kyc_copies_hors_ligne ?? []).length, avant);
  assert.ok(s.includes("aucun fichier ecrit") && s.includes("pieces : 5"));
  const c2 = capture();
  assert.equal(await copier(["--essai"], envBase(), c2.sortie, { maintenant: () => DATE }), 0);
  garder(c2);
});

await test("table kyc_copies_hors_ligne absente : une ligne, la copie reste valable, nouveau nom", async () => {
  db.missing.add("kyc_copies_hors_ligne");
  completer();
  const c = capture();
  const code = await copier(["--vers", dossier], envBase(), c.sortie, { maintenant: () => DATE });
  const s = garder(c);
  incompleter();
  db.missing.delete("kyc_copies_hors_ligne");
  assert.equal(code, 0, s);
  assert.ok(s.includes("Date non notee dans la base"));
  assert.ok(existsSync(join(dossier, "mapa-kyc-2026-12-15-2.hl1")), "le premier fichier ne doit pas etre ecrase");
  assert.equal(readFileSync(join(dossier, "mapa-kyc-2026-12-15-2.hl1.sha256"), "utf8").split("  ")[1], "mapa-kyc-2026-12-15-2.hl1\n");
});

await test("refus d'ecrire dans le depot, ou dans tout dossier suivi par git", async () => {
  const avant = readdirSync(join(racine, "docs"));
  let c = capture();
  assert.equal(await copier(["--vers", join(racine, "docs")], envBase(), c.sortie), 1);
  assert.ok(garder(c).includes("depot git"));
  assert.deepEqual(readdirSync(join(racine, "docs")), avant);
  c = capture();
  assert.equal(await copier(["--vers", racine], envBase(), c.sortie), 1);
  garder(c);
  const autreDepot = nouveauDossier("autre-depot");
  mkdirSync(join(autreDepot, ".git"));
  const sous = nouveauDossier("autre-depot/sauvegardes");
  c = capture();
  assert.equal(await copier(["--vers", sous], envBase(), c.sortie), 1);
  assert.ok(garder(c).includes("depot git"));
  assert.deepEqual(readdirSync(sous), []);
});

await test("refus propres : variable manquante, cle mal formee, cle identique, dossier absent", async () => {
  let c = capture();
  assert.equal(await copier(["--vers", dossier], envBase({ SUPABASE_SERVICE_ROLE_KEY: undefined, KYC_OFFLINE_KEY: "" }), c.sortie), 1);
  let s = garder(c);
  assert.ok(s.includes("SUPABASE_SERVICE_ROLE_KEY") && s.includes("KYC_OFFLINE_KEY"));
  const malFormee = "cle-trop-courte-ABCDEFGH";
  c = capture();
  assert.equal(await copier(["--vers", dossier], envBase({ KYC_OFFLINE_KEY: malFormee }), c.sortie), 1);
  s = garder(c);
  assert.ok(s.includes("KYC_OFFLINE_KEY mal formee") && !s.includes("ABCDEFGH"), "la cle ne doit jamais s'afficher");
  c = capture();
  assert.equal(await copier(["--vers", dossier], envBase({ KYC_OFFLINE_KEY: CLE_CHAMPS.toString("base64") }), c.sortie), 1);
  assert.ok(garder(c).includes("cle separee"));
  c = capture();
  assert.equal(await copier(["--vers", join(base, "disque-non-branche")], envBase(), c.sortie), 1);
  assert.ok(garder(c).includes("n'existe pas"));
  c = capture();
  assert.equal(await copier([], envBase(), c.sortie), 2);
  garder(c);
  assert.equal(readdirSync(dossier).length, 4, "aucun fichier de plus");
});

await test("le script de copie lance seul refuse sans le coffre charge", () => {
  const r = spawnSync(process.execPath, ["--import", "tsx", join(racine, "scripts/copie-hors-ligne-kyc.mts"), "--vers", dossier], {
    cwd: racine, encoding: "utf8", timeout: 60_000,
    env: envEnfant(),
  });
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes("Variables manquantes") && !/\n\s+at /.test(r.stderr));
});

await test("refus de restaurer vers une adresse qui n'est pas de test (aucun appel)", async () => {
  const appels = db.externalCalls.length;
  const nb = db.calls.length;
  for (const url of ["https://exemple-projet.supabase.co", "http://localhost.exemple.test", "http://10.0.0.5:54321"]) {
    const c = capture();
    assert.equal(await relire([fichier, "--restaurer-test"], envBase({ NEXT_PUBLIC_SUPABASE_URL: url }), c.sortie), 1, url);
    assert.ok(garder(c).includes("Refus"));
  }
  assert.equal(db.externalCalls.length, appels);
  assert.equal(db.calls.length, nb);
});

const premiereBase = db;
await test("la restauration de test remet les memes lignes et les memes pieces dans une base vide", async () => {
  db = installFakeSupabase({});
  const c = capture();
  const code = await relire([fichier, "--restaurer-test"], envBase(), c.sortie);
  const s = garder(c);
  assert.equal(code, 0, s);
  assert.ok(s.includes("5 pieces"));
  for (const [t, attendu] of Object.entries(TABLES)) {
    const remis = db.tables[t] ?? [];
    assert.equal(remis.length, attendu.length, `nombre de lignes de ${t}`);
    // La fausse base ajoute id et created_at absents : on compare les colonnes d'origine.
    const parCle = new Map(remis.map((r) => [cleLigne(r), r]));
    const projete = attendu.map((a) => Object.fromEntries(Object.keys(a).map((k) => [k, parCle.get(cleLigne(a))?.[k]])));
    assert.deepEqual(projete, attendu, `lignes de ${t}`);
  }
  assert.deepEqual(Object.keys(db.storage).sort(), Object.keys(PIECES).map((p) => `conformite/${p}`).sort());
  for (const [p, b] of Object.entries(PIECES)) assert.ok(db.storage[`conformite/${p}`].equals(b), "piece identique");
  assert.equal(db.tables.crm_contacts.find((r) => r.id === c3)?.fusionne_dans, c1, "reference interne remise apres coup");
  sansSecret(s, "la sortie de la restauration");
});

await test("aucun appel reseau reel pendant tout le test", () => {
  for (const d of [premiereBase, db]) {
    assert.deepEqual(d.blocked, []);
    assert.deepEqual(d.externalCalls, []);
  }
  sansSecret(toutesLesSorties.join("\n"), "l'ensemble des sorties");
});

console.log(`\n${reussis} reussis, ${echecs} echecs`);
process.exit(echecs ? 1 : 0);
