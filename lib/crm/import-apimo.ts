// Import Apimo (15 dec. 2026) : lecture d'un export de contacts (CSV ou
// XLSX) et association des colonnes aux champs du CRM.
//   - le fichier est lu EN MEMOIRE (navigateur) puis oublie : jamais
//     enregistre, jamais ecrit dans un journal ni dans un message d'erreur ;
//   - les erreurs citent un numero de ligne et un nom de colonne, jamais
//     une valeur ;
//   - aucun texte d'ecran ici : des codes, traduits par l'ecran.
// Fichier sans import serveur ni dependance lourde : utilisable dans le
// navigateur et dans les tests. exceljs est passe en parametre (charge a
// la demande par l'ecran, seulement pour un fichier .xlsx).
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.

/** Taille maximale d'un fichier importe : 10 Mo. */
export const TAILLE_MAX_IMPORT = 10 * 1024 * 1024;
/** Lignes de donnees au plus par fichier (au-dela : refus, fichier a couper). */
export const LIGNES_MAX_IMPORT = 20000;
/** Colonnes au plus par fichier. */
export const COLONNES_MAX_IMPORT = 120;

export type TypeFichier = "csv" | "xlsx";

/** Type d'un fichier par son nom (.csv, .txt exporte en CSV, .xlsx) ; autre : null. */
export function typeFichier(nom: string): TypeFichier | null {
  const n = String(nom ?? "").toLowerCase().trim();
  if (n.endsWith(".csv") || n.endsWith(".txt")) return "csv";
  if (n.endsWith(".xlsx")) return "xlsx";
  return null;
}

/** Un tableau lu : en-tetes, lignes (cellules en texte), numero de ligne de chaque ligne dans le fichier. */
export type Tableau = { entetes: string[]; lignes: string[][]; numeros: number[] };
export type Feuille = Tableau & { nom: string };

export type ErreurLecture = "vide" | "trop_grand" | "trop_de_lignes" | "trop_de_colonnes" | "format" | "sans_entetes";

// ---------------------------------------------------------------------------
// CSV : encodage, separateur, guillemets
// ---------------------------------------------------------------------------

/**
 * Texte d'un fichier : UTF-8 (avec ou sans BOM) si les octets sont un UTF-8
 * valide, sinon Windows-1252 (exports Excel francais).
 */
export function decoderTexte(octets: Uint8Array): { texte: string; encodage: "utf-8" | "windows-1252" } {
  const bom = octets.length >= 3 && octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf;
  const corps = bom ? octets.subarray(3) : octets;
  try {
    return { texte: new TextDecoder("utf-8", { fatal: true }).decode(corps), encodage: "utf-8" };
  } catch {
    return { texte: new TextDecoder("windows-1252").decode(corps), encodage: "windows-1252" };
  }
}

/** Separateur le plus probable : celui qui donne le meme nombre de colonnes (plus d'une) sur les premieres lignes. */
export function detecterSeparateur(texte: string): ";" | "," | "\t" {
  const candidats = [";", ",", "\t"] as const;
  let meilleur: ";" | "," | "\t" = ";";
  let score = -1;
  for (const s of candidats) {
    const lignes = decouperCsv(texte.slice(0, 64 * 1024), s, 20).slice(0, 20);
    if (!lignes.length) continue;
    const n = lignes[0].length;
    if (n < 2) continue;
    const reguliers = lignes.filter((l) => l.length === n).length;
    const sc = reguliers * 100 + n;
    if (sc > score) {
      score = sc;
      meilleur = s;
    }
  }
  return meilleur;
}

/**
 * Decoupe un texte CSV : guillemets doubles (« "" » pour un guillemet),
 * separateur et retours a la ligne dans une cellule entre guillemets,
 * fins de ligne \r\n, \n ou \r. `max` : nombre de lignes au plus.
 */
export function decouperCsv(texte: string, sep: string, max = Infinity): string[][] {
  const out: string[][] = [];
  let ligne: string[] = [];
  let cellule = "";
  let guillemets = false;
  let i = 0;
  const n = texte.length;
  while (i < n) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"') {
        if (texte[i + 1] === '"') {
          cellule += '"';
          i += 2;
          continue;
        }
        guillemets = false;
        i++;
        continue;
      }
      cellule += c;
      i++;
      continue;
    }
    if (c === '"' && cellule.trim() === "") {
      guillemets = true;
      cellule = "";
      i++;
      continue;
    }
    if (c === sep) {
      ligne.push(cellule);
      cellule = "";
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      ligne.push(cellule);
      out.push(ligne);
      if (out.length >= max) return out;
      ligne = [];
      cellule = "";
      i += c === "\r" && texte[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    cellule += c;
    i++;
  }
  if (cellule !== "" || ligne.length) {
    ligne.push(cellule);
    out.push(ligne);
  }
  return out;
}

const ligneVide = (l: readonly string[]) => l.every((c) => !String(c ?? "").trim());

/** Tableau depuis des lignes brutes : premiere ligne non vide = en-tetes, lignes vides gardees (comptees a l'apercu). */
function tableauDepuis(brutes: string[][], numeroDe: (i: number) => number): Tableau | ErreurLecture {
  const debut = brutes.findIndex((l) => !ligneVide(l));
  if (debut < 0) return "vide";
  const entetes = brutes[debut].map((e) => String(e ?? "").replace(/\s+/g, " ").trim());
  if (!entetes.some(Boolean)) return "sans_entetes";
  if (entetes.length > COLONNES_MAX_IMPORT) return "trop_de_colonnes";
  const lignes: string[][] = [];
  const numeros: number[] = [];
  for (let i = debut + 1; i < brutes.length; i++) {
    const l = brutes[i].map((c) => String(c ?? ""));
    // Fin de fichier : lignes vides finales ignorees.
    lignes.push(l);
    numeros.push(numeroDe(i));
  }
  while (lignes.length && ligneVide(lignes[lignes.length - 1])) {
    lignes.pop();
    numeros.pop();
  }
  if (lignes.length > LIGNES_MAX_IMPORT) return "trop_de_lignes";
  return { entetes, lignes, numeros };
}

/** Lit un CSV (octets) : encodage et separateur detectes seuls. */
export function lireCsv(octets: Uint8Array): (Tableau & { encodage: string; separateur: string }) | ErreurLecture {
  if (!octets.length) return "vide";
  if (octets.length > TAILLE_MAX_IMPORT) return "trop_grand";
  const { texte, encodage } = decoderTexte(octets);
  const sep = detecterSeparateur(texte);
  const brutes = decouperCsv(texte, sep, LIGNES_MAX_IMPORT + 50);
  // Numero de ligne dans le tableur : rang de l'enregistrement + 1 (les
  // retours a la ligne dans une cellule ne comptent pas, comme dans Excel).
  const t = tableauDepuis(brutes, (i) => i + 1);
  return typeof t === "string" ? t : { ...t, encodage, separateur: sep };
}

// ---------------------------------------------------------------------------
// XLSX (exceljs passe en parametre)
// ---------------------------------------------------------------------------

type CelluleXlsx = { value?: unknown; text?: string } | null | undefined;
type LigneXlsx = { getCell: (c: number) => CelluleXlsx; cellCount?: number; actualCellCount?: number };
type FeuilleXlsx = { name: string; rowCount: number; columnCount: number; getRow: (r: number) => LigneXlsx };
type ClasseurXlsx = { worksheets: FeuilleXlsx[]; xlsx: { load: (b: ArrayBuffer | Uint8Array) => Promise<unknown> } };
export type ModuleExcel = { Workbook: new () => ClasseurXlsx };

const deux = (n: number) => String(n).padStart(2, "0");

/** Valeur d'une cellule exceljs en texte (date : AAAA-MM-JJ). */
export function texteCellule(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : `${v.getUTCFullYear()}-${deux(v.getUTCMonth() + 1)}-${deux(v.getUTCDate())}`;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((x) => x.text ?? "").join("");
    if ("result" in o) return texteCellule(o.result);
    if (typeof o.text === "string") return o.text;
    if (typeof o.hyperlink === "string" && typeof o.text !== "string") return "";
  }
  return "";
}

/** Feuilles non vides d'un classeur .xlsx (octets). */
export async function lireClasseur(octets: Uint8Array, excel: ModuleExcel): Promise<Feuille[] | ErreurLecture> {
  if (!octets.length) return "vide";
  if (octets.length > TAILLE_MAX_IMPORT) return "trop_grand";
  const wb = new excel.Workbook();
  try {
    await wb.xlsx.load(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer);
  } catch {
    return "format";
  }
  const out: Feuille[] = [];
  let derniereErreur: ErreurLecture = "vide";
  for (const ws of wb.worksheets) {
    if (ws.rowCount > LIGNES_MAX_IMPORT + 50) {
      derniereErreur = "trop_de_lignes";
      continue;
    }
    const cols = Math.min(ws.columnCount, COLONNES_MAX_IMPORT + 1);
    const brutes: string[][] = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const l: string[] = [];
      for (let c = 1; c <= cols; c++) l.push(texteCellule(row.getCell(c)?.value));
      brutes.push(l);
    }
    const t = tableauDepuis(brutes, (i) => i + 1);
    if (typeof t === "string") {
      derniereErreur = t;
      continue;
    }
    // Colonnes vides en bout de ligne retirees.
    let n = t.entetes.length;
    while (n > 0 && !t.entetes[n - 1] && t.lignes.every((l) => !String(l[n - 1] ?? "").trim())) n--;
    out.push({ nom: ws.name, entetes: t.entetes.slice(0, n), lignes: t.lignes.map((l) => l.slice(0, n)), numeros: t.numeros });
  }
  return out.length ? out : derniereErreur;
}

// ---------------------------------------------------------------------------
// Champs du CRM et association des colonnes
// ---------------------------------------------------------------------------

/** Champs du CRM qu'une colonne peut remplir (liste fermee, libelles traduits a l'ecran). */
export const CHAMPS_IMPORT = [
  "identifiant",
  "civilite",
  "prenom",
  "nom",
  "nom_complet",
  "nom_naissance",
  "email",
  "telephone",
  "mobile",
  "adresse",
  "numero",
  "rue",
  "code_postal",
  "ville",
  "pays",
  "date_naissance",
  "nationalite",
  "societe",
  "type",
  "origine",
  "notes",
  "date_creation",
  "budget_min",
  "budget_max",
  "type_bien",
  "communes",
  "surface",
  "chambres",
] as const;
export type ChampImport = (typeof CHAMPS_IMPORT)[number];
export type ChoixColonne = ChampImport | "ignorer";

export const estChampImport = (v: unknown): v is ChampImport => typeof v === "string" && (CHAMPS_IMPORT as readonly string[]).includes(v);

/** En-tete simplifie : minuscules, sans accents, sans espaces ni ponctuation. */
export function simplifierEntete(s: string): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** Synonymes (deja simplifies) des en-tetes, francais et anglais, exports Apimo compris. */
export const SYNONYMES: Readonly<Record<ChampImport, readonly string[]>> = {
  identifiant: ["id", "identifiant", "idcontact", "contactid", "numero contact", "reference", "ref", "refcontact", "referencecontact", "idapimo", "apimoid"],
  civilite: ["civilite", "titre", "title", "salutation", "genre", "gender", "civility"],
  prenom: ["prenom", "prenoms", "firstname", "first name", "givenname", "forename"],
  nom: ["nom", "lastname", "last name", "surname", "familyname", "nomdefamille"],
  nom_complet: ["name", "fullname", "nomcomplet", "contact", "nomprenom", "prenomnom", "client"],
  nom_naissance: ["nomdenaissance", "nomnaissance", "birthname", "maidenname", "nomdejeunefille"],
  email: ["email", "e mail", "mail", "courriel", "adressemail", "adresseemail", "emailaddress", "email1", "emailprincipal"],
  telephone: ["telephone", "tel", "phone", "telephonefixe", "fixe", "telfixe", "phonenumber", "telephone1", "teldomicile", "telephonedomicile", "telbureau"],
  mobile: ["mobile", "portable", "gsm", "telportable", "telephoneportable", "cellphone", "mobilephone", "cell", "telmobile", "telephonemobile"],
  adresse: ["adresse", "address", "adressecomplete", "adressepostale", "fulladdress", "domicile"],
  numero: ["numero", "no", "num", "numerorue", "numerodevoie", "housenumber", "streetnumber", "n"],
  rue: ["rue", "street", "voie", "nomdelarue", "adresse1", "address1", "streetname", "ligneadresse1"],
  code_postal: ["codepostal", "cp", "zip", "zipcode", "postalcode", "postcode", "npa"],
  ville: ["ville", "localite", "city", "town", "commune", "locality"],
  pays: ["pays", "country", "land", "paysresidence"],
  date_naissance: ["datedenaissance", "datenaissance", "naissance", "birthdate", "dateofbirth", "dob", "birthday", "nele"],
  nationalite: ["nationalite", "nationality", "citizenship"],
  societe: ["societe", "entreprise", "company", "raisonsociale", "companyname", "organisation", "organization", "employeur", "firma"],
  type: ["type", "categorie", "category", "typecontact", "typedecontact", "contacttype", "profil", "role", "qualification"],
  origine: ["origine", "source", "provenance", "canal", "leadsource", "origin", "originecontact"],
  notes: ["notes", "note", "commentaire", "commentaires", "comment", "comments", "remarque", "remarques", "observations", "description", "memo"],
  date_creation: ["datedecreation", "datecreation", "creele", "creation", "createdat", "created", "datecreated", "dateajout", "datedajout"],
  budget_min: ["budgetmin", "budgetminimum", "prixmin", "prixminimum", "minprice", "pricemin", "minbudget"],
  budget_max: ["budget", "budgetmax", "budgetmaximum", "prixmax", "prixmaximum", "maxprice", "pricemax", "maxbudget", "prix", "price"],
  type_bien: ["typedebien", "typebien", "typedebienrecherche", "typebienrecherche", "propertytype", "bien", "typedebiens", "biensrecherches", "typerecherche"],
  communes: ["communes", "communesrecherchees", "secteur", "secteurs", "localisation", "localisations", "villesrecherchees", "zone", "zones", "lieux", "lieurecherche", "searchlocation", "locations"],
  surface: ["surface", "surfacemin", "surfaceminimum", "superficie", "area", "m2", "surfacehabitable", "livingarea"],
  chambres: ["chambres", "nombredechambres", "nbchambres", "chambresmin", "bedrooms", "nombrechambres"],
};

const INDEX_SYNONYMES: Map<string, ChampImport> = (() => {
  const m = new Map<string, ChampImport>();
  for (const champ of CHAMPS_IMPORT) for (const s of SYNONYMES[champ]) {
    const k = simplifierEntete(s);
    if (!m.has(k)) m.set(k, champ);
  }
  return m;
})();

/** Champ propose pour un en-tete seul (sans tenir compte des autres colonnes). */
export function champPourEntete(entete: string): ChampImport | null {
  const k = simplifierEntete(entete);
  if (!k) return null;
  const exact = INDEX_SYNONYMES.get(k);
  if (exact) return exact;
  // En-tete compose (« Telephone mobile », « Adresse e-mail du contact ») :
  // synonyme le plus long contenu dans l'en-tete.
  let meilleur: { champ: ChampImport; n: number } | null = null;
  for (const [s, champ] of INDEX_SYNONYMES) {
    if (s.length >= 4 && k.includes(s) && (!meilleur || s.length > meilleur.n)) meilleur = { champ, n: s.length };
  }
  return meilleur?.champ ?? null;
}

/**
 * Association automatique : chaque colonne vers un champ, chaque champ une
 * seule fois (la premiere colonne qui le revendique) ; colonne inconnue ou
 * champ deja pris : « Ne pas importer ».
 */
export function associerEntetes(entetes: readonly string[]): ChoixColonne[] {
  const pris = new Set<ChampImport>();
  return entetes.map((e) => {
    const c = champPourEntete(e);
    if (!c) return "ignorer";
    if (pris.has(c)) {
      // Deuxieme telephone : vers « mobile » s'il est libre (et inversement).
      const alt: ChampImport | null = c === "telephone" ? "mobile" : c === "mobile" ? "telephone" : null;
      if (alt && !pris.has(alt)) {
        pris.add(alt);
        return alt;
      }
      return "ignorer";
    }
    pris.add(c);
    return c;
  });
}

/** Association valide : longueur egale aux en-tetes, codes connus, chaque champ une seule fois. */
export function associationValide(choix: unknown, nbColonnes: number): choix is ChoixColonne[] {
  if (!Array.isArray(choix) || choix.length !== nbColonnes) return false;
  const vus = new Set<string>();
  for (const c of choix) {
    if (c === "ignorer") continue;
    if (!estChampImport(c) || vus.has(c)) return false;
    vus.add(c);
  }
  return true;
}

/** Cellules remplies par colonne. */
export function cellulesRemplies(t: Tableau): number[] {
  return t.entetes.map((_, i) => t.lignes.filter((l) => String(l[i] ?? "").trim()).length);
}

/** Une ligne du fichier, ramenee aux colonnes associees : { champ: texte }. Cellules vides absentes. */
export type LigneBrute = { n: number; v: Partial<Record<ChampImport, string>> };

/** Lignes a envoyer au serveur : seulement les colonnes associees, textes bornes. */
export function lignesBrutes(t: Tableau, choix: readonly ChoixColonne[]): LigneBrute[] {
  return t.lignes.map((l, i) => {
    const v: Partial<Record<ChampImport, string>> = {};
    choix.forEach((c, j) => {
      if (c === "ignorer") return;
      const s = String(l[j] ?? "").trim();
      if (s) v[c] = s.slice(0, 2000);
    });
    return { n: t.numeros[i], v };
  });
}

// ---------------------------------------------------------------------------
// Type Apimo vers la liste fermee des roles
// ---------------------------------------------------------------------------

/** Roles du CRM (liste fermee, lib/conformite/listes.ts ROLES_CONTACT) et « A qualifier ». */
export const CHOIX_TYPE = ["acheteur", "vendeur", "locataire", "bailleur", "investisseur", "a_qualifier"] as const;
export type ChoixType = (typeof CHOIX_TYPE)[number];
export const estChoixType = (v: unknown): v is ChoixType => typeof v === "string" && (CHOIX_TYPE as readonly string[]).includes(v);

/** Valeurs connues (simplifiees) des types Apimo et de leurs variantes. */
const TYPES_CONNUS: Readonly<Record<string, Exclude<ChoixType, "a_qualifier">>> = {
  acquereur: "acheteur", acquereurs: "acheteur", acheteur: "acheteur", acheteurs: "acheteur", buyer: "acheteur", buyers: "acheteur", achat: "acheteur", purchaser: "acheteur", kaufer: "acheteur",
  vendeur: "vendeur", vendeurs: "vendeur", seller: "vendeur", sellers: "vendeur", vente: "vendeur", vendor: "vendeur", proprietaire: "vendeur", proprietaires: "vendeur", owner: "vendeur", mandant: "vendeur",
  locataire: "locataire", locataires: "locataire", tenant: "locataire", tenants: "locataire", location: "locataire", renter: "locataire", preneur: "locataire", mieter: "locataire",
  bailleur: "bailleur", bailleurs: "bailleur", landlord: "bailleur", proprietairebailleur: "bailleur", lessor: "bailleur", vermieter: "bailleur",
  investisseur: "investisseur", investisseurs: "investisseur", investor: "investisseur", investors: "investisseur", investissement: "investisseur",
};

/** Morceaux d'une cellule « type » (plusieurs valeurs separees par , ; / | +). */
export function morceauxType(v: string): string[] {
  return String(v ?? "")
    .split(/[,;/|+]+/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Role connu d'une valeur de type, ou null (valeur inconnue). */
export function typeConnu(valeur: string): Exclude<ChoixType, "a_qualifier"> | null {
  return TYPES_CONNUS[simplifierEntete(valeur)] ?? null;
}

/**
 * Valeurs de type trouvees dans le fichier, avec leur nombre et le choix
 * propose : role connu, sinon « A qualifier ». Cle : valeur simplifiee.
 */
export function valeursDeType(lignes: readonly LigneBrute[]): { cle: string; exemple: string; nombre: number; propose: ChoixType; connu: boolean }[] {
  const m = new Map<string, { cle: string; exemple: string; nombre: number; propose: ChoixType; connu: boolean }>();
  for (const l of lignes) {
    for (const morceau of morceauxType(l.v.type ?? "")) {
      const cle = simplifierEntete(morceau);
      if (!cle) continue;
      const x = m.get(cle);
      if (x) x.nombre++;
      else {
        const r = typeConnu(morceau);
        m.set(cle, { cle, exemple: morceau.slice(0, 60), nombre: 1, propose: r ?? "a_qualifier", connu: !!r });
      }
    }
  }
  return [...m.values()].sort((a, b) => Number(a.connu) - Number(b.connu) || b.nombre - a.nombre);
}

/** Choix des types valides : cle simplifiee vers un choix de la liste fermee. */
export function choixTypesValides(v: unknown): v is Record<string, ChoixType> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const e = Object.entries(v as Record<string, unknown>);
  return e.length <= 500 && e.every(([k, x]) => /^[a-z0-9]{1,80}$/.test(k) && estChoixType(x));
}

/** Choix pour les doublons (liste fermee). */
export const CHOIX_DOUBLON = ["completer", "ignorer"] as const;
export type ChoixDoublon = (typeof CHOIX_DOUBLON)[number];
export const estChoixDoublon = (v: unknown): v is ChoixDoublon => v === "completer" || v === "ignorer";

/** Taille d'un lot envoye au serveur pendant l'import (barre d'avancement). */
export const TAILLE_LOT_IMPORT = 40;
/** Taille d'un envoi pour l'apercu (nombres seulement en retour). */
export const TAILLE_LOT_APERCU = 1000;
