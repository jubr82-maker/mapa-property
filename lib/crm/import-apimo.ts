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

/**
 * Un tableau lu : en-tetes, lignes (cellules en texte), numero de ligne de
 * chaque ligne dans le fichier. `nombres` (classeur seulement) : pour chaque
 * ligne, colonnes dont la cellule etait un nombre (telephone abime par Excel).
 */
export type Tableau = { entetes: string[]; lignes: string[][]; numeros: number[]; nombres?: number[][] };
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

/**
 * Valeur d'une cellule exceljs en texte. Date du classeur : « AAAA-MM-JJ
 * HH:MM:SS » (heure du classeur, sans fuseau : lue ensuite comme heure de
 * Luxembourg), « AAAA-MM-JJ » si elle n'a pas d'heure.
 */
export function texteCellule(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    const jour = `${v.getUTCFullYear()}-${deux(v.getUTCMonth() + 1)}-${deux(v.getUTCDate())}`;
    const h = v.getUTCHours(), mi = v.getUTCMinutes(), s = v.getUTCSeconds();
    return h || mi || s ? `${jour} ${deux(h)}:${deux(mi)}:${deux(s)}` : jour;
  }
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
    const nombresBruts: number[][] = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const l: string[] = [];
      const nombres: number[] = [];
      for (let c = 1; c <= cols; c++) {
        const valeur = row.getCell(c)?.value;
        const v = valeur && typeof valeur === "object" && "result" in (valeur as object) ? (valeur as { result?: unknown }).result : valeur;
        if (typeof v === "number") nombres.push(c - 1);
        l.push(texteCellule(valeur));
      }
      brutes.push(l);
      nombresBruts.push(nombres);
    }
    const t = tableauDepuis(brutes, (i) => i + 1);
    if (typeof t === "string") {
      derniereErreur = t;
      continue;
    }
    // Colonnes vides en bout de ligne retirees.
    let n = t.entetes.length;
    while (n > 0 && !t.entetes[n - 1] && t.lignes.every((l) => !String(l[n - 1] ?? "").trim())) n--;
    // Numero de ligne du fichier = rang + 1 : retrouve les cellules nombres de chaque ligne gardee.
    const nombres = t.numeros.map((num) => (nombresBruts[num - 1] ?? []).filter((c) => c < n));
    out.push({ nom: ws.name, entetes: t.entetes.slice(0, n), lignes: t.lignes.map((l) => l.slice(0, n)), numeros: t.numeros, nombres });
  }
  return out.length ? out : derniereErreur;
}

// ---------------------------------------------------------------------------
// Champs du CRM et association des colonnes
// ---------------------------------------------------------------------------

/**
 * Genre du fichier (15 dec. 2026, correction) : export des DEMANDES Apimo
 * (une ligne par demande : la ligne cree ou retrouve le contact ET cree une
 * demande reliee) ou export des CONTACTS (une ligne par contact).
 */
export const GENRES_FICHIER = ["demandes", "contacts"] as const;
export type GenreFichier = (typeof GENRES_FICHIER)[number];
export const estGenreFichier = (v: unknown): v is GenreFichier => v === "demandes" || v === "contacts";

/** Champs du contact qu'une colonne peut remplir (liste fermee, libelles traduits a l'ecran). */
export const CHAMPS_CONTACT = [
  "identifiant",
  "civilite",
  "prenom",
  "nom",
  "nom_complet",
  "nom_naissance",
  "email",
  "telephone",
  "mobile",
  "langue",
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

/** Champs de la demande (export des demandes seulement). */
export const CHAMPS_DEMANDE = [
  "demande_reference",
  "agence",
  "utilisateur",
  "demande_type",
  "categorie",
  "etape",
  "origine_precise",
  "produit",
  "produit_id",
  "demande_ville",
  "demande",
  "message",
  "recue_le",
  "ouverte_le",
  "assignee_le",
  "cloturee_le",
  "creee_le",
  "maj_le",
] as const;

export const CHAMPS_IMPORT = [...CHAMPS_CONTACT, ...CHAMPS_DEMANDE] as const;
export type ChampImport = (typeof CHAMPS_IMPORT)[number];
export type ChampDemande = (typeof CHAMPS_DEMANDE)[number];

/** Champs proposes pour un genre de fichier : un export de contacts n'a pas de champ de demande. */
export function champsDuGenre(g: GenreFichier): readonly ChampImport[] {
  return g === "demandes" ? CHAMPS_IMPORT : CHAMPS_CONTACT;
}

/** Colonnes de date et heure d'une demande. */
export const CHAMPS_DATE_HEURE = ["recue_le", "ouverte_le", "assignee_le", "cloturee_le", "creee_le", "maj_le"] as const;
export type ChampDateHeure = (typeof CHAMPS_DATE_HEURE)[number];

/**
 * Destination d'une colonne : un champ, « note » (texte garde tel quel dans
 * la note d'import de la fiche, autant de colonnes que voulu), « ignorer »
 * (choix explicite de Julien), ou "" (pas encore de destination : l'import
 * reste bloque tant qu'une colonne remplie est dans ce cas).
 */
export type ChoixColonne = ChampImport | "note" | "ignorer" | "";

export const estChampImport = (v: unknown): v is ChampImport => typeof v === "string" && (CHAMPS_IMPORT as readonly string[]).includes(v);

/** En-tete simplifie : minuscules, sans accents, sans espaces ni ponctuation. */
export function simplifierEntete(s: string): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Les 26 colonnes de l'export des demandes Apimo, dans l'ordre du fichier,
 * avec leur champ. Reconnues par leur en-tete EXACT (accents et majuscules
 * pres) : « Reference » est la reference de la demande, « Contact Reference »
 * celle du contact ; « Ville » est la ville du bien ou de la demande, pas
 * l'adresse du contact.
 */
export const COLONNES_APIMO_DEMANDES: readonly (readonly [string, ChampImport])[] = [
  ["Référence", "demande_reference"],
  ["Agence", "agence"],
  ["Utilisateur", "utilisateur"],
  ["Type", "demande_type"],
  ["Catégorie", "categorie"],
  ["Étape", "etape"],
  ["Origine", "origine"],
  ["Origine précise", "origine_precise"],
  ["Contact Référence", "identifiant"],
  ["Nom de famille", "nom"],
  ["Prénom", "prenom"],
  ["e-mail", "email"],
  ["Téléphone", "telephone"],
  ["Mobile", "mobile"],
  ["Langue", "langue"],
  ["Produit", "produit"],
  ["Produit ID", "produit_id"],
  ["Ville", "demande_ville"],
  ["Demande", "demande"],
  ["Received at", "recue_le"],
  ["Ouvert le", "ouverte_le"],
  ["Assign at", "assignee_le"],
  ["Closed at", "cloturee_le"],
  ["Créé le", "creee_le"],
  ["Mise à jour le", "maj_le"],
  ["Message", "message"],
];
const EXACTS_DEMANDES = new Map(COLONNES_APIMO_DEMANDES.map(([e, c]) => [simplifierEntete(e), c]));
/** En-tetes propres a l'export des demandes (absents d'un export de contacts). */
const MARQUES_DEMANDES = ["reference", "contactreference", "origineprecise", "etape", "produitid", "receivedat", "assignat", "closedat", "ouvertle", "message", "demande"];

/**
 * Genre du fichier d'apres ses colonnes : export des demandes si la colonne
 * « Contact Reference » est la et au moins 4 autres colonnes propres aux
 * demandes ; sinon export de contacts. Julien peut changer ce choix.
 */
export function genreDepuisEntetes(entetes: readonly string[]): GenreFichier {
  const k = new Set(entetes.map(simplifierEntete));
  const marques = MARQUES_DEMANDES.filter((m) => k.has(m)).length;
  return k.has("contactreference") && marques >= 5 ? "demandes" : "contacts";
}

/** Synonymes (deja simplifies) des en-tetes, francais et anglais, exports Apimo compris. */
export const SYNONYMES: Readonly<Record<ChampImport, readonly string[]>> = {
  identifiant: ["id", "identifiant", "idcontact", "contactid", "numero contact", "reference", "ref", "refcontact", "referencecontact", "contactreference", "idapimo", "apimoid", "referenceapimo"],
  civilite: ["civilite", "titre", "title", "salutation", "genre", "gender", "civility"],
  prenom: ["prenom", "prenoms", "firstname", "first name", "givenname", "forename"],
  nom: ["nom", "lastname", "last name", "surname", "familyname", "nomdefamille"],
  nom_complet: ["name", "fullname", "nomcomplet", "contact", "nomprenom", "prenomnom", "client"],
  nom_naissance: ["nomdenaissance", "nomnaissance", "birthname", "maidenname", "nomdejeunefille"],
  email: ["email", "e mail", "mail", "courriel", "adressemail", "adresseemail", "emailaddress", "email1", "emailprincipal"],
  telephone: ["telephone", "tel", "phone", "telephonefixe", "fixe", "telfixe", "phonenumber", "telephone1", "teldomicile", "telephonedomicile", "telbureau"],
  mobile: ["mobile", "portable", "gsm", "telportable", "telephoneportable", "cellphone", "mobilephone", "cell", "telmobile", "telephonemobile"],
  langue: ["langue", "language", "sprache", "languecontact", "languedecontact", "langueparlee", "lang"],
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
  // Demande (export des demandes ; en-tetes exacts d'abord, voir COLONNES_APIMO_DEMANDES)
  demande_reference: ["referencedemande", "refdemande", "demandeid", "requestid", "requestreference"],
  agence: ["agence", "agency", "agentur"],
  utilisateur: ["utilisateur", "user", "agent", "negociateur", "conseiller", "assigneto", "assignedto"],
  demande_type: ["typedemande", "typededemande", "requesttype"],
  categorie: ["categoriedemande", "requestcategory"],
  etape: ["etape", "step", "stage", "statut", "status"],
  origine_precise: ["origineprecise", "sourceprecise", "detailorigine", "origindetail"],
  produit: ["produit", "product", "annonce", "listing", "biendemande"],
  produit_id: ["produitid", "productid", "idproduit", "idannonce", "listingid"],
  demande_ville: ["villedemande", "villebien", "villeduproduit"],
  demande: ["demande", "request", "objetdemande"],
  message: ["message", "messages", "messageclient"],
  recue_le: ["receivedat", "recuele", "recule", "datereception", "received"],
  ouverte_le: ["ouvertle", "ouvertele", "openedat", "opened"],
  assignee_le: ["assignat", "assigneele", "assignedat", "assignele"],
  cloturee_le: ["closedat", "clotureele", "cloturele", "fermele", "closed"],
  creee_le: ["creeele", "createdatdemande"],
  maj_le: ["miseajourle", "majle", "updatedat", "modifiele", "dernieremodification"],
};

function indexSynonymes(champs: readonly ChampImport[]): Map<string, ChampImport> {
  const m = new Map<string, ChampImport>();
  for (const champ of champs) for (const s of SYNONYMES[champ]) {
    const k = simplifierEntete(s);
    if (!m.has(k)) m.set(k, champ);
  }
  return m;
}
const INDEX_PAR_GENRE: Record<GenreFichier, Map<string, ChampImport>> = {
  contacts: indexSynonymes(CHAMPS_CONTACT),
  demandes: indexSynonymes(CHAMPS_IMPORT),
};

/** Champ propose pour un en-tete seul (sans tenir compte des autres colonnes). */
export function champPourEntete(entete: string, genre: GenreFichier = "contacts"): ChampImport | null {
  const k = simplifierEntete(entete);
  if (!k) return null;
  if (genre === "demandes") {
    const exact = EXACTS_DEMANDES.get(k);
    if (exact) return exact;
  }
  const index = INDEX_PAR_GENRE[genre];
  const exact = index.get(k);
  if (exact) return exact;
  // En-tete compose (« Telephone mobile », « Adresse e-mail du contact ») :
  // synonyme le plus long contenu dans l'en-tete.
  let meilleur: { champ: ChampImport; n: number } | null = null;
  for (const [s, champ] of index) {
    if (s.length >= 4 && k.includes(s) && (!meilleur || s.length > meilleur.n)) meilleur = { champ, n: s.length };
  }
  return meilleur?.champ ?? null;
}

/**
 * Association automatique : chaque colonne vers un champ, chaque champ une
 * seule fois (la premiere colonne qui le revendique). Colonne inconnue ou
 * champ deja pris : AUCUNE destination ("") ; Julien choisit (champ, note
 * d'import ou « Ne pas importer »). Rien n'est ecarte sans son choix.
 */
export function associerEntetes(entetes: readonly string[], genre: GenreFichier = "contacts"): ChoixColonne[] {
  const pris = new Set<ChampImport>();
  return entetes.map((e) => {
    const c = champPourEntete(e, genre);
    if (!c) return "";
    if (pris.has(c)) {
      // Deuxieme telephone : vers « mobile » s'il est libre (et inversement).
      const alt: ChampImport | null = c === "telephone" ? "mobile" : c === "mobile" ? "telephone" : null;
      if (alt && !pris.has(alt)) {
        pris.add(alt);
        return alt;
      }
      return "";
    }
    pris.add(c);
    return c;
  });
}

/** Association valide : longueur egale aux en-tetes, codes du genre, chaque champ une seule fois. */
export function associationValide(choix: unknown, nbColonnes: number, genre: GenreFichier = "demandes"): choix is ChoixColonne[] {
  if (!Array.isArray(choix) || choix.length !== nbColonnes) return false;
  const permis = new Set<string>(champsDuGenre(genre));
  const vus = new Set<string>();
  for (const c of choix) {
    if (c === "ignorer" || c === "note" || c === "") continue;
    if (!permis.has(c) || vus.has(c)) return false;
    vus.add(c);
  }
  return true;
}

/** Cellules remplies par colonne. */
export function cellulesRemplies(t: Tableau): number[] {
  return t.entetes.map((_, i) => t.lignes.filter((l) => String(l[i] ?? "").trim()).length);
}

/** Colonnes remplies sans destination : l'import reste bloque tant qu'il en reste. */
export function colonnesSansDestination(t: Tableau, choix: readonly ChoixColonne[]): number[] {
  const remplies = cellulesRemplies(t);
  return t.entetes.map((_, i) => i).filter((i) => remplies[i] > 0 && !choix[i]);
}

/**
 * Une ligne du fichier, ramenee aux colonnes associees : { champ: texte }.
 * Cellules vides absentes. `x` : champs dont la cellule etait un NOMBRE dans
 * le classeur (telephone abime par Excel). `notes` : colonnes envoyees vers
 * la note d'import (en-tete et texte).
 */
export type LigneBrute = { n: number; v: Partial<Record<ChampImport, string>>; x?: ChampImport[]; notes?: { e: string; v: string }[] };

/** Lignes a envoyer au serveur : seulement les colonnes associees, textes bornes. */
export function lignesBrutes(t: Tableau, choix: readonly ChoixColonne[]): LigneBrute[] {
  return t.lignes.map((l, i) => {
    const v: Partial<Record<ChampImport, string>> = {};
    const x: ChampImport[] = [];
    const notes: { e: string; v: string }[] = [];
    choix.forEach((c, j) => {
      if (c === "ignorer" || c === "") return;
      const s = String(l[j] ?? "").trim();
      if (!s) return;
      if (c === "note") {
        notes.push({ e: (t.entetes[j] || String(j + 1)).slice(0, 80), v: s.slice(0, 2000) });
        return;
      }
      v[c] = s.slice(0, c === "message" || c === "demande" || c === "notes" ? 8000 : 2000);
      if (t.nombres?.[i]?.includes(j)) x.push(c);
    });
    const b: LigneBrute = { n: t.numeros[i], v };
    if (x.length) b.x = x;
    if (notes.length) b.notes = notes;
    return b;
  });
}

// ---------------------------------------------------------------------------
// Dates et heures (fuseau Europe/Luxembourg quand le fichier n'en donne pas)
// ---------------------------------------------------------------------------

const FUSEAU = "Europe/Luxembourg";
const FORMAT_LUX = new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Heure de Luxembourg d'un instant : annee, mois, jour, heure, minute, seconde. */
function partiesLux(ms: number): [number, number, number, number, number, number] {
  const p = Object.fromEntries(FORMAT_LUX.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return [Number(p.year), Number(p.month), Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)];
}

/** Instant d'une heure de Luxembourg (heure d'ete et d'hiver gerees par Intl). */
function depuisHeureLux(a: number, m: number, j: number, h: number, mi: number, s: number): number {
  const voulu = Date.UTC(a, m - 1, j, h, mi, s);
  let t = voulu;
  for (let i = 0; i < 3; i++) {
    const [pa, pm, pj, ph, pmi, ps] = partiesLux(t);
    const vu = Date.UTC(pa, pm - 1, pj, ph, pmi, ps);
    if (vu === voulu) break;
    t += voulu - vu;
  }
  return t;
}

export type DateHeure = { iso: string; jour: string; heure: string | null };

const valide = (a: number, m: number, j: number, h: number, mi: number, s: number) => {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || j < 1 || j > 31 || h > 23 || mi > 59 || s > 59) return false;
  return new Date(Date.UTC(a, m - 1, j)).getUTCMonth() === m - 1;
};

/**
 * Date ET heure d'une cellule : date native du classeur (lue comme
 * « AAAA-MM-JJ HH:MM:SS »), texte ISO (avec ou sans fuseau), « jj/mm/aaaa
 * hh:mm(:ss) », « jj/mm/aaaa », numero de jour Excel. Sans fuseau : heure de
 * Luxembourg. `iso` : instant enregistre ; `jour` (JJ/MM/AAAA) et `heure`
 * (HH:MM, null si la cellule n'en a pas) : heure de Luxembourg, pour l'ecran.
 */
export function lireDateHeure(v: string | null | undefined): DateHeure | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let a: number, m: number, j: number;
  let h = 0, mi = 0, se = 0;
  let avecHeure = false;
  let zone: string | null = null;
  let x = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
  if (x) {
    [a, m, j] = [Number(x[1]), Number(x[2]), Number(x[3])];
    if (x[4] !== undefined) [h, mi, se, avecHeure] = [Number(x[4]), Number(x[5]), Number(x[6] ?? 0), true];
    zone = x[7] ?? null;
  } else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:(?:\s+|\s*[T,]\s*|\s+à\s+)(\d{1,2})[:h](\d{2})(?::(\d{2}))?)?$/i.exec(s))) {
    [j, m, a] = [Number(x[1]), Number(x[2]), Number(x[3])];
    if (x[4] !== undefined) [h, mi, se, avecHeure] = [Number(x[4]), Number(x[5]), Number(x[6] ?? 0), true];
  } else if (/^\d{5}([.,]\d+)?$/.test(s)) {
    // Numero de jour Excel (1900) : heure de Luxembourg dans la partie decimale.
    const n = Number(s.replace(",", "."));
    if (n < 1000 || n > 80000) return null;
    const ms = Math.round((n - Math.floor(n)) * 86400) * 1000;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000 + ms);
    [a, m, j, h, mi, se] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
    avecHeure = ms > 0;
  } else return null;
  if (!valide(a, m, j, h, mi, se)) return null;
  let t: number;
  if (zone) {
    const z = zone.toUpperCase() === "Z" ? 0 : (() => {
      const zz = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone)!;
      return (zz[1] === "-" ? -1 : 1) * (Number(zz[2]) * 60 + Number(zz[3] ?? 0));
    })();
    t = Date.UTC(a, m - 1, j, h, mi, se) - z * 60_000;
  } else t = depuisHeureLux(a, m, j, h, mi, se);
  const [la, lm, lj, lh, lmi] = partiesLux(t);
  const d2 = (n: number) => String(n).padStart(2, "0");
  return { iso: new Date(t).toISOString(), jour: `${d2(lj)}/${d2(lm)}/${la}`, heure: avecHeure ? `${d2(lh)}:${d2(lmi)}` : null };
}

/** Premiere valeur remplie d'une colonne et sa lecture (ecran de l'etape 2). */
export function premiereDate(t: Tableau, colonne: number): { brut: string; lu: DateHeure | null } | null {
  for (const l of t.lignes) {
    const s = String(l[colonne] ?? "").trim();
    if (s) return { brut: s.slice(0, 60), lu: lireDateHeure(s) };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Langue du contact
// ---------------------------------------------------------------------------

/** Langues du CRM (lib/conformite/listes.ts LANGUES). */
export const LANGUES_IMPORT = ["fr", "en", "de", "lb"] as const;
export type LangueImport = (typeof LANGUES_IMPORT)[number];
export const estLangueImport = (v: unknown): v is LangueImport => v === "fr" || v === "en" || v === "de" || v === "lb";

/** Valeurs reconnues (majuscules, accents et espaces ignores). */
const MOTS_LANGUE: Readonly<Record<string, LangueImport>> = {
  fr: "fr", francais: "fr", french: "fr", franzosisch: "fr", fra: "fr", fre: "fr",
  en: "en", anglais: "en", english: "en", englisch: "en", eng: "en",
  de: "de", allemand: "de", german: "de", deutsch: "de", ger: "de", deu: "de",
  // E-mails clients (16 dec. 2026) : luxembourgeois.
  lb: "lb", luxembourgeois: "lb", letzebuergesch: "lb", luxembourgish: "lb", luxemburgisch: "lb", ltz: "lb",
};

/** Langue reconnue d'une valeur du fichier, ou null (valeur a confier a Julien). */
export function langueConnue(v: string | null | undefined): LangueImport | null {
  return MOTS_LANGUE[simplifierEntete(String(v ?? ""))] ?? null;
}

/** Valeur de la colonne Langue vers sa cle (simplifiee). */
export const cleLangue = (v: string) => simplifierEntete(v);

/**
 * Valeurs de la colonne Langue : nombre de lignes, langue reconnue ou null.
 * Les non reconnues d'abord (portugais, italien, luxembourgeois...).
 */
export function valeursDeLangue(lignes: readonly LigneBrute[]): { cle: string; exemple: string; nombre: number; connue: LangueImport | null }[] {
  const m = new Map<string, { cle: string; exemple: string; nombre: number; connue: LangueImport | null }>();
  for (const l of lignes) {
    const s = String(l.v.langue ?? "").trim();
    const cle = cleLangue(s);
    if (!cle) continue;
    const x = m.get(cle);
    if (x) x.nombre++;
    else m.set(cle, { cle, exemple: s.slice(0, 60), nombre: 1, connue: langueConnue(s) });
  }
  return [...m.values()].sort((a, b) => Number(!!a.connue) - Number(!!b.connue) || b.nombre - a.nombre);
}

/** Choix de Julien pour les langues non reconnues : cle vers fr, en ou de. */
export function choixLanguesValides(v: unknown): v is Record<string, LangueImport> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const e = Object.entries(v as Record<string, unknown>);
  return e.length <= 200 && e.every(([k, x]) => /^[a-z0-9]{1,80}$/.test(k) && estLangueImport(x));
}

// ---------------------------------------------------------------------------
// Listes fermees des demandes (construites depuis les valeurs du fichier)
// ---------------------------------------------------------------------------

/** Listes de la demande : type, categorie, etape, origine, origine precise. */
export const LISTES_DEMANDE = ["type", "categorie", "etape", "origine", "origine_precise"] as const;
export type ListeDemande = (typeof LISTES_DEMANDE)[number];
export const estListeDemande = (v: unknown): v is ListeDemande => typeof v === "string" && (LISTES_DEMANDE as readonly string[]).includes(v);
/** Champ du fichier de chaque liste. */
export const CHAMP_DE_LISTE: Readonly<Record<ListeDemande, ChampImport>> = { type: "demande_type", categorie: "categorie", etape: "etape", origine: "origine", origine_precise: "origine_precise" };
/** Choix « garder comme nouvelle valeur de la liste ». */
export const NOUVELLE_VALEUR = "+";

/** Valeur d'une liste telle qu'enregistree : espaces reduits, 120 caracteres au plus. */
export const valeurListe = (v: string | null | undefined): string | null => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return s || null;
};
/** Cle d'une valeur de liste : simplifiee (majuscules, accents, espaces ignores). */
export const cleValeur = (v: string): string => simplifierEntete(v) || v.trim().toLowerCase().slice(0, 80);

export type ValeurDeListe = { cle: string; exemple: string; nombre: number; connue: string | null };

/**
 * Valeurs d'une liste trouvees dans le fichier, avec leur nombre et la
 * valeur du CRM qui leur correspond deja (null : inconnue, a associer ou a
 * garder comme nouvelle valeur). Inconnues d'abord.
 */
export function valeursDeListe(lignes: readonly LigneBrute[], liste: ListeDemande, connues: readonly string[]): ValeurDeListe[] {
  const crm = new Map(connues.map((c) => [cleValeur(c), c]));
  const champ = CHAMP_DE_LISTE[liste];
  const m = new Map<string, ValeurDeListe>();
  for (const l of lignes) {
    const s = valeurListe(l.v[champ]);
    if (!s) continue;
    const cle = cleValeur(s);
    const x = m.get(cle);
    if (x) x.nombre++;
    else m.set(cle, { cle, exemple: s, nombre: 1, connue: crm.get(cle) ?? null });
  }
  return [...m.values()].sort((a, b) => Number(!!a.connue) - Number(!!b.connue) || b.nombre - a.nombre);
}

/** Choix pour les listes : liste, puis cle de la valeur vers une valeur du CRM ou NOUVELLE_VALEUR. */
export type ChoixListes = Partial<Record<ListeDemande, Record<string, string>>>;
export function choixListesValides(v: unknown): v is ChoixListes {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  for (const [liste, choix] of Object.entries(v as Record<string, unknown>)) {
    if (!estListeDemande(liste) || !choix || typeof choix !== "object" || Array.isArray(choix)) return false;
    const e = Object.entries(choix as Record<string, unknown>);
    if (e.length > 1000) return false;
    if (!e.every(([k, x]) => typeof k === "string" && k.length >= 1 && k.length <= 80 && typeof x === "string" && x.length >= 1 && x.length <= 120)) return false;
  }
  return true;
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
