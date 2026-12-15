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
});
db.unique.crm_contacts = "origine_id";
let numero = 100;
let lots = 0;
let horloge = Date.UTC(2026, 11, 15, 9, 0, 0);
const tic = () => new Date((horloge += 1000)).toISOString();
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  const table = url.pathname.split("/").pop();
  if (methode === "POST" && init?.body && /\/rest\/v1\/(crm_contacts|crm_imports|crm_historique)$/.test(url.pathname)) {
    const ajout = (r: Ligne): Ligne => {
      if (table === "crm_contacts") {
        const t = tic();
        return { id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: t, modifie_le: t, roles: [], types_bien: [], communes: [], options_bien: [], fusionne_dans: null, consentement_offres: null, ...r };
      }
      if (table === "crm_imports") return { id: randomUUID(), numero: `IMP-2026-${String(++lots).padStart(4, "0")}`, cree_le: tic(), crees: 0, completes: 0, ignores: 0, vides: 0, erreurs: 0, supprimes: 0, gardes: 0, ...r };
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
};
const OPTS = { paysDefaut: "LU", types: {}, libelles: LIBELLES };

// ---------------------------------------------------------------------------
// Faux fichiers (donnees visiblement inventees)
// ---------------------------------------------------------------------------

// 1. CSV « ; » en Windows-1252, accents, en-tetes Apimo plausibles, adresse en un bloc,
//    telephones avec et sans indicatif, doublon interne, ligne vide, type inconnu.
const CSV_1252 = [
  "Civilité;Prénom;Nom;E-mail;Téléphone;Portable;Adresse;Type;Origine;Commentaire;Date de création;Budget;Type de bien;Communes recherchées;Chambres;Surface",
  "M.;Client;Exemple 1;exemple1@domaine-test.lu;;+352 000 000 001;\"12 rue de l'Exemple, L-3450 Dudelange, Luxembourg\";Acquéreur;Site web;Cherche près de la gare;15/03/2024;300 000 - 450 000 €;Appartement, Maison;Mamer; 3 ;120 m²",
  "Mme;Client;Exemple 2;exemple2@domaine-test.lu;000 000 002;;;Vendeur;Panneau;;2024-01-10;;;;;",
  ";;;;;;;;;;;;;;;",
  "M.;Client;Exemple 3;exemple3@domaine-test.lu;;;;Prospect froid;;;;;;Ville-Test;;",
  "Mme;Client;Exemple 1 bis;exemple1@domaine-test.lu;;;;Acquéreur;;Doublon interne du même e-mail;;;;;;",
  "M.;Client;;;;+352 000 000 009;;Locataire;;;;;;;;",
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
  ws.addRow(["AP-0006", "EXEMPLE Client", "exemple6@domaine-test.lu", "+352 000 000 006", "L-3450", "DUDELANGE", "Luxembourg", "Bailleur", new Date(Date.UTC(1975, 5, 1)), ""]);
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
  assert.deepEqual(I.associerEntetes(["Téléphone", "TEL", "Colonne inconnue"]), ["telephone", "mobile", "ignorer"], "deuxieme telephone vers mobile, inconnue : ne pas importer");
  assert.ok(I.associationValide(["nom", "ignorer", "email"], 3));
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
  assert.deepEqual(L.telephoneDe("+352 000 000 001", "LU"), { numero: "+352 000 000 001", pays: "LU" });
  assert.deepEqual(L.telephoneDe("000 000 002", "LU"), { numero: "+352 000 000 002", pays: "LU" });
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
  assert.equal(s.telephone, "+352 000 000 001");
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
  for (const v of ["exemple1@", "Exemple 1", "000 000 001", "Dudelange"]) assert.ok(!texte.includes(v), "aucune valeur dans l'apercu");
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
  assert.equal(un.telephone, "+352000000001", "format international du formulaire contact");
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
  assert.equal(lu.telephone, "+352000000002", "téléphone vide rempli");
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
  for (const v of ["Exemple", "exemple1@", "000 000 00", "Dudelange", "export-exemple"]) assert.ok(!tout.includes(v), `aucune valeur (${v.length} car.)`);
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
  assert.deepEqual(cles, ["annule_le", "completes", "cree_le", "crees", "erreurs", "fichier_nom", "fichier_type", "gardes", "id", "ignores", "lignes_total", "numero", "par", "statut", "supprimes", "vides"]);
});

// ---------------------------------------------------------------------------
// 5. Actions serveur et ecran
// ---------------------------------------------------------------------------
await test("actions : admin vérifié en premier ; visiteur et compte sans second facteur refusés sans toucher la base", async () => {
  const src = lire("app/admin/contacts/importer/actions.ts");
  assert.ok(/^"use server";/.test(src));
  for (const m of src.matchAll(/export async function (\w+)\s*\(/g)) {
    const corps = src.slice(m.index!);
    assert.ok(corps.indexOf("await preparer()") > 0 && corps.indexOf("await preparer()") < Math.min(...[".from(", "supabaseService()"].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g)))), m[1]);
  }
  assert.ok(src.indexOf("await requireAdmin()") < src.indexOf("supabaseService()"));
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
  assert.match(lire("app/admin/contacts/importer/ImportView.tsx"), /!sql57 \? <p className="k-band k-band-jaune" role="status">\{t\("etat_sql57"\)\}/);
});

await test("aucune valeur dans les erreurs : codes, numéros de ligne et noms de colonne seulement", async () => {
  const lot = await S.creerLot(svc, QUI, { fichier_nom: "erreurs.csv", fichier_type: "csv", lignes_total: 2 });
  assert.ok(lot.ok);
  const r = await S.importerLignes(svc, QUI, lot.ok ? lot.valeur.id : "", [{ n: 2, v: { nom: "Exemple 8", email: "pas-une-adresse" } }, { n: 3, v: { nom: "Exemple 9", telephone: "12" } }], { ...OPTS, doublons: "completer" });
  assert.ok(r.ok);
  assert.deepEqual(r.ok ? r.valeur.erreurs : [], [{ n: 2, champ: "email", code: "email_invalide" }, { n: 3, champ: "telephone", code: "telephone_invalide" }]);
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
  assert.match(lire("app/admin/contacts/_components/ListeView.tsx"), /href="\/admin\/contacts\/importer"/, "bouton en haut de la liste des contacts");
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

console.log(`\n${reussis} reussis, ${echecs} echecs`);
if (echecs) process.exit(1);
