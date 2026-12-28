// Import Apimo (15 dec. 2026) : tests de l'import des contacts. Sans
// reseau : faux fichiers fabriques ici (donnees visiblement inventees),
// fausse base en memoire (test-helpers/fake-supabase.ts), faux Next
// (fake-next.ts). Aucun fichier reel n'est lu.
// Lancement : env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" TESTS_SANS_RESEAU=1 node --import tsx scripts/test-import-apimo.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ExcelJS from "exceljs";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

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
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const walk = (dir: string): string[] =>
  !existsSync(join(racine, dir)) ? [] : statSync(join(racine, dir)).isFile() ? [dir] : readdirSync(join(racine, dir)).flatMap((e) => walk(join(dir, e)));
const charger = <T,>(f: string) => import(pathToFileURL(join(racine, f)).href) as Promise<T>;

// ---------------------------------------------------------------------------
// Fausse base : references, numeros de lot et dates posees par la vraie base
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  crm_contacts: [],
  crm_historique: [],
  crm_imports: [],
  crm_doublons_ecartes: [],
  journal_acces_conformite: [],
  security_journal: [],
  properties: [],
  crm_demandes: [],
  crm_demandes_valeurs: [],
  crm_parties: [],
  crm_fusions: [],
  kyc_dossiers: [],
});
db.unique.crm_contacts = "origine_id";
db.unique.crm_demandes = "reference_source";
let numero = 100;
let lots = 0;
let horloge = Date.UTC(2026, 11, 15, 9, 0, 0);
const tic = () => new Date((horloge += 1000)).toISOString();
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  const table = url.pathname.split("/").pop();
  if (methode === "POST" && init?.body && /\/rest\/v1\/(crm_contacts|crm_imports|crm_historique|crm_demandes|crm_demandes_valeurs)$/.test(url.pathname)) {
    const ajout = (r: Ligne): Ligne => {
      if (table === "crm_contacts") {
        const t = tic();
        return { id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: t, modifie_le: t, roles: [], types_bien: [], communes: [], options_bien: [], fusionne_dans: null, consentement_offres: null, ...r };
      }
      if (table === "crm_imports") return { id: randomUUID(), numero: `IMP-2026-${String(++lots).padStart(4, "0")}`, cree_le: tic(), crees: 0, completes: 0, ignores: 0, vides: 0, erreurs: 0, supprimes: 0, gardes: 0, demandes_creees: 0, ...r };
      if (table === "crm_demandes" || table === "crm_demandes_valeurs") return { id: randomUUID(), cree_le: tic(), ...r };
      return { id: randomUUID(), le: tic(), ...r };
    };
    const corps = JSON.parse(String(init.body));
    init = { ...init, body: JSON.stringify(Array.isArray(corps) ? corps.map(ajout) : ajout(corps)) };
  }
  // Declencheur mapa_conformite_modifie_le : chaque modification d'un contact change modifie_le.
  if (methode === "PATCH" && init?.body && table === "crm_contacts") {
    init = { ...init, body: JSON.stringify({ ...JSON.parse(String(init.body)), modifie_le: tic() }) };
  }
  return fetchBase(input, init);
}) as typeof fetch;

as("admin");
const I = await charger<typeof import("../lib/crm/import-apimo")>("lib/crm/import-apimo.ts");
const L = await charger<typeof import("../lib/crm/import-apimo-lignes")>("lib/crm/import-apimo-lignes.ts");
const S = await charger<typeof import("../lib/crm/import-apimo-serveur")>("lib/crm/import-apimo-serveur.ts");
const C = await charger<typeof import("../lib/crm/contacts")>("lib/crm/contacts.ts");
const A = await charger<typeof import("../app/admin/contacts/importer/actions")>("app/admin/contacts/importer/actions.ts");
const { supabaseService } = await charger<typeof import("../lib/supabase-service")>("lib/supabase-service.ts");
const svc = supabaseService();
const QUI = ADMIN.email;
const contacts = () => (db.tables.crm_contacts as Ligne[]).filter((c) => c.reference !== "C-1999-9999");
const parRef = (ref: string) => contacts().find((c) => c.reference === ref)!;

const LIBELLES = {
  titre: "Import Apimo", notes: "Notes", societe: "Société", origine: "Origine dans Apimo", date_creation: "Créé dans Apimo le", surface: "Surface recherchée",
  autre_telephone: "Autre téléphone", communes_inconnues: "Lieux recherchés non reconnus", adresse_non_verifiee: "Adresse à vérifier", type_a_qualifier: "Type Apimo à qualifier",
  telephone_a_verifier: "Numéro à vérifier", champs: { recue_le: "Reçue le", date_naissance: "Date de naissance", civilite: "Civilité" },
};
const OPTS = { paysDefaut: "LU", types: {}, libelles: LIBELLES };

// ---------------------------------------------------------------------------
// Faux fichiers (donnees visiblement inventees)
// ---------------------------------------------------------------------------

// 1. CSV « ; » en Windows-1252, accents, en-tetes Apimo plausibles, adresse en un bloc,
//    telephones avec et sans indicatif, doublon interne, ligne vide, type inconnu.
const CSV_1252 = [
  "Civilité;Prénom;Nom;E-mail;Téléphone;Portable;Adresse;Type;Origine;Commentaire;Date de création;Budget;Type de bien;Communes recherchées;Chambres;Surface",
  "M.;Client;Exemple 1;exemple1@domaine-test.lu;;+352 100 000 001;\"12 rue de l'Exemple, L-3450 Dudelange, Luxembourg\";Acquéreur;Site web;Cherche près de la gare;15/03/2024;300 000 - 450 000 €;Appartement, Maison;Mamer; 3 ;120 m²",
  "Mme;Client;Exemple 2;exemple2@domaine-test.lu;100 000 002;;;Vendeur;Panneau;;2024-01-10;;;;;",
  ";;;;;;;;;;;;;;;",
  "M.;Client;Exemple 3;exemple3@domaine-test.lu;;;;Prospect froid;;;;;;Ville-Test;;",
  "Mme;Client;Exemple 1 bis;exemple1@domaine-test.lu;;;;Acquéreur;;Doublon interne du même e-mail;;;;;;",
  "M.;Client;;;;+352 100 000 009;;Locataire;;;;;;;;",
].join("\r\n");
// Windows-1252 : comme Latin-1 pour les lettres accentuees, « € » en 0x80.
const octets1252 = new Uint8Array([...CSV_1252].map((c) => (c === "€" ? 0x80 : c.charCodeAt(0))));

// 2. CSV « , » en UTF-8 avec BOM : guillemets, virgule et retour a la ligne dans une cellule.
const CSV_UTF8 = [
  "First name,Last name,Email,Phone,Address,Category,Notes,Birth date,Nationality",
  "Client,Exemple 4,exemple4@domaine-test.lu,0600000004,\"1 rue de l'Exemple\n57000 Ville-Test, France\",Buyer,\"Note avec \"\"guillemets\"\", et virgule\",1980-02-29,Française",
  "Client,Exemple 5,exemple5@domaine-test.lu,+33 6 00 00 00 05,,Investor,,29/02/1981,Belge",
].join("\n");
const octetsUtf8 = new Uint8Array(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(CSV_UTF8, "utf8")]));

// 3. XLSX fait avec exceljs : premiere feuille vide, seconde feuille avec les contacts.
async function classeur(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Vide");
  const ws = wb.addWorksheet("Contacts");
  ws.addRow(["ID", "Nom complet", "Mail", "GSM", "Code postal", "Ville", "Pays", "Type de contact", "Date de naissance", "Société"]);
  ws.addRow(["AP-0006", "EXEMPLE Client", "exemple6@domaine-test.lu", "+352 100 000 006", "L-3450", "DUDELANGE", "Luxembourg", "Bailleur", new Date(Date.UTC(1975, 5, 1)), ""]);
  ws.addRow(["AP-0007", "", "exemple7@domaine-test.lu", "", "", "", "", "Propriétaire", "", "Société Exemple 7"]);
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// ---------------------------------------------------------------------------
// 1. Lecture des fichiers
// ---------------------------------------------------------------------------
let t1252 = "vide" as ReturnType<typeof I.lireCsv>;
await test("CSV « ; » en Windows-1252 : encodage, separateur, accents, lignes, colonnes", () => {
  const d = I.decoderTexte(octets1252);
  assert.equal(d.encodage, "windows-1252");
  t1252 = I.lireCsv(octets1252);
  assert.ok(typeof t1252 !== "string");
  assert.equal(t1252.separateur, ";");
  assert.equal(t1252.entetes[0], "Civilité");
  assert.equal(t1252.entetes.length, 16);
  assert.equal(t1252.lignes.length, 6, "lignes de donnees (la vide comprise)");
  assert.deepEqual(t1252.numeros, [2, 3, 4, 5, 6, 7], "numero de ligne du fichier");
  assert.equal(t1252.lignes[0][6], "12 rue de l'Exemple, L-3450 Dudelange, Luxembourg", "guillemets retires, virgules gardees");
});

let tUtf8: ReturnType<typeof I.lireCsv> = "vide";
await test("CSV « , » en UTF-8 avec BOM : BOM retire, guillemets doubles, retour a la ligne dans une cellule", () => {
  tUtf8 = I.lireCsv(octetsUtf8);
  assert.ok(typeof tUtf8 !== "string");
  assert.equal(tUtf8.encodage, "utf-8");
  assert.equal(tUtf8.separateur, ",");
  assert.equal(tUtf8.entetes[0], "First name", "BOM retire");
  assert.equal(tUtf8.lignes.length, 2);
  assert.equal(tUtf8.lignes[0][4], "1 rue de l'Exemple\n57000 Ville-Test, France");
  assert.equal(tUtf8.lignes[0][6], 'Note avec "guillemets", et virgule');
});

let feuilles: Awaited<ReturnType<typeof I.lireClasseur>> = "vide";
await test("XLSX (exceljs) : premiere feuille non vide retenue, dates en AAAA-MM-JJ, choix de la feuille possible", async () => {
  feuilles = await I.lireClasseur(await classeur(), ExcelJS as unknown as Parameters<typeof I.lireClasseur>[1]);
  assert.ok(Array.isArray(feuilles));
  assert.equal(feuilles.length, 1, "la feuille vide est ecartee");
  assert.equal(feuilles[0].nom, "Contacts");
  assert.equal(feuilles[0].lignes[0][8], "1975-06-01");
  assert.equal(I.typeFichier("export.XLSX"), "xlsx");
  assert.equal(I.typeFichier("export.csv"), "csv");
  assert.equal(I.typeFichier("export.pdf"), null);
});

await test("refus : fichier vide, trop grand (10 Mo), format illisible", async () => {
  assert.equal(I.lireCsv(new Uint8Array()), "vide");
  assert.equal(I.lireCsv(new Uint8Array(I.TAILLE_MAX_IMPORT + 1)), "trop_grand");
  assert.equal(await I.lireClasseur(new Uint8Array([1, 2, 3, 4]), ExcelJS as unknown as Parameters<typeof I.lireClasseur>[1]), "format");
});

// ---------------------------------------------------------------------------
// 2. Colonnes
// ---------------------------------------------------------------------------
await test("detection des colonnes : synonymes francais et anglais, accents et majuscules ignores, chaque champ une fois", () => {
  assert.ok(typeof t1252 !== "string" && typeof tUtf8 !== "string" && Array.isArray(feuilles));
  assert.deepEqual(I.associerEntetes(t1252.entetes), [
    "civilite", "prenom", "nom", "email", "telephone", "mobile", "adresse", "type", "origine", "notes", "date_creation", "budget_max", "type_bien", "communes", "chambres", "surface",
  ]);
  assert.deepEqual(I.associerEntetes(tUtf8.entetes), ["prenom", "nom", "email", "telephone", "adresse", "type", "notes", "date_naissance", "nationalite"]);
  assert.deepEqual(I.associerEntetes(feuilles[0].entetes), ["identifiant", "nom_complet", "email", "mobile", "code_postal", "ville", "pays", "type", "date_naissance", "societe"]);
  assert.deepEqual(I.associerEntetes(["Téléphone", "TEL", "Colonne inconnue"]), ["telephone", "mobile", ""], "deuxieme telephone vers mobile, inconnue : SANS destination (jamais « ne pas importer » par defaut)");
  assert.ok(I.associationValide(["nom", "ignorer", "email", "note", "note", ""], 6), "note plusieurs fois, ignorer et sans destination permis");
  assert.ok(!I.associationValide(["nom", "nom"], 2), "un champ une seule fois");
  assert.ok(!I.associationValide(["mot_de_passe"], 1), "liste fermee");
  assert.deepEqual(I.cellulesRemplies(t1252).slice(0, 3), [5, 5, 4]);
});

await test("types Apimo : connus traduits, inconnus montres avec leur nombre (« A qualifier » par defaut)", () => {
  assert.ok(typeof t1252 !== "string");
  const v = I.valeursDeType(I.lignesBrutes(t1252, I.associerEntetes(t1252.entetes)));
  const inconnu = v.find((x) => x.cle === "prospectfroid");
  assert.ok(inconnu && !inconnu.connu && inconnu.propose === "a_qualifier" && inconnu.nombre === 1);
  assert.equal(v[0].cle, "prospectfroid", "inconnues en tete");
  assert.equal(v.find((x) => x.cle === "acquereur")?.nombre, 2);
  assert.equal(I.typeConnu("Propriétaire"), "vendeur");
  assert.equal(I.typeConnu("Tenant"), "locataire");
});

// ---------------------------------------------------------------------------
// 3. Valeurs
// ---------------------------------------------------------------------------
await test("adresse en un bloc decoupee comme le formulaire contact (numero et rue, code postal, ville, pays)", () => {
  assert.deepEqual(L.decouperAdresse("12 rue de l'Exemple, L-3450 Dudelange, Luxembourg"), { rue: "12 rue de l'Exemple", code_postal: "L-3450", ville: "Dudelange", pays: "LU" });
  assert.deepEqual(L.decouperAdresse("1 rue de l'Exemple\n57000 Ville-Test, France"), { rue: "1 rue de l'Exemple", code_postal: "57000", ville: "Ville-Test", pays: "FR" });
  assert.deepEqual(L.decouperAdresse("1 rue de l'Exemple 3450 Dudelange"), { rue: "1 rue de l'Exemple", code_postal: "L-3450", ville: "Dudelange", pays: "LU" });
  assert.deepEqual(L.decouperAdresse("rue de l'Exemple"), { rue: "rue de l'Exemple", code_postal: null, ville: null, pays: null });
  const a = L.adresseDeLigne({ code_postal: "L-3450", ville: "DUDELANGE", pays: "Luxembourg" });
  assert.deepEqual(a, { rue: null, code_postal: "L-3450", ville: "Dudelange", pays: "LU" }, "ville du Luxembourg remise a l'ecriture officielle");
});

await test("telephones : format international, pays par defaut pour les numeros sans indicatif, invalides refuses", () => {
  assert.deepEqual(L.telephoneDe("+352 100 000 001", "LU"), { numero: "+352 100 000 001", pays: "LU" });
  assert.deepEqual(L.telephoneDe("100 000 002", "LU"), { numero: "+352 100 000 002", pays: "LU" });
  assert.deepEqual(L.telephoneDe("0600000004", "FR"), { numero: "+33 600000004", pays: "FR" }, "zero national retire");
  assert.deepEqual(L.telephoneDe("0033 6 00 00 00 05", "LU"), { numero: "+33 6 00 00 00 05", pays: "FR" });
  assert.equal(L.telephoneDe("12", "LU"), null);
  assert.equal(L.telephoneDe("pas un numero", "LU"), null);
});

await test("autres valeurs : dates, civilite, nationalites, budget en fourchette, chambres, types de bien, communes", () => {
  assert.equal(L.dateIso("15/03/1980"), "1980-03-15");
  assert.equal(L.dateIso("29/02/1981"), null, "date impossible");
  assert.equal(L.dateIso("1980-02-29"), "1980-02-29");
  assert.equal(L.dateIso("29281"), "1980-03-01", "jour Excel");
  assert.equal(L.civilite("Mme"), "madame");
  assert.equal(L.civilite("Herr"), "monsieur");
  assert.deepEqual(L.nationalites("Française, Luxembourgeoise").codes, ["FR", "LU"]);
  assert.deepEqual(L.budgetDe("300 000 - 450 000 €"), { min: 300000, max: 450000 });
  assert.deepEqual(L.budgetDe("450k"), { min: null, max: 450000 });
  assert.equal(L.montantDe("1.250.000"), 1250000);
  assert.equal(L.chambresDe(" 3 "), 3);
  assert.deepEqual(L.typesBienDe("Appartement, Maison, Château").codes, ["appartement", "maison"]);
  assert.deepEqual(L.communesDe("Mamer, Ville-Test"), { communes: ["Mamer"], inconnues: ["Ville-Test"] });
  assert.deepEqual(L.couperNomComplet("EXEMPLE Client"), { nom: "EXEMPLE", prenom: "Client" });
});

await test("ligne preparee : recherche remplie (budget, types, communes, chambres), projet deduit, note d'import", () => {
  assert.ok(typeof t1252 !== "string");
  const brutes = I.lignesBrutes(t1252, I.associerEntetes(t1252.entetes));
  const p = L.preparerLigne(brutes[0], OPTS);
  assert.equal(p.etat, "ok");
  const s = p.saisie!;
  assert.equal(s.nom, "Exemple 1");
  assert.equal(s.telephone, "+352 100 000 001");
  assert.deepEqual(s.adresse4, { rue: "12 rue de l'Exemple", code_postal: "L-3450", ville: "Dudelange", pays: "LU" });
  assert.deepEqual(s.roles, ["acheteur"]);
  assert.equal(s.projet, "achat");
  assert.deepEqual(s.types_bien, ["appartement", "maison"]);
  assert.deepEqual(s.communes, ["Mamer"]);
  assert.equal(s.chambres_min, 3);
  assert.deepEqual([s.budget_min, s.budget_max], [300000, 450000]);
  assert.equal(s.source, "import_apimo");
  assert.equal(s.fiche.civilite, "monsieur");
  assert.match(p.note ?? "", /Surface recherchée : 120 m²/, "surface gardee dans la note (pas de champ surface au CRM)");
  assert.match(p.note ?? "", /Créé dans Apimo le : 2024-03-15/);
  assert.equal(L.preparerLigne(brutes[2], OPTS).etat, "vide");
  const inconnu = L.preparerLigne(brutes[3], OPTS);
  assert.ok(inconnu.a_qualifier && !inconnu.saisie!.roles.length, "type inconnu : A qualifier, aucun role");
  const choisi = L.preparerLigne(brutes[3], { ...OPTS, types: { prospectfroid: "investisseur" } });
  assert.deepEqual(choisi.saisie!.roles, ["investisseur"], "type associe par Julien");
  const sansNom = L.preparerLigne(brutes[5], OPTS);
  assert.equal(sansNom.etat, "erreur");
  assert.deepEqual(sansNom.erreurs, [{ champ: "nom", code: "nom_manquant" }]);
});

await test("societe seule : contact de type societe ; personne avec societe : societe dans la note", () => {
  assert.ok(Array.isArray(feuilles));
  const brutes = I.lignesBrutes(feuilles[0], I.associerEntetes(feuilles[0].entetes));
  const p = L.preparerLigne(brutes[1], OPTS);
  assert.equal(p.saisie?.type_contact, "societe");
  assert.equal(p.saisie?.nom, "Société Exemple 7");
  assert.equal(p.identifiant, "AP-0007");
});

// ---------------------------------------------------------------------------
// 4. Base : apercu, import, doublons, rejouabilite, annulation
// ---------------------------------------------------------------------------
const existant = await C.enregistrerContact(svc, QUI, {
  type_contact: "personne_physique", nom: "Exemple 2", prenom: "Client", telephone: null, email: "exemple2@domaine-test.lu", langue: "fr",
  roles: ["vendeur"], communes: [], adresse4: { rue: "1, rue de l'Exemple", code_postal: "L-3450", ville: "Dudelange", pays: "LU" },
});
assert.ok(existant.ok);
const refExistant = existant.ok ? existant.valeur.reference : "";
const avantExistant = structuredClone(parRef(refExistant));

const brutes1252 = typeof t1252 !== "string" ? I.lignesBrutes(t1252, I.associerEntetes(t1252.entetes)) : [];
let lotId = "";

await test("apercu : nouveaux, doublon de la base (meme e-mail), ligne vide, erreur ; empreintes sans valeur", async () => {
  const r = await S.analyserLignes(svc, brutes1252, OPTS);
  assert.ok(r.ok);
  const etats = r.valeur.map((x) => x.etat);
  assert.deepEqual(etats, ["nouveau", "doublon", "vide", "nouveau", "nouveau", "erreur"]);
  assert.equal(r.valeur[1].ref, refExistant);
  // Doublon interne (meme e-mail que la ligne 2) : memes empreintes, reconnu par l'ecran.
  const cles0 = new Set(r.valeur[0].cles.slice(1));
  assert.ok(r.valeur[4].cles.slice(1).some((k) => cles0.has(k)), "doublon interne visible par ses empreintes");
  const texte = JSON.stringify(r.valeur);
  for (const v of ["exemple1@", "Exemple 1", "100 000 001", "Dudelange"]) assert.ok(!texte.includes(v), "aucune valeur dans l'apercu");
  for (const x of r.valeur) for (const k of x.cles) assert.match(k, /^[oeti]:h1:/);
});

await test("import : meme fonction de creation (f1:, h1:, reference C-), origine Import Apimo, consentement a demander", async () => {
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "export-exemple.csv", fichier_type: "csv", lignes_total: brutes1252.length });
  assert.ok(lot.ok);
  lotId = lot.ok ? lot.valeur.id : "";
  const imp = db.tables.crm_imports.find((x) => x.id === lotId)!;
  assert.match(String(imp.fichier_nom), /^f1:/, "nom du fichier chiffre");
  const r = await S.importerLignes(svc, QUI, lotId, brutes1252, { ...OPTS, doublons: "completer" });
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  const b = r.ok ? r.valeur : null;
  assert.equal(b?.crees, 2, "Exemple 1 et Exemple 3");
  assert.equal(b?.completes, 2, "Exemple 2 (base) et doublon interne de Exemple 1");
  assert.equal(b?.vides, 1);
  assert.deepEqual(b?.erreurs, [{ n: 7, champ: "nom", code: "nom_manquant" }]);
  const crees = contacts().filter((c) => c.import_lot_id === lotId);
  assert.equal(crees.length, 2);
  for (const c of crees) {
    assert.match(String(c.reference), /^C-\d{4}-\d{4,}$/);
    for (const k of ["nom", "prenom", "email"]) assert.match(String(c[k]), /^f1:/, k);
    assert.match(String(c.empreinte_email), /^h1:/);
    assert.equal(c.source, "import_apimo");
    assert.equal(c.origine_table, "import_apimo");
    assert.match(String(c.origine_id), /^h1:/);
    assert.ok(String(c.origine_id).length <= 64);
    assert.equal(c.consentement_a_demander, true);
    assert.notEqual(c.consentement_offres, true, "aucun consentement suppose");
    assert.ok(c.importe_le);
  }
  const un = C.contactLu(crees.find((c) => C.contactLu(c).nom === "Exemple 1")!);
  assert.equal(un.telephone, "+352100000001", "format international du formulaire contact");
  assert.deepEqual(un.communes, ["Mamer"]);
  assert.equal(un.adresse4.ville, "Dudelange");
  assert.match(String(un.adresse), /Dudelange/);
  const notes = (db.tables.crm_historique as Ligne[]).filter((h) => h.contact_id === un.id);
  assert.equal(notes.length, 2, "note d'import et note du doublon interne");
  for (const h of notes) assert.match(String(h.texte), /^f1:/, "note chiffree");
});

await test("compléter sans écraser : seuls les champs vides de la fiche existante sont remplis", async () => {
  const apres = parRef(refExistant);
  const lu = C.contactLu(apres);
  assert.equal(lu.nom, "Exemple 2", "nom gardé");
  assert.deepEqual(lu.roles, ["vendeur"], "rôles gardés");
  assert.equal(lu.adresse4.rue, "1, rue de l'Exemple", "adresse gardée");
  assert.equal(lu.telephone, "+352100000002", "téléphone vide rempli");
  assert.match(String(apres.telephone), /^f1:/, "le téléphone ajouté est chiffré en base");
  assert.match(String(apres.empreinte_telephone), /^h1:/, "et retrouvable par son empreinte");
  assert.equal(apres.nom, avantExistant.nom, "valeur chiffrée du nom inchangée");
  assert.equal(apres.import_lot_id ?? null, null, "fiche existante pas rattachée au lot");
});

await test("rejouable : réimporter le même fichier ne crée rien en double", async () => {
  const avant = contacts().length;
  const lot2 = await S.creerLot(svc, QUI, { fichier_nom: "export-exemple.csv", fichier_type: "csv", lignes_total: brutes1252.length });
  assert.ok(lot2.ok);
  const r = await S.importerLignes(svc, QUI, lot2.ok ? lot2.valeur.id : "", brutes1252, { ...OPTS, doublons: "completer" });
  assert.ok(r.ok);
  assert.equal(r.ok ? r.valeur.crees : -1, 0);
  assert.equal(contacts().length, avant);
  const ap = await S.analyserLignes(svc, brutes1252, OPTS);
  assert.ok(ap.ok);
  assert.deepEqual(ap.ok ? ap.valeur.map((x) => x.etat) : [], ["deja", "deja", "vide", "deja", "deja", "erreur"], "fiches completees reconnues aussi");
  assert.equal(r.ok ? r.valeur.completes : -1, 0, "aucune note ajoutee une seconde fois");
  if (lot2.ok) await S.terminerLot(svc, QUI, lot2.valeur.id);
});

await test("XLSX : identifiant Apimo reconnu au second passage ; « Ignorer » ne touche pas les doublons", async () => {
  assert.ok(Array.isArray(feuilles));
  const brutes = I.lignesBrutes(feuilles[0], I.associerEntetes(feuilles[0].entetes));
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "classeur.xlsx", fichier_type: "xlsx", lignes_total: brutes.length });
  assert.ok(lot.ok);
  const id = lot.ok ? lot.valeur.id : "";
  const r = await S.importerLignes(svc, QUI, id, brutes, { ...OPTS, doublons: "ignorer" });
  assert.ok(r.ok);
  assert.equal(r.ok ? r.valeur.crees : 0, 2);
  const six = contacts().map((c) => C.contactLu(c)).find((c) => c.email === "exemple6@domaine-test.lu")!;
  assert.equal(six.fiche.date_naissance, "1975-06-01");
  assert.deepEqual(six.adresse4, { rue: null, code_postal: "L-3450", ville: "Dudelange", pays: "LU" });
  const again = await S.importerLignes(svc, QUI, id, brutes, { ...OPTS, doublons: "ignorer" });
  assert.ok(again.ok && again.valeur.crees === 0 && again.valeur.ignores === 2);
  await S.terminerLot(svc, QUI, id);
});

await test("journal : une ligne de nombres par import, aucun nom ni valeur", async () => {
  const fin = await S.terminerLot(svc, QUI, lotId);
  assert.ok(fin.ok);
  const lignes = (db.tables.journal_acces_conformite as Ligne[]).filter((j) => j.action === "import");
  assert.equal(lignes.length, 3, "une ligne par lot termine");
  const l = lignes.find((j) => j.cible_id === lotId)!;
  assert.match(String(l.detail), /^IMP-2026-\d{4} lignes:6 crees:2 completes:2 ignores:0 vides:1 erreurs:1$/);
  const tout = JSON.stringify(db.tables.journal_acces_conformite) + JSON.stringify(db.tables.crm_imports);
  for (const v of ["Exemple", "exemple1@", "100 000 00","Dudelange", "export-exemple"]) assert.ok(!tout.includes(v), `aucune valeur (${v.length} car.)`);
  const importes = new Set(contacts().filter((c) => c.import_lot_id).map((c) => c.id));
  assert.equal((db.tables.journal_acces_conformite as Ligne[]).filter((j) => j.action === "creation" && importes.has(j.cible_id)).length, 0, "pas de ligne par contact importe");
});

await test("annulation : contacts du lot non modifiés supprimés, modifiés gardés, champs ajoutés retirés, trace gardée", async () => {
  const crees = contacts().filter((c) => c.import_lot_id === lotId);
  // Un des deux contacts est modifie depuis l'import : il est garde.
  const garde = crees[1];
  const modif = await C.definirProchaineAction(svc, QUI, String(garde.reference), "Rappeler", null);
  assert.ok(modif.ok);
  const r = await S.annulerLot(svc, QUI, lotId);
  assert.ok(r.ok, r.ok ? "" : r.erreur);
  assert.deepEqual(r.ok ? [r.valeur.supprimes, r.valeur.gardes] : [], [1, 1]);
  assert.ok(!contacts().some((c) => c.id === crees[0].id), "contact non modifié supprimé");
  assert.ok(contacts().some((c) => c.id === garde.id), "contact modifié gardé");
  assert.ok(!(db.tables.crm_historique as Ligne[]).some((h) => h.contact_id === crees[0].id), "sa note d'import supprimée");
  const ex = C.contactLu(parRef(refExistant));
  assert.equal(ex.telephone, null, "téléphone ajouté retiré de la fiche complétée");
  assert.deepEqual(ex.roles, ["vendeur"], "valeurs d'origine gardées");
  const lot = db.tables.crm_imports.find((x) => x.id === lotId)!;
  assert.equal(lot.statut, "annule");
  assert.ok(lot.annule_le && lot.annule_par);
  assert.ok((db.tables.journal_acces_conformite as Ligne[]).some((j) => j.action === "annulation_import" && j.cible_id === lotId));
  const encore = await S.annulerLot(svc, QUI, lotId);
  assert.deepEqual(encore, { ok: false, erreur: "deja_annule" });
});

await test("liste des imports passés : date, fichier, nombres, sans aucune donnée de contact", async () => {
  const l = await S.listerLots(svc);
  assert.equal(l.length, 3);
  assert.equal(l.find((x) => x.id === lotId)?.fichier_nom, "export-exemple.csv");
  const cles = Object.keys(l[0]).sort();
  assert.deepEqual(cles, ["annule_le", "completes", "cree_le", "crees", "demandes_creees", "erreurs", "fichier_nom", "fichier_type", "gardes", "genre", "id", "ignores", "lignes_total", "numero", "par", "statut", "supprimes", "vides"]);
});

// ---------------------------------------------------------------------------
// 5. Actions serveur et ecran
// ---------------------------------------------------------------------------
await test("actions : admin vérifié en premier ; visiteur et compte sans second facteur refusés sans toucher la base", async () => {
  const src = lire("app/admin/contacts/importer/actions.ts");
  assert.ok(/^"use server";/.test(src));
  const exportees = [...src.matchAll(/export async function (\w+)\s*\([^]*?\{\n/g)];
  assert.equal(exportees.length, 5);
  for (const m of exportees) {
    // Regle 5 : « const admin = await requireAdmin(); if (!admin.ok) return ... » ecrit dans la fonction elle-meme, en premier.
    const corps = src.slice(m.index! + m[0].length);
    assert.match(corps, /^\s*const admin = await requireAdmin\(\);\n\s*if \(!admin\.ok\) return /, m[1]);
  }
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    const r = await Promise.all([
      A.analyserImportAction({ lignes: [], options: { paysDefaut: "LU", types: {} } }),
      A.creerLotAction({ fichier_nom: "x.csv", fichier_type: "csv", lignes_total: 1 }),
      A.importerLotAction({ lot: randomUUID(), lignes: [], options: { paysDefaut: "LU", types: {} }, doublons: "completer" }),
      A.terminerLotAction(randomUUID()),
      A.annulerLotAction(randomUUID()),
    ]);
    for (const x of r) assert.deepEqual(x, { ok: false, erreur: "interdit" }, qui);
    assert.deepEqual(db.calls.filter((c) => /^(crm_|journal_)/.test(c)), [], qui);
  }
  as("admin");
});

await test("actions : entrées refusées (champ hors liste, trop de lignes, pays inconnu, type hors liste)", async () => {
  const opt = { paysDefaut: "LU", types: {} };
  assert.deepEqual(await A.analyserImportAction({ lignes: [{ n: 2, v: { mot_de_passe: "x" } }], options: opt }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.analyserImportAction({ lignes: Array.from({ length: I.TAILLE_LOT_APERCU + 1 }, (_, i) => ({ n: i + 2, v: {} })), options: opt }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.analyserImportAction({ lignes: [], options: { paysDefaut: "ZZ", types: {} } }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await A.analyserImportAction({ lignes: [], options: { paysDefaut: "LU", types: { x: "patron" } } }), { ok: false, erreur: "saisie" });
  const ok = await A.analyserImportAction({ lignes: brutes1252.slice(0, 2), options: opt });
  assert.ok(ok.ok);
});

await test("SQL 57 absent : actions refusées avec « sql57 », page avec le message « Mise à jour de la base à faire »", async () => {
  db.missing.add("crm_imports");
  assert.deepEqual(await A.creerLotAction({ fichier_nom: "x.csv", fichier_type: "csv", lignes_total: 1 }), { ok: false, erreur: "sql57" });
  assert.equal(await S.sql57Present(svc), false);
  db.missing.delete("crm_imports");
  const fr = JSON.parse(lire("messages/fr.json"));
  assert.match(fr.admin_import.etat_sql57, /^Mise à jour de la base à faire/);
  const page = lire("app/admin/contacts/importer/page.tsx");
  assert.ok(page.indexOf("await requireAdminPage()") < page.indexOf("supabaseService()"));
  assert.match(page, /sql57 \? await listerLots/);
  assert.match(lire("app/admin/contacts/importer/ImportView.tsx"), /!sql57 \? <p className="k-band k-band-jaune" role="status"><TexteEntier texte=\{t\("etat_sql57"\)\} \/><\/p>/);
});

await test("aucune valeur dans les erreurs : codes, numéros de ligne et noms de colonne seulement", async () => {
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "erreurs.csv", fichier_type: "csv", lignes_total: 2 });
  assert.ok(lot.ok);
  const r = await S.importerLignes(svc, QUI, lot.ok ? lot.valeur.id : "", [{ n: 2, v: { nom: "Exemple 8", email: "pas-une-adresse" } }, { n: 3, v: { nom: "Exemple 9", telephone: "12" } }], { ...OPTS, doublons: "completer" });
  assert.ok(r.ok);
  assert.deepEqual(r.ok ? r.valeur.erreurs : [], [{ n: 2, champ: "email", code: "email_invalide" }], "numero illisible : jamais une erreur qui ecarte la ligne");
  assert.equal(r.ok ? r.valeur.telephones.a_verifier : -1, 1, "numero illisible : importe « a verifier »");
  const vue = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.ok(!/console\.(log|error|warn)/.test(vue), "rien dans la console du navigateur");
  for (const f of ["lib/crm/import-apimo-serveur.ts", "app/admin/contacts/importer/actions.ts"]) {
    for (const m of lire(f).matchAll(/console\.(?:error|warn|log)\(([^)]*)\)/g)) assert.ok(!/saisie|ligne|brut|valeur|nom|email/.test(m[1]), `${f} : journal sans valeur`);
  }
});

await test("fichier jamais enregistré : aucune écriture vers un stockage, aucun fichier envoyé au serveur", () => {
  const fichiers = ["lib/crm/import-apimo.ts", "lib/crm/import-apimo-lignes.ts", "lib/crm/import-apimo-serveur.ts", "app/admin/contacts/importer/actions.ts", "app/admin/contacts/importer/ImportView.tsx", "app/admin/contacts/importer/page.tsx"];
  for (const f of fichiers) {
    const s = lire(f);
    assert.ok(!/\.storage\b|writeFile|localStorage|sessionStorage|indexedDB/.test(s), f);
  }
  const vue = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.ok(!/FormData|arrayBuffer\(\)\s*\)\s*;?\s*await\s+\w+Action/.test(vue), "le fichier n'est pas envoyé");
  assert.match(vue, /lignes: brutes\.slice/, "seules les lignes découpées partent, par lots");
});

await test("aucun import de versia.ts ni de client.ts (IA) dans les fichiers du chantier", () => {
  const fichiers = [...walk("app/admin/contacts/importer"), "lib/crm/import-apimo.ts", "lib/crm/import-apimo-lignes.ts", "lib/crm/import-apimo-serveur.ts"];
  for (const f of fichiers) {
    const s = lire(f);
    assert.ok(!/lib\/claude\/client|conformite\/versia|@anthropic-ai|mistral/i.test(s.replace(/^\s*\/\/.*$/gm, "")), f);
  }
});

await test("textes : fr, en, de complets, sans tiret long ni moyen, jamais « cliquez »", () => {
  const cles = (o: unknown, p = ""): string[] => (o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => cles(v, p ? `${p}.${k}` : k)) : [p]);
  const fr = JSON.parse(lire("messages/fr.json"));
  const en = JSON.parse(lire("messages/en.json"));
  const de = JSON.parse(lire("messages/de.json"));
  const ref = cles(fr.admin_import).sort();
  assert.deepEqual(cles(en.admin_import).sort(), ref);
  assert.deepEqual(cles(de.admin_import).sort(), ref);
  for (const m of [fr, en, de]) {
    const s = JSON.stringify(m.admin_import);
    assert.ok(!/[–—]/.test(s), "tiret long ou moyen");
    assert.ok(!/cliqu|click|klick/i.test(s));
    for (const c of I.CHAMPS_IMPORT) assert.ok(m.admin_import.champs[c], c);
    for (const c of I.CHOIX_TYPE) assert.ok(m.admin_import.types[c], c);
    assert.ok(m.admin_listes.sources_contact.import_apimo && m.admin_listes.actions_journal.import && m.admin_contacts.importer_contacts);
  }
  assert.match(lire("app/admin/contacts/_components/ListeContactsView.tsx"), /href="\/admin\/contacts\/importer"/, "bouton en haut de la liste des contacts");
  // Chaque t("...") ecrit en toutes lettres dans l'ecran d'import existe dans admin_import.
  const get = (o: unknown, cle: string) => cle.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);
  const utilisees = [...lire("app/admin/contacts/importer/ImportView.tsx").matchAll(/\bt\("([a-z_0-9.]+)"/g)].map((m) => m[1]);
  assert.ok(utilisees.length > 30, String(utilisees.length));
  for (const m of [fr, en, de]) assert.deepEqual(utilisees.filter((k) => typeof get(m.admin_import, k) !== "string"), []);
});

await test("SQL 57 : rejouable, rien effacé, champ personnel chiffré (f1:), contrôle final en lignes OK", () => {
  const sql = lire("supabase/sql/57_import_apimo.sql");
  const code = sql.replace(/^\s*--.*$/gm, "");
  assert.ok(!/\b(DROP TABLE|DROP COLUMN|DROP SEQUENCE|DELETE FROM|TRUNCATE (TABLE )?public)\b/i.test(code), "rien d'effacé hors retour arrière commenté");
  assert.match(code, /CREATE TABLE IF NOT EXISTS public\.crm_imports/);
  assert.match(code, /ADD COLUMN IF NOT EXISTS import_lot_id/);
  assert.match(code, /fichier_nom IS NULL OR fichier_nom LIKE 'f1:%'/);
  assert.match(code, /ENABLE ROW LEVEL SECURITY/);
  assert.match(code, /CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END/);
  assert.equal([...code.matchAll(/SELECT (\d+), '/g)].length, 13, "13 points de contrôle");
  assert.ok(C.LISTES_CONTACT.SOURCES_CONTACT.some((s) => s.code === "import_apimo"));
});

// ===========================================================================
// Import Apimo complet (15 dec. 2026) : export des DEMANDES (26 colonnes),
// langue, telephones, references, listes fermees, annulation complete.
// ===========================================================================

const ENTETES_DEMANDES = [
  "Référence", "Agence", "Utilisateur", "Type", "Catégorie", "Étape", "Origine", "Origine précise", "Contact Référence", "Nom de famille", "Prénom", "e-mail", "Téléphone", "Mobile",
  "Langue", "Produit", "Produit ID", "Ville", "Demande", "Received at", "Ouvert le", "Assign at", "Closed at", "Créé le", "Mise à jour le", "Message",
];
type LigneDemandeTest = Partial<Record<(typeof ENTETES_DEMANDES)[number], string | number | Date>>;
const base = (ref: string, contact: string, nom: string, x: LigneDemandeTest = {}): LigneDemandeTest => ({
  "Référence": ref, Agence: "Agence Exemple", Utilisateur: "Agent Exemple", Type: "Achat", "Catégorie": "Appartement", "Étape": "A traiter", Origine: "Portail exemple", "Origine précise": "Formulaire test",
  "Contact Référence": contact, "Nom de famille": nom, "Prénom": "Client", Produit: "Bien exemple", "Ville": "Ville-Test", Demande: `Demande inventée ${ref}`, "Créé le": "2026-11-20 10:00", Message: `Message inventé ${ref}`, ...x,
});
// Lignes communes au CSV et au XLSX ; `excel` : valeurs ecrites autrement dans le classeur (dates natives, nombres).
const LIGNES_DEMANDES: { csv: LigneDemandeTest; excel?: LigneDemandeTest }[] = [
  { csv: base("D-0001", "AP-C-0020", "Exemple 20", { "e-mail": "exemple20@domaine-test.lu", Mobile: "+352 100 000 001", Langue: "français", "Produit ID": "AP-B-0001", "Received at": "2026-12-01 09:15:00", Message: "Bonjour,\nmessage inventé sur deux lignes ; avec « guillemets »." }),
    excel: { "Received at": new Date(Date.UTC(2026, 11, 1, 9, 15, 0)) } },
  { csv: base("D-0002", "AP-C-0020", "Exemple 20", { "e-mail": "exemple20@domaine-test.lu", Mobile: "+352 100 000 001", Langue: "français", "Received at": "15/12/2026 14:35", "Étape": "Clôturée", "Closed at": "15/12/2026 16:00:30" }) },
  { csv: base("D-0003", "AP-C-0020", "Exemple 20", { "e-mail": "exemple20@domaine-test.lu", Mobile: "+352 100 000 001", Langue: "français", "Received at": "46357.375", "Type": "Location" }),
    excel: { "Received at": 46357.375 } },
  { csv: base("D-0004", "AP-C-0021", "Exemple 21", { "e-mail": "exemple21@domaine-test.lu", "Téléphone": "00352100000002", Langue: "anglais", "Received at": "2026-11-30T08:00:00Z" }) },
  { csv: base("D-0005", "AP-C-0022", "Exemple 22", { "Téléphone": "0032 0 000 00 00 03", Langue: "allemand" }) },
  { csv: base("D-0006", "AP-C-0023", "Exemple 23", { Mobile: "0033 (0)6 00 00 00 04", Langue: "fr" }) },
  { csv: base("D-0007", "AP-C-0024", "Exemple 24", { Mobile: "+33 6.00.00.00.05", Langue: "en" }) },
  { csv: base("D-0008", "AP-C-0025", "Exemple 25", { "Téléphone": "+1 (000) 000-0006", Langue: "de" }) },
  { csv: base("D-0009", "AP-C-0026", "Exemple 26", { "Téléphone": "001 000 000 0007", Langue: "Anglais" }) },
  { csv: base("D-0010", "AP-C-0027", "Exemple 27", { "Téléphone": "010 0001", Langue: "portugais" }) },
  { csv: {} },
  // Meme personne que la ligne D-0004 : ni reference ni e-mail, numero ecrit autrement.
  { csv: base("D-0011", "", "Exemple 21", { "Téléphone": "+352 100 000 002", Langue: "" }) },
  { csv: base("D-0012", "AP-C-0028", "Exemple 28", { Mobile: "3.3600000009E+10" }), excel: { Mobile: 33600000009 } },
  { csv: base("D-0013", "AP-C-0029", "Exemple 29", { Mobile: "pas un numero" }) },
];
const valeurCsv = (v: unknown) => {
  const s = String(v ?? "");
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const CSV_DEMANDES = [ENTETES_DEMANDES.join(";"), ...LIGNES_DEMANDES.map((l) => ENTETES_DEMANDES.map((e) => valeurCsv(l.csv[e])).join(";"))].join("\r\n");
async function classeurDemandes(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Demandes");
  ws.addRow(ENTETES_DEMANDES);
  for (const l of LIGNES_DEMANDES) ws.addRow(ENTETES_DEMANDES.map((e) => ({ ...l.csv, ...(l.excel ?? {}) })[e] ?? null));
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

// Faux bien publie : son identifiant Apimo est celui de la colonne « Produit ID » de D-0001.
const BIEN_ID = randomUUID();
(db.tables.properties as Ligne[]).push({ id: BIEN_ID, apimo_id: "AP-B-0001", slug: "bien-exemple", title_fr: "Bien exemple", property_type: "apartment", transaction: "sale", city: "Ville-Test" });
// Une valeur d'etape deja dans le CRM : « A traiter » du fichier lui sera associee.
(db.tables.crm_demandes_valeurs as Ligne[]).push({ id: randomUUID(), liste: "etape", valeur: "Nouvelle", import_lot_id: null });

const tCsv = I.lireCsv(new TextEncoder().encode(CSV_DEMANDES));
const feuillesD = await I.lireClasseur(await classeurDemandes(), ExcelJS as unknown as Parameters<typeof I.lireClasseur>[1]);
const tXlsx = Array.isArray(feuillesD) ? feuillesD[0] : null;

await test("demandes : les 26 en-têtes exacts reconnus, fichier détecté « demandes », aucune colonne sans destination", () => {
  assert.ok(typeof tCsv !== "string" && tXlsx);
  if (typeof tCsv === "string" || !tXlsx) return;
  for (const t of [tCsv, tXlsx]) {
    assert.deepEqual(t.entetes, ENTETES_DEMANDES);
    assert.equal(I.genreDepuisEntetes(t.entetes), "demandes");
    const choix = I.associerEntetes(t.entetes, "demandes");
    assert.deepEqual(choix.filter((c) => !c), [], "chaque en-tête a un champ");
    assert.equal(new Set(choix).size, 26, "26 champs différents");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Référence")], "demande_reference");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Contact Référence")], "identifiant", "« Référence » et « Contact Référence » : deux champs différents");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Ville")], "demande_ville", "Ville : sur la demande, pas l'adresse du contact");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Type")], "demande_type");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Message")], "message");
    assert.equal(choix[ENTETES_DEMANDES.indexOf("Langue")], "langue");
    assert.deepEqual(I.colonnesSansDestination(t, choix), []);
    assert.ok(I.associationValide(choix, 26, "demandes"));
  }
  // Ancien export de contacts : detecte « contacts », genre modifiable (meme en-tetes relus pour l'autre genre).
  assert.equal(I.genreDepuisEntetes(["Prénom", "Nom", "E-mail", "Téléphone"]), "contacts");
  assert.deepEqual(I.GENRES_FICHIER, ["demandes", "contacts"]);
});

await test("aucune colonne perdue : colonne remplie sans destination = bouton bloqué ; « Notes » ou « Ne pas importer » la débloque", () => {
  const t: import("../lib/crm/import-apimo").Tableau = { entetes: [...ENTETES_DEMANDES, "Colonne en plus", "Colonne vide"], lignes: [[...Array(26).fill("x"), "valeur", ""]], numeros: [2] };
  const choix = I.associerEntetes(t.entetes, "demandes");
  assert.equal(choix[26], "", "inconnue : sans destination");
  assert.deepEqual(I.colonnesSansDestination(t, choix), [26], "seule la colonne remplie bloque");
  assert.deepEqual(I.colonnesSansDestination(t, choix.map((c, i) => (i === 26 ? "note" : c))), []);
  assert.deepEqual(I.colonnesSansDestination(t, choix.map((c, i) => (i === 26 ? "ignorer" : c))), []);
  const brutes = I.lignesBrutes(t, choix.map((c, i) => (i === 26 ? "note" : c)));
  assert.deepEqual(brutes[0].notes, [{ e: "Colonne en plus", v: "valeur" }], "colonne vers la note : en-tête et texte");
  // L'ecran : bouton « Voir l'aperçu » desactive tant qu'une colonne remplie n'a pas de destination.
  const vue = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.match(vue, /const pretApercu = !!tableau && !sansDestination\.length/);
  assert.match(vue, /disabled=\{enCours \|\| !pretApercu\}/);
  assert.match(vue, /href=\{`#ki-col-\$\{i\}`\}|#ki-col-/, "lien vers la colonne exacte");
});

await test("dates avec heure : native du classeur, ISO, texte jj/mm/aaaa hh:mm(:ss), numéro Excel ; Luxembourg sans fuseau", () => {
  const D = (s: string) => I.lireDateHeure(s);
  assert.deepEqual(D("2026-12-01 09:15:00"), { iso: "2026-12-01T08:15:00.000Z", jour: "01/12/2026", heure: "09:15" }, "hiver : UTC+1");
  assert.deepEqual(D("15/07/2026 14:35"), { iso: "2026-07-15T12:35:00.000Z", jour: "15/07/2026", heure: "14:35" }, "ete : UTC+2");
  assert.deepEqual(D("15/12/2026 16:00:30"), { iso: "2026-12-15T15:00:30.000Z", jour: "15/12/2026", heure: "16:00" });
  assert.deepEqual(D("2026-11-30T08:00:00Z"), { iso: "2026-11-30T08:00:00.000Z", jour: "30/11/2026", heure: "09:00" }, "fuseau donne : respecte");
  assert.deepEqual(D("46357.375"), { iso: "2026-12-01T08:00:00.000Z", jour: "01/12/2026", heure: "09:00" }, "numero Excel");
  assert.deepEqual(D("15/12/2026"), { iso: "2026-12-14T23:00:00.000Z", jour: "15/12/2026", heure: null }, "sans heure : minuit a Luxembourg");
  for (const x of ["31/02/2026", "pas une date", "2026-13-01"]) assert.equal(D(x), null, x);
  // Classeur : la date native garde son heure.
  assert.ok(tXlsx);
  if (!tXlsx) return;
  const col = ENTETES_DEMANDES.indexOf("Received at");
  assert.equal(tXlsx.lignes[0][col], "2026-12-01 09:15:00");
  // Etape 2 : lecture de la premiere valeur montree.
  assert.deepEqual(I.premiereDate(tXlsx, col), { brut: "2026-12-01 09:15:00", lu: { iso: "2026-12-01T08:15:00.000Z", jour: "01/12/2026", heure: "09:15" } });
  assert.match(lire("app/admin/contacts/importer/ImportView.tsx"), /premiereDate\(/);
});

await test("langue : français, anglais, allemand, fr, en, de, « Anglais », luxembourgeois reconnus ; « portugais » à choisir ; valeur d'origine gardée", () => {
  const exactes: [string, string | null][] = [["français", "fr"], ["Francais", "fr"], ["french", "fr"], ["FR", "fr"], ["anglais", "en"], ["Anglais", "en"], ["english", "en"], ["en", "en"], ["allemand", "de"], ["German", "de"], ["Deutsch", "de"], ["de", "de"], ["portugais", null], ["luxembourgeois", "lb"], ["Lëtzebuergesch", "lb"], ["lb", "lb"]];
  for (const [v, l] of exactes) assert.equal(I.langueConnue(v), l, v);
  assert.ok(typeof tCsv !== "string");
  if (typeof tCsv === "string") return;
  const brutes = I.lignesBrutes(tCsv, I.associerEntetes(tCsv.entetes, "demandes"));
  const vals = I.valeursDeLangue(brutes);
  assert.deepEqual(vals[0], { cle: "portugais", exemple: "portugais", nombre: 1, connue: null }, "inconnue d'abord, avec son nombre");
  assert.deepEqual(vals.find((x) => x.cle === "anglais"), { cle: "anglais", exemple: "anglais", nombre: 2, connue: "en" }, "« anglais » et « Anglais » : une valeur, 2 lignes");
  // Aucune langue imposee : sans choix, la valeur inconnue prend la langue par defaut ET un avertissement.
  const opts = { ...OPTS, genre: "demandes" as const, langueDefaut: "de" as const };
  assert.deepEqual(L.langueDeLigne("portugais", opts), { langue: "de", de: "defaut", inconnue: true });
  assert.deepEqual(L.langueDeLigne("portugais", { ...opts, langues: { portugais: "en" } }), { langue: "en", de: "choix", inconnue: false });
  assert.deepEqual(L.langueDeLigne("", opts), { langue: "de", de: "defaut", inconnue: false });
  const p = L.preparerLigne(brutes.find((b) => b.v.langue === "portugais")!, opts);
  assert.ok(p.avertissements.some((a) => a.code === "langue_a_choisir"));
  assert.equal(p.demande?.langue_origine, "portugais", "valeur d'origine gardee sur la demande");
  // L'ecran bloque l'apercu tant qu'une langue inconnue n'a pas de choix et sans langue par defaut.
  assert.match(lire("app/admin/contacts/importer/ImportView.tsx"), /!languesManquantes\.length && !!langueDefaut/);
  for (const f of ["lib/crm/import-apimo-lignes.ts", "lib/crm/import-apimo-serveur.ts"]) assert.ok(!/langue:\s*"fr"/.test(lire(f)), `aucune langue « fr » imposee dans ${f}`);
});

await test("téléphones : liste du chantier lue au format international, numéros Excel, illisibles « à vérifier »", () => {
  const T = (v: string, pays = "LU", excel = false) => {
    const r = L.lireTelephone(v, pays, { excel });
    return r ? [r.etat, r.international] : null;
  };
  assert.deepEqual(T("+352 100 000 001"), ["lu", "+352100000001"]);
  assert.deepEqual(T("00352100000002"), ["lu", "+352100000002"]);
  assert.deepEqual(T("0032 0 000 00 00 03"), ["lu", "+3200000003"], "« 0 » national retire apres l'indicatif belge");
  assert.equal(T("0032 0 000 00 03")?.[0], "a_verifier", "7 chiffres en Belgique : trop court, garde tel quel a verifier");
  assert.deepEqual(T("0033 (0)6 00 00 00 04"), ["lu", "+33600000004"], "« (0) » retire");
  assert.deepEqual(T("+33 6.00.00.00.05"), ["lu", "+33600000005"]);
  assert.deepEqual(T("+1 (000) 000-0006"), ["lu", "+10000000006"]);
  assert.deepEqual(T("001 000 000 0007"), ["lu", "+10000000007"]);
  assert.deepEqual(T("06 00 00 00 08", "FR"), ["lu", "+33600000008"], "pays par defaut France, 0 national retire");
  assert.deepEqual(T("010 0001", "LU"), ["lu", "+3520100001"], "Luxembourg : aucun 0 national a retirer");
  assert.deepEqual(T("33600000009", "LU", true), ["corrige", "+33600000009"], "nombre Excel valide : corrige");
  assert.equal(T("352000000009", "LU", true)?.[0], "a_verifier", "nombre Excel non valide : a verifier, jamais devine");
  assert.deepEqual(T("3.3600000009E+10"), ["corrige", "+33600000009"], "notation scientifique");
  assert.equal(T("3,52E+11")?.[0], "a_verifier", "notation scientifique tronquee : a verifier");
  for (const x of ["pas un numero", "12"]) {
    const r = L.lireTelephone(x, "LU");
    assert.deepEqual(r && [r.etat, r.numero, r.international], ["a_verifier", x, null], x);
  }
  // Forme enregistree : celle du formulaire contact (combinerNumero).
  assert.equal(L.lireTelephone("+33 6.00.00.00.05", "LU")?.numero, "+33 6 00 00 00 05");
  assert.equal(L.lireTelephone("010 0001", "LU")?.numero, "+352 010 0001");
  // 28 dec. 2026 : « 00 » en tete est un numero deja complet (F10), l'indicatif
  // n'est jamais ajoute une seconde fois.
  assert.equal(L.lireTelephone("00352 100 000 001", "FR")?.international, "+352100000001");
});

const OPTS_D = {
  ...OPTS, genre: "demandes" as const, langueDefaut: "fr" as const, langues: { portugais: "en" as const },
  listesConnues: { etape: ["Nouvelle"] }, listes: { etape: { atraiter: "Nouvelle", cloturee: I.NOUVELLE_VALEUR } },
};

await test("listes fermées : valeurs du fichier avec leur nombre, associées ou gardées comme nouvelles", async () => {
  assert.ok(typeof tCsv !== "string");
  if (typeof tCsv === "string") return;
  const brutes = I.lignesBrutes(tCsv, I.associerEntetes(tCsv.entetes, "demandes"));
  const connues = await S.valeursListes(svc);
  assert.deepEqual(connues.etape, ["Nouvelle"]);
  assert.deepEqual(I.valeursDeListe(brutes, "etape", connues.etape).map((x) => [x.cle, x.nombre, x.connue]), [["atraiter", 12, null], ["cloturee", 1, null]]);
  assert.deepEqual(I.valeursDeListe(brutes, "type", []).map((x) => [x.exemple, x.nombre]), [["Achat", 12], ["Location", 1]]);
  assert.deepEqual(L.valeurDeListe("etape", "A traiter", OPTS_D), { valeur: "Nouvelle", nouvelle: false });
  assert.deepEqual(L.valeurDeListe("etape", "Clôturée", OPTS_D), { valeur: "Clôturée", nouvelle: true });
  assert.ok(I.choixListesValides(OPTS_D.listes));
  assert.ok(!I.choixListesValides({ inconnue: {} }), "liste hors liste fermee refusee");
});

const lignesDe = (t: import("../lib/crm/import-apimo").Tableau) => I.lignesBrutes(t, I.associerEntetes(t.entetes, "demandes"));
const demandesDe = (id: string) => (db.tables.crm_demandes as Ligne[]).filter((d) => d.contact_id === id);
const parApimo = (r: string) => contacts().find((c) => c.reference_apimo === r);
let lotXlsx = "";

await test("import XLSX : 1 contact pour 3 demandes, langues exactes, téléphones, doublon par numéro écrit autrement, bien relié", async () => {
  assert.ok(tXlsx);
  if (!tXlsx) return;
  const brutes = lignesDe(tXlsx);
  assert.deepEqual(brutes.find((b) => b.v.demande_reference === "D-0012")?.x, ["mobile"], "cellule nombre du classeur reperee");
  const apercu = await S.analyserLignes(svc, brutes, OPTS_D);
  assert.ok(apercu.ok);
  if (!apercu.ok) return;
  assert.equal(apercu.valeur.filter((r) => r.etat === "vide").length, 1, "ligne vide");
  assert.deepEqual(apercu.valeur.filter((r) => r.demande === "nouvelle").length, 13);
  const avant = contacts().length;
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "export-demandes-exemple.xlsx", fichier_type: "xlsx", lignes_total: brutes.length, genre: "demandes" });
  assert.ok(lot.ok);
  lotXlsx = lot.ok ? lot.valeur.id : "";
  const r = await S.importerLignes(svc, QUI, lotXlsx, brutes, { ...OPTS_D, doublons: "completer", maintenant: new Date(horloge) });
  assert.ok(r.ok, JSON.stringify(r));
  if (!r.ok) return;
  assert.deepEqual(r.valeur.erreurs, []);
  assert.equal(r.valeur.crees, 10, "10 personnes differentes");
  assert.equal(contacts().length - avant, 10);
  assert.equal(r.valeur.demandes, 13, "13 demandes");
  assert.deepEqual(r.valeur.telephones, { lus: 11, corriges: 1, a_verifier: 1 });
  // 1 contact, 3 demandes.
  const c20 = parApimo("AP-C-0020");
  assert.ok(c20, "reference Apimo du contact enregistree");
  assert.equal(demandesDe(String(c20!.id)).length, 3);
  // Doublon par numero ecrit de deux facons : D-0011 rattachee au contact de D-0004.
  const c21 = parApimo("AP-C-0021")!;
  assert.deepEqual(demandesDe(String(c21.id)).map((d) => d.reference_source).sort(), ["D-0004", "D-0011"]);
  // Langues exactes ; « portugais » : choix de Julien (en) ; ligne sans langue : langue par defaut.
  const langues = Object.fromEntries(["20", "21", "22", "23", "24", "25", "26", "27", "28"].map((n) => [n, parApimo(`AP-C-00${n}`)?.langue]));
  assert.deepEqual(langues, { "20": "fr", "21": "en", "22": "de", "23": "fr", "24": "en", "25": "de", "26": "en", "27": "en", "28": "fr" });
  // Telephones : empreinte sur la forme internationale.
  assert.equal(parApimo("AP-C-0029")?.telephone_a_verifier, true, "numero illisible : importe, marque a verifier");
  assert.ok(!parApimo("AP-C-0020")?.telephone_a_verifier);
  const e21 = String(c21.empreinte_telephone ?? "");
  assert.match(e21, /^h1:/);
  // Demande : message chiffre f1:, dates exactes, bien relie, liste associee.
  const d1 = (db.tables.crm_demandes as Ligne[]).find((d) => d.reference_source === "D-0001")!;
  assert.match(String(d1.message), /^f1:/);
  assert.match(String(d1.demande), /^f1:/);
  assert.ok(!JSON.stringify(db.tables.crm_demandes).includes("Message inventé"), "aucun message en clair");
  assert.equal(d1.recue_le, "2026-12-01T08:15:00.000Z");
  assert.equal(d1.bien_id, BIEN_ID, "Produit ID relie au bien");
  assert.equal(d1.etape, "Nouvelle", "« A traiter » associee a la valeur du CRM");
  assert.equal(d1.langue_origine, "français");
  const d2 = (db.tables.crm_demandes as Ligne[]).find((d) => d.reference_source === "D-0002")!;
  assert.equal(d2.recue_le, "2026-12-15T13:35:00.000Z");
  assert.equal(d2.cloturee_le, "2026-12-15T15:00:30.000Z");
  assert.equal(d2.etape, "Clôturée");
  assert.equal((db.tables.crm_demandes as Ligne[]).find((d) => d.reference_source === "D-0003")!.recue_le, "2026-12-01T08:00:00.000Z");
  assert.equal((db.tables.crm_demandes as Ligne[]).find((d) => d.reference_source === "D-0004")!.recue_le, "2026-11-30T08:00:00.000Z");
  // Nouvelles valeurs de listes ajoutees une fois.
  const vals = (db.tables.crm_demandes_valeurs as Ligne[]).filter((v) => v.import_lot_id === lotXlsx).map((v) => `${v.liste}:${v.valeur}`).sort();
  assert.deepEqual(vals, ["categorie:Appartement", "etape:Clôturée", "origine:Portail exemple", "origine_precise:Formulaire test", "type:Achat", "type:Location"]);
  const fin = await S.terminerLot(svc, QUI, lotXlsx);
  assert.ok(fin.ok && fin.valeur.demandes_creees === 13, JSON.stringify(fin));
});

await test("fiche : section « Demandes » (plus récente d'abord, date et heure, message complet, bien), référence Apimo visible", async () => {
  const c20 = parApimo("AP-C-0020")!;
  const { demandesDuContact } = await charger<typeof import("../lib/crm/demandes")>("lib/crm/demandes.ts");
  const f = await demandesDuContact(svc, String(c20.id));
  assert.equal(f.sql59, true);
  assert.deepEqual(f.demandes.map((d) => d.reference), ["D-0002", "D-0001", "D-0003"], "plus recente d'abord");
  assert.equal(f.demandes[1].message, "Bonjour,\nmessage inventé sur deux lignes ; avec « guillemets ».", "message complet dechiffre");
  assert.equal(f.demandes[1].bien?.id, BIEN_ID);
  assert.match(f.demandes[1].bien?.lien ?? "", /^\/fr\//);
  assert.equal(f.demandes[1].produit_id, "AP-B-0001");
  const vue = lire("app/admin/contacts/_components/FicheView.tsx");
  assert.match(vue, /id="demandes"/);
  assert.match(vue, /reference_apimo/);
  assert.match(vue, /telephone_a_verifier/);
  assert.match(vue, /#champ-telephone/, "lien vers le champ exact pour corriger le numero");
});

await test("réimport (CSV, même export) : aucun contact ni demande en double", async () => {
  assert.ok(typeof tCsv !== "string");
  if (typeof tCsv === "string") return;
  const brutes = lignesDe(tCsv);
  const avantC = contacts().length;
  const avantD = (db.tables.crm_demandes as Ligne[]).length;
  const apercu = await S.analyserLignes(svc, brutes, OPTS_D);
  assert.ok(apercu.ok && apercu.valeur.every((r) => r.etat === "vide" || r.etat === "deja" || r.etat === "doublon"), "tout est deja connu");
  assert.ok(apercu.ok && apercu.valeur.every((r) => r.demande !== "nouvelle"));
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "export-demandes-exemple.csv", fichier_type: "csv", lignes_total: brutes.length, genre: "demandes" });
  const r = await S.importerLignes(svc, QUI, lot.ok ? lot.valeur.id : "", brutes, { ...OPTS_D, doublons: "completer", maintenant: new Date(horloge) });
  assert.ok(r.ok);
  assert.equal(r.ok ? r.valeur.crees : -1, 0);
  assert.equal(r.ok ? r.valeur.demandes : -1, 0);
  assert.equal(r.ok ? r.valeur.demandes_deja : -1, 13);
  assert.equal(contacts().length, avantC);
  assert.equal((db.tables.crm_demandes as Ligne[]).length, avantD);
  if (lot.ok) await S.terminerLot(svc, QUI, lot.valeur.id);
});

await test("« Compléter la fiche » : corrige seulement la langue « fr » posée par erreur le 15/12, jamais une langue saisie à la main", async () => {
  const cree = async (n: string) => {
    const r = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: `Exemple ${n}`, prenom: "Client", email: `exemple${n}@domaine-test.lu`, telephone: null, langue: "fr", source: "import_apimo" } as never);
    assert.ok(r.ok, JSON.stringify(r));
    return r.ok ? r.valeur.reference : "";
  };
  const refErreur = await cree("40");
  const refMain = await cree("41");
  // 40 : importe le 15/12 avec « fr » impose (marque par SQL 59). 41 : langue choisie a la main.
  parRef(refErreur).langue_a_corriger = true;
  parRef(refMain).langue_a_corriger = false;
  const lignes: import("../lib/crm/import-apimo").LigneBrute[] = [
    { n: 2, v: { demande_reference: "D-0040", nom: "Exemple 40", prenom: "Client", email: "exemple40@domaine-test.lu", langue: "anglais" } },
    { n: 3, v: { demande_reference: "D-0041", nom: "Exemple 41", prenom: "Client", email: "exemple41@domaine-test.lu", langue: "allemand" } },
  ];
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "langues.csv", fichier_type: "csv", lignes_total: 2, genre: "demandes" });
  const lotId = lot.ok ? lot.valeur.id : "";
  const r = await S.importerLignes(svc, QUI, lotId, lignes, { ...OPTS_D, doublons: "completer", maintenant: new Date(horloge) });
  assert.ok(r.ok && !r.valeur.erreurs.length, JSON.stringify(r));
  assert.equal(parRef(refErreur).langue, "en", "langue posee par erreur corrigee");
  assert.equal(parRef(refErreur).langue_a_corriger, false);
  assert.equal(parRef(refMain).langue, "fr", "langue saisie a la main jamais touchee");
  // Modification a la main d'une fiche : la marque « a corriger » disparait.
  assert.match(lire("lib/crm/contacts.ts"), /langue_a_corriger: false/);
  // Annulation : la langue d'avant est remise, avec sa marque.
  const a = await S.annulerLot(svc, QUI, lotId);
  assert.ok(a.ok);
  assert.equal(parRef(refErreur).langue, "fr");
  assert.equal(parRef(refErreur).langue_a_corriger, true);
});

await test("« Annuler cet import » : lot interrompu (détail incomplet) annulé en entier, demandes et valeurs ajoutées retirées", async () => {
  assert.ok(typeof tCsv !== "string");
  if (typeof tCsv === "string") return;
  // Nouvel export, autres personnes et references, coupe en plein milieu.
  const brutes = lignesDe(tCsv)
    .filter((b) => b.v.demande_reference && b.v.identifiant)
    .slice(0, 4)
    .map((b, i) => ({ ...b, v: { ...b.v, demande_reference: `E-00${i}`, identifiant: `AP-C-09${i}`, nom: `Exemple 9${i}`, email: `exemple9${i}@domaine-test.lu`, mobile: undefined, telephone: undefined, demande_type: "Viager" } }));
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "interrompu.csv", fichier_type: "csv", lignes_total: 4, genre: "demandes" });
  const lotId = lot.ok ? lot.valeur.id : "";
  const r = await S.importerLignes(svc, QUI, lotId, brutes, { ...OPTS_D, doublons: "completer", maintenant: new Date(horloge) });
  assert.ok(r.ok && r.valeur.crees === 4 && r.valeur.demandes === 4, JSON.stringify(r.ok && r.valeur));
  assert.ok((db.tables.crm_demandes_valeurs as Ligne[]).some((v) => v.valeur === "Viager"));
  // Interruption : le dernier enregistrement du detail n'a pas eu lieu (contacts et notes inconnus du detail).
  const l = (db.tables.crm_imports as Ligne[]).find((x) => x.id === lotId)!;
  l.details = { crees: [], completes: [], notes: [], valeurs: [] };
  const a = await S.annulerLot(svc, QUI, lotId);
  assert.ok(a.ok, JSON.stringify(a));
  assert.deepEqual(a.ok ? [a.valeur.supprimes, a.valeur.demandes] : [], [4, 4]);
  assert.equal(contacts().filter((c) => c.import_lot_id === lotId).length, 0, "aucun contact du lot reste");
  assert.equal((db.tables.crm_demandes as Ligne[]).filter((d) => d.import_lot_id === lotId).length, 0, "aucune demande du lot reste");
  assert.equal(l.statut, "annule");
  // Valeur « Viager » ajoutee par ce lot : absente du detail interrompu, retrouvee par la marque du lot et retiree.
  assert.ok(!(db.tables.crm_demandes_valeurs as Ligne[]).some((v) => v.valeur === "Viager"));
});

await test("annulation du lot XLSX : contacts, demandes et valeurs nouvelles retirés ; le bien et la valeur du CRM restent", async () => {
  const a = await S.annulerLot(svc, QUI, lotXlsx);
  assert.ok(a.ok, JSON.stringify(a));
  assert.equal(a.ok ? a.valeur.demandes : -1, 13);
  assert.equal(a.ok ? a.valeur.supprimes : -1, 10);
  assert.equal(parApimo("AP-C-0020"), undefined);
  assert.equal((db.tables.crm_demandes_valeurs as Ligne[]).filter((v) => v.import_lot_id === lotXlsx).length, 0);
  assert.ok((db.tables.crm_demandes_valeurs as Ligne[]).some((v) => v.valeur === "Nouvelle"));
  assert.ok((db.tables.properties as Ligne[]).some((p) => p.id === BIEN_ID));
});

await test("listes fermées : une valeur nouvelle écrite de deux façons dans le même envoi n'est ajoutée qu'une fois", async () => {
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "export-casse-exemple.csv", fichier_type: "csv", lignes_total: 2, genre: "demandes" });
  assert.ok(lot.ok);
  if (!lot.ok) return;
  const ligne = (n: number, ref: string, origine: string): import("../lib/crm/import-apimo").LigneBrute => ({ n, v: { demande_reference: ref, identifiant: `AP-C-09${n}`, nom: `Exemple 9${n}`, prenom: "Client", email: `exemple9${n}@domaine-test.lu`, origine } });
  const r = await S.importerLignes(svc, QUI, lot.valeur.id, [ligne(2, "D-0901", "Salon exemple"), ligne(3, "D-0902", "SALON  exemple")], { ...OPTS_D, doublons: "completer", maintenant: new Date(horloge) });
  assert.ok(r.ok && r.valeur.demandes === 2, JSON.stringify(r));
  const vals = (db.tables.crm_demandes_valeurs as Ligne[]).filter((v) => v.import_lot_id === lot.valeur.id).map((v) => `${v.liste}:${v.valeur}`);
  assert.deepEqual(vals, ["origine:Salon exemple"]);
  const origines = (db.tables.crm_demandes as Ligne[]).filter((d) => d.import_lot_id === lot.valeur.id).map((d) => d.origine);
  assert.deepEqual(origines, ["Salon exemple", "Salon exemple"]);
  const a = await S.annulerLot(svc, QUI, lot.valeur.id);
  assert.ok(a.ok && a.valeur.demandes === 2 && a.valeur.supprimes === 2, JSON.stringify(a));
  assert.ok(!(db.tables.crm_demandes_valeurs as Ligne[]).some((v) => v.valeur === "Salon exemple"));
});

await test("« Créer l'affaire » depuis un contact : affaire ouverte déjà reliée au contact", () => {
  assert.match(lire("lib/crm/kyc4.ts"), /\/admin\/affaires\/nouvelle\?contact=\$\{i\.reference\}/);
  const page = lire("app/admin/affaires/nouvelle/page.tsx");
  assert.match(page, /searchParams: Promise</);
  const actions = lire("app/admin/affaires/actions.ts");
  assert.match(actions, /ajouterPartie\(svc, \{ affaire_id: r\.valeur\.id, contact_id: contactId, role \}\)/);
});

await test("SQL 59 : rejouable, rien effacé, RLS is_mapa_admin(), message et demande f1:, 16 lignes OK ; écran « Mise à jour de la base à faire »", () => {
  const sql = lire("supabase/sql/59_import_apimo_complet.sql");
  const code = sql.replace(/^\s*--.*$/gm, "");
  assert.ok(!/\b(DROP TABLE|DROP COLUMN|DROP SEQUENCE|DELETE FROM|TRUNCATE (TABLE )?public)\b/i.test(code), "rien d'effacé hors retour arrière commenté");
  for (const re of [/CREATE TABLE IF NOT EXISTS public\.crm_demandes\b/, /CREATE TABLE IF NOT EXISTS public\.crm_demandes_valeurs/, /ADD COLUMN IF NOT EXISTS reference_apimo/, /ADD COLUMN IF NOT EXISTS telephone_a_verifier/, /ADD COLUMN IF NOT EXISTS langue_a_corriger/, /ADD COLUMN IF NOT EXISTS langue_lue/])
    assert.match(code, re);
  assert.match(code, /message IS NULL OR message LIKE 'f1:%'/);
  assert.match(code, /ENABLE ROW LEVEL SECURITY/);
  assert.match(code, /USING \(\(SELECT public\.is_mapa_admin\(\)\)\) WITH CHECK \(\(SELECT public\.is_mapa_admin\(\)\)\)/);
  assert.match(code, /REVOKE ALL ON public\.%I FROM PUBLIC, anon/);
  assert.match(code, /CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END/);
  assert.equal([...code.matchAll(/SELECT (\d+), '/g)].length, 16, "16 points de contrôle");
  assert.deepEqual(lire("lib/conformite/chiffrement.ts").match(/crm_demandes: \[[^\]]*\]/)?.[0], 'crm_demandes: ["message", "demande"]');
  const vue = lire("app/admin/contacts/importer/ImportView.tsx");
  assert.match(vue, /t\("etat_sql59"\)/);
  const fr = JSON.parse(lire("messages/fr.json"));
  assert.match(fr.admin_import.etat_sql59, /Mise à jour de la base à faire/);
});

await test("SQL 59 absent : actions refusées avec « sql59 »", async () => {
  db.missing.add("crm_demandes");
  try {
    const r = await A.creerLotAction({ fichier_nom: "x.csv", fichier_type: "csv", lignes_total: 1, genre: "demandes" });
    assert.deepEqual(r, { ok: false, erreur: "sql59" });
  } finally {
    db.missing.delete("crm_demandes");
  }
});

await test("action d'import (demandes) : options vérifiées ; valeur de liste inventée refusée ; langue hors fr, en, de refusée", async () => {
  const lignes = [{ n: 2, v: { demande_reference: "F-0001", nom: "Exemple 60", email: "exemple60@domaine-test.lu" } }];
  const lot = await A.creerLotAction({ fichier_nom: "f.csv", fichier_type: "csv", lignes_total: 1, genre: "demandes" });
  assert.ok(lot.ok);
  if (!lot.ok) return;
  const opt = { genre: "demandes", paysDefaut: "LU", types: {}, langues: {}, langueDefaut: "fr", listes: {} };
  assert.equal((await A.importerLotAction({ lot: lot.id, lignes, options: { ...opt, langueDefaut: "pt" }, doublons: "completer" })).ok, false);
  assert.equal((await A.importerLotAction({ lot: lot.id, lignes, options: { ...opt, langues: { portugais: "pt" } }, doublons: "completer" })).ok, false);
  assert.equal((await A.importerLotAction({ lot: lot.id, lignes, options: { ...opt, listes: { etape: { x: "Valeur absente du CRM" } } }, doublons: "completer" })).ok, false);
  assert.equal((await A.importerLotAction({ lot: lot.id, lignes: [{ n: 2, v: { inconnu: "x" } }], options: opt, doublons: "completer" })).ok, false);
  const r = await A.importerLotAction({ lot: lot.id, lignes, options: opt, doublons: "completer" });
  assert.ok(r.ok && r.bilan.crees === 1 && r.bilan.demandes === 1, JSON.stringify(r));
  const a = await A.annulerLotAction(lot.id);
  assert.ok(a.ok && a.demandes === 1 && a.supprimes === 1, JSON.stringify(a));
});

await test("règles : pas d'IA dans l'import, pas d'adresse ni téléphone de MAPA dans les textes, tailles des envois bornées", () => {
  for (const f of ["lib/crm/import-apimo.ts", "lib/crm/import-apimo-lignes.ts", "lib/crm/import-apimo-serveur.ts", "lib/crm/demandes.ts", "app/admin/contacts/importer/actions.ts", "app/admin/contacts/importer/ImportView.tsx"]) {
    const s = lire(f);
    assert.ok(!/from\s+["'][^"']*(claude\/client|conformite\/versia)["']/.test(s), f);
  }
  for (const l of ["fr", "en", "de"]) {
    const s = lire(`messages/${l}.json`);
    assert.ok(!/@mapaproperty\.lu/i.test(s), `e-mail MAPA dans messages/${l}.json`);
    // Seul numéro permis : la forme visiblement fausse « +352 000 000 0NN »
    // (exemple montré dans Protection des noms). Tout autre numéro échoue.
    const numeros = [...s.matchAll(/(?:\+|\b00)352(?:[\s.-]?\d){6,9}/g)].map((m) => m[0].replace(/\D/g, "").replace(/^00/, ""));
    assert.equal(numeros.filter((n) => !/^3520000000\d{2}$/.test(n)).length, 0, `telephone dans messages/${l}.json`);
    assert.ok(!/[–—]/.test(JSON.stringify(JSON.parse(s).admin_import)), "tiret long");
  }
  // Envoi d'un lot au serveur : 40 lignes au plus (messages de 8000 caracteres : sous la limite de 4,5 Mo).
  assert.equal(I.TAILLE_LOT_IMPORT, 40);
  assert.ok(40 * (8000 * 3 + 26 * 2000) * 1.2 < 4.5 * 1024 * 1024);
});

console.log(`\n${reussis} reussis, ${echecs} echecs`);
if (echecs) process.exit(1);
