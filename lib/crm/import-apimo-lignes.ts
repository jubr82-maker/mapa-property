// Import Apimo (15 dec. 2026) : une ligne du fichier vers une saisie de
// contact (meme forme que le formulaire contact, lib/crm/contacts.ts
// SaisieComplete). Fonctions pures, sans base ni reseau : appelees par le
// serveur (actions d'import) et par les tests.
//   - adresse en un bloc decoupee en numero et rue, code postal, ville, pays ;
//   - telephones lus avec libphonenumber-js et lib/geo/indicatifs.ts : lus,
//     corriges (abimes par Excel) ou « a verifier » (importes tels quels,
//     signales sur la fiche) ; pays par defaut choisi pour les numeros sans
//     indicatif ;
//   - langue lue dans le fichier (jamais imposee) ; demande de la ligne
//     (export des demandes) avec ses dates et heures ;
//   - une valeur non reconnue est gardee dans la note de la fiche ;
//   - type Apimo vers la liste fermee des roles (inconnu : « A qualifier ») ;
//   - criteres de recherche vers la recherche du contact ;
//   - erreurs : un code et le champ, JAMAIS la valeur.
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.
import { codePaysDepuisNom, estCodePays, nomPays } from "@/lib/geo/pays";
import { combinerNumero, decouperNumero, INDICATIFS } from "@/lib/geo/indicatifs";
// Version « core » avec les metadonnees passees explicitement (comme lib/conformite/chiffrement.ts).
import { Metadata, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/core";
import metadata from "libphonenumber-js/min/metadata";
import { LU_COMMUNES, LU_LOCALITIES } from "@/lib/geo/lu-localities";
import { sansAccents } from "@/lib/conformite/noms";
import { CRM_SEARCH_TYPES, type CrmSearchType } from "@/lib/taxonomy/property-types";
import { adresseEnLigne, codePostalLu, type Adresse, type FicheComplete } from "@/lib/crm/fiche";
import { validerAdresse, villesDuCodePostal } from "@/lib/crm/fiche-adresse";
import {
  CHAMP_DE_LISTE, cleLangue, cleValeur, langueConnue, LISTES_DEMANDE, lireDateHeure, morceauxType, NOUVELLE_VALEUR, simplifierEntete, typeConnu, valeurListe,
  type ChampDateHeure, type ChampImport, type ChoixListes, type ChoixType, type GenreFichier, type LangueImport, type LigneBrute, type ListeDemande,
} from "@/lib/crm/import-apimo";
import type { RoleContact, TypeBienRecherche } from "@/lib/conformite/listes";

export type ProblemeLigne = { champ: ChampImport; code: string };

/** Saisie de contact issue d'une ligne (forme de SaisieComplete, sans dependance serveur). */
export type SaisieImport = {
  type_contact: "personne_physique" | "societe";
  nom: string;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  adresse4?: Adresse;
  langue: LangueImport;
  source: "import_apimo";
  roles: RoleContact[];
  projet: "achat" | "location" | null;
  types_bien: TypeBienRecherche[];
  communes: string[];
  chambres_min: number | null;
  budget_min: number | null;
  budget_max: number | null;
  fiche: FicheComplete;
};

/** Lecture des numeros d'une ligne (codes seulement : jamais le numero). */
export type EtatTelephone = { champ: "telephone" | "mobile"; etat: "lu" | "corrige" | "a_verifier" };

/** Demande d'une ligne (export des demandes) : valeurs en clair, chiffrees a l'ecriture (message, demande). */
export type DemandePreparee = {
  /** Reference Apimo de la demande ; absente : empreinte de la ligne (rejouable). */
  reference: string | null;
  agence: string | null;
  utilisateur: string | null;
  type: string | null;
  categorie: string | null;
  etape: string | null;
  origine: string | null;
  origine_precise: string | null;
  produit: string | null;
  produit_id: string | null;
  ville: string | null;
  demande: string | null;
  langue_origine: string | null;
  message: string | null;
  recue_le: string | null;
  ouverte_le: string | null;
  assignee_le: string | null;
  cloturee_le: string | null;
  creee_le: string | null;
  maj_le: string | null;
  /** Valeurs ajoutees aux listes fermees par cette ligne. */
  nouvelles: { liste: ListeDemande; valeur: string }[];
};

export type LignePreparee = {
  n: number;
  etat: "ok" | "vide" | "erreur";
  erreurs: ProblemeLigne[];
  avertissements: ProblemeLigne[];
  saisie: SaisieImport | null;
  /** Reference Apimo du contact (colonne « Contact Reference »), pour reconnaitre le contact. */
  identifiant: string | null;
  /** Texte de la note d'import (chiffre a l'ecriture), ou null. */
  note: string | null;
  a_qualifier: boolean;
  /** Numeros lus, corriges (Excel) ou a verifier. */
  telephones: EtatTelephone[];
  /** Le numero enregistre est a verifier (importe tel quel, signale sur la fiche). */
  telephone_a_verifier: boolean;
  /** Formes internationales des numeros (telephone et mobile) : doublons. */
  internationaux: string[];
  /** Origine de la langue : colonne du fichier, choix de Julien pour une valeur inconnue, langue par defaut. */
  langue_de: "fichier" | "choix" | "defaut";
  demande: DemandePreparee | null;
};

/** Libelles de la note d'import (traduits par l'appelant). */
export type LibellesNote = {
  titre: string;
  notes: string;
  societe: string;
  origine: string;
  date_creation: string;
  surface: string;
  autre_telephone: string;
  communes_inconnues: string;
  adresse_non_verifiee: string;
  type_a_qualifier: string;
  telephone_a_verifier: string;
  /** Libelles des champs (admin_import.champs), pour une valeur gardee dans la note. */
  champs: Partial<Record<ChampImport, string>>;
};

export type OptionsLigne = {
  /** Pays des numeros sans indicatif (code ISO), Luxembourg par defaut. */
  paysDefaut: string;
  /** Choix de Julien pour chaque valeur de type (cle simplifiee). */
  types: Record<string, ChoixType>;
  libelles: LibellesNote;
  /** Genre du fichier (demandes ou contacts) ; contacts par defaut. */
  genre?: GenreFichier;
  /** Langue des valeurs non reconnues de la colonne Langue (cle simplifiee vers fr, en, de). */
  langues?: Record<string, LangueImport>;
  /** Langue des contacts sans valeur dans la colonne Langue (ou sans colonne Langue). */
  langueDefaut?: LangueImport;
  /** Valeurs des listes fermees deja dans le CRM. */
  listesConnues?: Partial<Record<ListeDemande, readonly string[]>>;
  /** Choix pour les valeurs inconnues des listes : valeur du CRM ou NOUVELLE_VALEUR. */
  listes?: ChoixListes;
};

/** Langue d'une ligne : reconnue, choisie par Julien, sinon la langue par defaut. */
export function langueDeLigne(v: string | null | undefined, opts: Pick<OptionsLigne, "langues" | "langueDefaut">): { langue: LangueImport; de: LignePreparee["langue_de"]; inconnue: boolean } {
  const s = String(v ?? "").trim();
  const defaut = opts.langueDefaut ?? "fr";
  if (!s) return { langue: defaut, de: "defaut", inconnue: false };
  const connue = langueConnue(s);
  if (connue) return { langue: connue, de: "fichier", inconnue: false };
  const choisie = opts.langues?.[cleLangue(s)];
  return choisie ? { langue: choisie, de: "choix", inconnue: false } : { langue: defaut, de: "defaut", inconnue: true };
}

/**
 * Valeur d'une liste fermee : celle du CRM qui lui correspond, sinon le choix
 * de Julien (valeur du CRM ou nouvelle valeur), sinon nouvelle valeur.
 */
export function valeurDeListe(liste: ListeDemande, brut: string | null | undefined, opts: Pick<OptionsLigne, "listesConnues" | "listes">): { valeur: string; nouvelle: boolean } | null {
  const s = valeurListe(brut);
  if (!s) return null;
  const cle = cleValeur(s);
  const connues = opts.listesConnues?.[liste] ?? [];
  const deja = connues.find((c) => cleValeur(c) === cle);
  if (deja) return { valeur: deja, nouvelle: false };
  const choix = opts.listes?.[liste]?.[cle];
  if (choix && choix !== NOUVELLE_VALEUR) {
    const cible = connues.find((c) => c === choix);
    if (cible) return { valeur: cible, nouvelle: false };
  }
  return { valeur: s, nouvelle: true };
}

const LONGUEUR_MAX = 300;
const t = (v: string | undefined | null) => (typeof v === "string" && v.replace(/\s+/g, " ").trim() ? v.replace(/\s+/g, " ").trim() : null);

// ---------------------------------------------------------------------------
// Valeurs simples
// ---------------------------------------------------------------------------

const deux = (n: number) => String(n).padStart(2, "0");

/** Date en AAAA-MM-JJ : « 15/03/1980 », « 15.03.1980 », « 1980-03-15 », numero de jour Excel ; sinon null. */
export function dateIso(v: string | null | undefined): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let a: number, m: number, j: number;
  let x = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (x) [a, m, j] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s.*)?$/.exec(s))) [j, m, a] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/.exec(s))) {
    const aa = Number(x[3]);
    [j, m, a] = [Number(x[1]), Number(x[2]), aa > 30 ? 1900 + aa : 2000 + aa];
  } else if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Jour Excel (1900) : 1 = 1900-01-01, avec le faux 29/02/1900.
    const n = Math.floor(Number(s));
    if (n < 1000 || n > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000);
    [a, m, j] = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  } else return null;
  if (a < 1880 || a > 2100 || m < 1 || m > 12 || j < 1 || j > 31) return null;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCMonth() !== m - 1) return null;
  return `${a}-${deux(m)}-${deux(j)}`;
}

/** Civilite : « M. », « Mr », « Monsieur », « Herr » ; « Mme », « Mrs », « Madame », « Frau » ; autre : null. */
export function civilite(v: string | null | undefined): "madame" | "monsieur" | null {
  const k = simplifierEntete(String(v ?? ""));
  if (["m", "mr", "monsieur", "mister", "herr", "sir", "mm", "messieurs"].includes(k)) return "monsieur";
  if (["mme", "mrs", "ms", "madame", "frau", "mlle", "mademoiselle", "miss", "mmes"].includes(k)) return "madame";
  return null;
}

/** Adjectifs de nationalite courants (francais, anglais, allemand), simplifies, vers le code ISO. */
const NATIONALITES: Record<string, string> = {
  luxembourgeois: "LU", luxembourgeoise: "LU", luxembourgish: "LU", luxemburgisch: "LU", luxemburger: "LU",
  francais: "FR", francaise: "FR", french: "FR", franzosisch: "FR",
  belge: "BE", belgian: "BE", belgisch: "BE",
  allemand: "DE", allemande: "DE", german: "DE", deutsch: "DE", deutsche: "DE",
  portugais: "PT", portugaise: "PT", portuguese: "PT", portugiesisch: "PT",
  italien: "IT", italienne: "IT", italian: "IT", italienisch: "IT",
  espagnol: "ES", espagnole: "ES", spanish: "ES", spanisch: "ES",
  neerlandais: "NL", neerlandaise: "NL", hollandais: "NL", hollandaise: "NL", dutch: "NL", niederlandisch: "NL",
  britannique: "GB", british: "GB", anglais: "GB", anglaise: "GB", britisch: "GB",
  americain: "US", americaine: "US", american: "US", amerikanisch: "US",
  suisse: "CH", swiss: "CH", schweizerisch: "CH",
  autrichien: "AT", autrichienne: "AT", austrian: "AT", osterreichisch: "AT",
  polonais: "PL", polonaise: "PL", polish: "PL", polnisch: "PL",
  roumain: "RO", roumaine: "RO", romanian: "RO", rumanisch: "RO",
  grec: "GR", grecque: "GR", greek: "GR", griechisch: "GR",
  irlandais: "IE", irlandaise: "IE", irish: "IE", irisch: "IE",
  danois: "DK", danoise: "DK", danish: "DK", danisch: "DK",
  suedois: "SE", suedoise: "SE", swedish: "SE", schwedisch: "SE",
  capverdien: "CV", capverdienne: "CV", capeverdean: "CV",
  bresilien: "BR", bresilienne: "BR", brazilian: "BR", brasilianisch: "BR",
  chinois: "CN", chinoise: "CN", chinese: "CN", chinesisch: "CN",
  indien: "IN", indienne: "IN", indian: "IN", indisch: "IN",
  russe: "RU", russian: "RU", russisch: "RU",
  ukrainien: "UA", ukrainienne: "UA", ukrainian: "UA", ukrainisch: "UA",
  marocain: "MA", marocaine: "MA", moroccan: "MA", marokkanisch: "MA",
  tunisien: "TN", tunisienne: "TN", tunisian: "TN",
  algerien: "DZ", algerienne: "DZ", algerian: "DZ",
  turc: "TR", turque: "TR", turkish: "TR", turkisch: "TR",
  hongrois: "HU", hongroise: "HU", hungarian: "HU", ungarisch: "HU",
  tcheque: "CZ", czech: "CZ", tschechisch: "CZ",
  slovaque: "SK", slovak: "SK", slowakisch: "SK",
  bulgare: "BG", bulgarian: "BG", bulgarisch: "BG",
  croate: "HR", croatian: "HR", kroatisch: "HR",
  serbe: "RS", serbian: "RS", serbisch: "RS",
  finlandais: "FI", finlandaise: "FI", finnish: "FI", finnisch: "FI",
  norvegien: "NO", norvegienne: "NO", norwegian: "NO", norwegisch: "NO",
  canadien: "CA", canadienne: "CA", canadian: "CA", kanadisch: "CA",
};

/** Nationalites d'une cellule (plusieurs possibles) : codes ISO reconnus, et nombre de valeurs non reconnues. */
export function nationalites(v: string | null | undefined): { codes: string[]; inconnues: number } {
  const codes: string[] = [];
  let inconnues = 0;
  for (const m of String(v ?? "").split(/[,;/|]+/).map((x) => x.trim()).filter(Boolean)) {
    const c = NATIONALITES[simplifierEntete(m)] ?? codePaysDepuisNom(m);
    if (c && estCodePays(c)) {
      if (!codes.includes(c)) codes.push(c);
    } else inconnues++;
  }
  return { codes: codes.slice(0, 5), inconnues };
}

/** Pays (nom ou code) vers code ISO ; inconnu : null. */
export function paysDe(v: string | null | undefined): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const c = codePaysDepuisNom(s) ?? NATIONALITES[simplifierEntete(s)] ?? null;
  return c && estCodePays(c) ? c : null;
}

/** Montant : « 450 000 € », « 450.000 », « 450000,50 », « 450k » ; sinon null. */
export function montantDe(v: string | null | undefined): number | null {
  let s = String(v ?? "").replace(/[\s  ]/g, "").replace(/(eur|euros?|€)/gi, "").trim();
  if (!s) return null;
  let mult = 1;
  if (/k$/i.test(s)) {
    mult = 1000;
    s = s.slice(0, -1);
  } else if (/m$/i.test(s)) {
    mult = 1_000_000;
    s = s.slice(0, -1);
  }
  if (/^\d{1,3}([.'’]\d{3})+([,]\d{1,2})?$/.test(s)) s = s.replace(/[.'’]/g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * mult);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? n : null;
}

/** Budget : un montant, ou une fourchette « 300 000 - 450 000 » (min et max). */
export function budgetDe(v: string | null | undefined): { min: number | null; max: number | null } | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const f = /^(.+?)\s*(?:-|à|a|to|bis)\s*(.+)$/i.exec(s);
  if (f) {
    const a = montantDe(f[1]);
    const b = montantDe(f[2]);
    if (a !== null && b !== null) return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const m = montantDe(s);
  return m === null ? null : { min: null, max: m };
}

/** Nombre de chambres : « 3 », « 3+ », « 3 chambres » ; 0 a 20, sinon null. */
export function chambresDe(v: string | null | undefined): number | null {
  const m = /^\s*(\d{1,2})/.exec(String(v ?? ""));
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= 20 ? n : null;
}

/** Codes de type de la source unique (CRM_SEARCH_TYPES, lib/taxonomy/property-types.ts). */
const TYPE = Object.fromEntries(CRM_SEARCH_TYPES.map((t) => [t, t])) as { readonly [K in CrmSearchType]: K };
const MOTS_BIEN: Record<string, TypeBienRecherche> = {
  maison: TYPE.maison, maisons: TYPE.maison, house: TYPE.maison, villa: TYPE.maison, haus: TYPE.maison, pavillon: TYPE.maison, fermette: TYPE.maison, chalet: TYPE.maison, maisonjumelee: TYPE.maison, maisonmitoyenne: TYPE.maison,
  appartement: TYPE.appartement, appartements: TYPE.appartement, apartment: TYPE.appartement, flat: TYPE.appartement, studio: TYPE.appartement, duplex: TYPE.appartement, triplex: TYPE.appartement, penthouse: TYPE.appartement, loft: TYPE.appartement, wohnung: TYPE.appartement, appart: TYPE.appartement,
  terrain: TYPE.terrain, terrains: TYPE.terrain, land: TYPE.terrain, plot: TYPE.terrain, grundstuck: TYPE.terrain, terrainabatir: TYPE.terrain,
  bureau: TYPE.bureau, bureaux: TYPE.bureau, office: TYPE.bureau, offices: TYPE.bureau, buro: TYPE.bureau,
  commerce: TYPE.commerce, commerces: TYPE.commerce, localcommercial: TYPE.commerce, shop: TYPE.commerce, retail: TYPE.commerce, boutique: TYPE.commerce, magasin: TYPE.commerce, fondsdecommerce: TYPE.commerce,
  immeuble: TYPE.immeuble, immeubles: TYPE.immeuble, building: TYPE.immeuble, immeublederapport: TYPE.immeuble,
};

/** Types de bien d'une cellule (liste fermee) et nombre de valeurs non reconnues. */
export function typesBienDe(v: string | null | undefined): { codes: TypeBienRecherche[]; inconnus: number } {
  const codes: TypeBienRecherche[] = [];
  let inconnus = 0;
  for (const m of String(v ?? "").split(/[,;/|+]+/).map((x) => x.trim()).filter(Boolean)) {
    const c = MOTS_BIEN[simplifierEntete(m)];
    if (c) {
      if (!codes.includes(c)) codes.push(c);
    } else inconnus++;
  }
  return { codes, inconnus };
}

const COMMUNES = new Map(LU_COMMUNES.map((c) => [sansAccents(c.name), c.name]));
const LOCALITES = new Map(LU_LOCALITIES.map((l) => [sansAccents(l.name), l.commune]));

/** Communes recherchees : noms officiels de commune (une localite donne sa commune), et valeurs non reconnues. */
export function communesDe(v: string | null | undefined): { communes: string[]; inconnues: string[] } {
  const communes: string[] = [];
  const inconnues: string[] = [];
  for (const m of String(v ?? "").split(/[,;/|]+/).map((x) => x.trim()).filter(Boolean)) {
    const k = sansAccents(m.replace(/^L\s*-?\s*\d{4}\s*/i, ""));
    const c = COMMUNES.get(k) ?? LOCALITES.get(k) ?? null;
    if (c && COMMUNES.has(sansAccents(c))) {
      if (!communes.includes(c)) communes.push(c);
    } else inconnues.push(m.slice(0, 60));
  }
  return { communes: communes.slice(0, 30), inconnues: inconnues.slice(0, 30) };
}

// ---------------------------------------------------------------------------
// Telephone (libphonenumber-js et lib/geo/indicatifs.ts)
// ---------------------------------------------------------------------------

/** Indicatifs connus (chiffres seuls : « 352 », « 1 », « 33 »). */
const CODES_APPEL = new Set(Object.values(INDICATIFS).map((i) => i.indicatif.slice(1)));

/**
 * Lecture d'un numero :
 *   - lu : numero propre, au format du formulaire contact (« +352 000 000 001 ») ;
 *   - corrige : numero abime par Excel (cellule nombre sans « + » ni « 00 »,
 *     ou ecriture scientifique) retrouve avec un indicatif connu et juge
 *     valide par libphonenumber-js ;
 *   - a_verifier : illisible ou douteux, importe TEL QUEL et signale sur la
 *     fiche (jamais ecarte sans le dire).
 */
export type TelephoneLu =
  | { etat: "lu" | "corrige"; numero: string; pays: string; international: string }
  | { etat: "a_verifier"; numero: string; pays: null; international: null };

/** Chiffres d'une ecriture scientifique (« 3,52E+11 », « 3.3600000009E10 ») ; sinon null. */
function chiffresScientifiques(s: string): string | null {
  const m = /^(\d+)(?:[.,](\d+))?e\+?(\d{1,2})$/i.exec(s.replace(/\s/g, ""));
  if (!m) return null;
  const ent = m[1];
  const dec = m[2] ?? "";
  const exp = Number(m[3]);
  if (dec.length > exp) return null;
  return (ent + dec + "0".repeat(exp - dec.length)).replace(/^0+(?=\d)/, "");
}

/** Indicatif en tete d'une suite de chiffres : le plus long connu (3, puis 2, puis 1 chiffre), jamais devine. */
function indicatifEnTete(chiffres: string): string | null {
  for (let n = 3; n >= 1; n--) {
    const code = chiffres.slice(0, n);
    if (CODES_APPEL.has(code) && chiffres.length > n) return code;
  }
  return null;
}

/** Pays (code ISO) d'un numero international, comme le formulaire contact. */
const paysDuNumero = (international: string): string | null => decouperNumero(international, null, "").code || null;

/** Partie nationale ecrite (espaces gardes, separateurs remplaces) apres `n` chiffres de l'indicatif. */
function nationalApres(texte: string, n: number): string {
  let vus = 0;
  let i = 0;
  while (i < texte.length && vus < n) {
    if (/\d/.test(texte[i])) vus++;
    i++;
  }
  return texte.slice(i).replace(/[.()/-]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Pays dont le numero national commence par un « 0 » a retirer apres
 * l'indicatif (prefixe national des metadonnees de libphonenumber-js).
 * Luxembourg : aucun prefixe national (un « 0 » fait partie du numero).
 */
const SANS_PREFIXE_NATIONAL = new Set(["LU"]);
function prefixeZero(pays: string): boolean {
  if (SANS_PREFIXE_NATIONAL.has(pays)) return false;
  try {
    const m = new Metadata(metadata);
    m.selectNumberingPlan(pays as CountryCode);
    // nationalPrefix() existe a l'execution (metadata.js) mais n'est pas declare dans les types du paquet.
    const plan = m.numberingPlan as unknown as { nationalPrefix?: () => string | undefined } | undefined;
    return plan?.nationalPrefix?.() === "0";
  } catch {
    return false;
  }
}

/** Retire le « 0 » national d'une partie nationale ecrite, quand le pays en a un. */
function sansPrefixeNational(national: string, pays: string): string {
  return prefixeZero(pays) ? national.replace(/^\s*0\s*(?=\d)/, "") : national;
}

/**
 * Numero d'une cellule. `excel` : la cellule etait un nombre dans le
 * classeur. Sans indicatif : numero national du pays par defaut.
 */
export function lireTelephone(v: string | null | undefined, paysDefaut: string, opts: { excel?: boolean } = {}): TelephoneLu | null {
  const brut = String(v ?? "").trim();
  if (!brut) return null;
  const aVerifier = (): TelephoneLu => ({ etat: "a_verifier", numero: brut.slice(0, 120), pays: null, international: null });
  // 1. Numero abime par Excel : cellule nombre ou ecriture scientifique.
  const sci = chiffresScientifiques(brut);
  if (sci !== null || (opts.excel && /^\d+(?:[.,]0+)?$/.test(brut))) {
    const chiffres = sci ?? brut.replace(/[.,]0+$/, "");
    const code = indicatifEnTete(chiffres);
    const tel = code ? parsePhoneNumberFromString(`+${chiffres}`, metadata) : undefined;
    const pays = code && tel?.isValid() ? (paysDuNumero(tel.number) ?? tel.country ?? null) : null;
    return code && tel && pays ? { etat: "corrige", numero: combinerNumero(pays, chiffres.slice(code.length)), pays, international: tel.number } : aVerifier();
  }
  // 2. Nettoyage : espaces, points, tirets, barres, parentheses, « (0) » apres l'indicatif.
  if (!/^[+\d\s.()/-]+$/.test(brut)) return aVerifier();
  const texte = brut.replace(/^(\s*(?:\+|00)\s*\d{1,3})\s*\(\s*0\s*\)/, "$1 ");
  const compact = texte.replace(/[\s.()/-]/g, "");
  if (/^(\+|00(?=[1-9]))/.test(compact)) {
    // 3. International : « + » ou « 00 » suivi d'un indicatif (jamais « 000 »), le plus long reconnu, jamais devine.
    const chiffres = compact.replace(/^(\+|00)/, "");
    if (!/^\d+$/.test(chiffres)) return aVerifier();
    const code = indicatifEnTete(chiffres);
    if (!code) return aVerifier();
    const prefixe = texte.trim().startsWith("+") ? 0 : 2;
    const pays = paysDuNumero(`+${chiffres}`);
    if (!pays) return aVerifier();
    const national = sansPrefixeNational(nationalApres(texte.trim(), prefixe + code.length), pays);
    const tel = parsePhoneNumberFromString(`+${code}${national.replace(/\D/g, "")}`, metadata);
    if (!tel?.isPossible()) return aVerifier();
    return { etat: "lu", numero: combinerNumero(pays, national), pays, international: tel.number };
  }
  // 4. Sans indicatif : numero national du pays par defaut (« 0 » national retire s'il en a un).
  const defaut = INDICATIFS[paysDefaut] ? paysDefaut : "LU";
  const national = sansPrefixeNational(texte.replace(/[.()/-]/g, " ").replace(/\s+/g, " ").trim(), defaut);
  const code = INDICATIFS[defaut].indicatif;
  const tel = parsePhoneNumberFromString(`${code}${national.replace(/\D/g, "")}`, metadata);
  if (!tel?.isPossible()) return aVerifier();
  return { etat: "lu", numero: combinerNumero(defaut, national), pays: defaut, international: tel.number };
}

/**
 * Numero au format enregistre par le formulaire contact (« +352 621 000 000 »)
 * et pays de l'indicatif ; numero a verifier ou vide : null.
 */
export function telephoneDe(v: string | null | undefined, paysDefaut: string): { numero: string; pays: string } | null {
  const t = lireTelephone(v, paysDefaut);
  return t && t.etat !== "a_verifier" ? { numero: t.numero, pays: t.pays } : null;
}

// ---------------------------------------------------------------------------
// Nom
// ---------------------------------------------------------------------------

/**
 * « Prenom Nom » ou « NOM Prenom » vers prenom et nom : les mots tout en
 * majuscules (deux lettres et plus) forment le nom quand d'autres mots ne le
 * sont pas ; sinon le dernier mot est le nom.
 */
export function couperNomComplet(v: string | null | undefined): { prenom: string | null; nom: string | null } {
  const s = t(v);
  if (!s) return { prenom: null, nom: null };
  const mots = s.split(" ");
  if (mots.length === 1) return { prenom: null, nom: s };
  const maj = (m: string) => m.length > 1 && m === m.toUpperCase() && m !== m.toLowerCase();
  const enMaj = mots.filter(maj);
  if (enMaj.length && enMaj.length < mots.length) {
    return { nom: enMaj.join(" "), prenom: mots.filter((m) => !maj(m)).join(" ") };
  }
  return { prenom: mots.slice(0, -1).join(" "), nom: mots[mots.length - 1] };
}

// ---------------------------------------------------------------------------
// Adresse
// ---------------------------------------------------------------------------

const RE_CP = /(?:^|[\s,])((?:L|F|D|B)\s*-\s*\d{4,5}|L\s?\d{4}|\d{4,5})(?=$|[\s,])/gi;

/** Dernier code postal d'un texte : position, valeur, pays deduit (« L-1234 » : Luxembourg). */
function dernierCodePostal(s: string): { index: number; fin: number; cp: string; pays: string | null } | null {
  let dernier: RegExpExecArray | null = null;
  for (const m of s.matchAll(RE_CP)) dernier = m as RegExpExecArray;
  if (!dernier) return null;
  const brut = dernier[1];
  const debut = (dernier.index ?? 0) + dernier[0].indexOf(brut);
  const lettre = /^([LFDB])/i.exec(brut)?.[1]?.toUpperCase();
  const chiffres = brut.replace(/\D/g, "");
  const pays = lettre === "L" ? "LU" : lettre === "F" ? "FR" : lettre === "D" ? "DE" : lettre === "B" ? "BE" : null;
  return { index: debut, fin: debut + brut.length, cp: chiffres, pays };
}

/** Pays en fin de texte (un a trois mots), retire du texte s'il est reconnu. */
function paysEnFin(s: string): { reste: string; pays: string | null } {
  const mots = s.trim().split(/\s+/);
  for (let n = Math.min(3, mots.length - 1); n >= 1; n--) {
    const p = paysDe(mots.slice(-n).join(" "));
    if (p) return { reste: mots.slice(0, -n).join(" "), pays: p };
  }
  return { reste: s.trim(), pays: null };
}

/**
 * Adresse en un bloc (« 12 rue de la Gare, L-1234 Luxembourg, Luxembourg »)
 * vers les 4 champs du formulaire contact : numero et rue, code postal,
 * ville, pays. Ce qui ne se reconnait pas reste dans « numero et rue ».
 */
export function decouperAdresse(bloc: string | null | undefined): Adresse {
  const s = String(bloc ?? "").replace(/\r?\n/g, ", ").replace(/\s+/g, " ").replace(/\s*,\s*/g, ", ").replace(/^,\s*|,\s*$/g, "").trim();
  const vide: Adresse = { rue: null, code_postal: null, ville: null, pays: null };
  if (!s) return vide;
  const cp = dernierCodePostal(s);
  if (!cp) {
    // Sans code postal : « rue, ville, pays » si trois morceaux, sinon tout en rue.
    const parts = s.split(", ");
    if (parts.length >= 2) {
      const p = paysDe(parts[parts.length - 1]);
      const sansPays = p ? parts.slice(0, -1) : parts;
      if (sansPays.length >= 2) return { rue: sansPays.slice(0, -1).join(", "), code_postal: null, ville: sansPays[sansPays.length - 1], pays: p };
      return { rue: sansPays.join(", "), code_postal: null, ville: null, pays: p };
    }
    return { ...vide, rue: s };
  }
  const avant = s.slice(0, cp.index).replace(/[,\s]+$/, "").trim();
  let apres = s.slice(cp.fin).replace(/^[,\s]+/, "").trim();
  let pays: string | null = null;
  const morceaux = apres.split(", ");
  if (morceaux.length > 1) {
    const p = paysDe(morceaux[morceaux.length - 1]);
    if (p) {
      pays = p;
      apres = morceaux.slice(0, -1).join(", ");
    }
  } else {
    const f = paysEnFin(apres);
    if (f.pays && f.reste) {
      pays = f.pays;
      apres = f.reste;
    } else if (f.pays && !f.reste && paysDe(apres) === f.pays && !LOCALITES.has(sansAccents(apres))) {
      pays = f.pays;
      apres = "";
    }
  }
  pays ??= cp.pays ?? (cp.cp.length === 4 && villesDuCodePostal(cp.cp).length ? "LU" : null);
  const code = pays === "LU" ? (codePostalLu(cp.cp) ?? cp.cp) : cp.cp;
  return { rue: avant || null, code_postal: code, ville: apres.replace(/,.*$/, "").trim() || null, pays };
}

/** Ville du Luxembourg ecrite autrement (majuscules, sans accents) : nom de la liste officielle pour ce code postal. */
function villeLuOfficielle(cp: string | null, ville: string | null): string | null {
  if (!ville) return null;
  const k = sansAccents(ville);
  const candidats = cp ? villesDuCodePostal(cp) : [];
  return candidats.find((v) => sansAccents(v) === k) ?? (candidats.length === 1 && !k ? candidats[0] : null) ?? (LOCALITES.has(k) ? LU_LOCALITIES.find((l) => sansAccents(l.name) === k)?.name ?? null : null);
}

/** Adresse de la ligne : colonne « adresse » en un bloc, completee par les colonnes separees. */
export function adresseDeLigne(v: LigneBrute["v"]): Adresse {
  const bloc = decouperAdresse(v.adresse);
  const numero = t(v.numero);
  const rue = t(v.rue);
  const rueComplete = rue ? (numero && !rue.startsWith(numero) ? `${numero} ${rue}` : rue) : numero && bloc.rue && !bloc.rue.startsWith(numero) ? `${numero} ${bloc.rue}` : bloc.rue;
  const paysCol = paysDe(v.pays);
  const a: Adresse = {
    rue: rueComplete ?? null,
    code_postal: t(v.code_postal) ?? bloc.code_postal,
    ville: t(v.ville) ?? bloc.ville,
    pays: paysCol ?? bloc.pays,
  };
  const cpL = a.code_postal && /^\s*L\s*-?\s*\d{4}\s*$/i.test(a.code_postal);
  if (!a.pays && (cpL || (a.code_postal && /^\d{4}$/.test(a.code_postal.trim()) && villesDuCodePostal(a.code_postal).length && (!a.ville || villeLuOfficielle(a.code_postal, a.ville))))) a.pays = "LU";
  if (a.pays === "LU") {
    a.code_postal = codePostalLu(a.code_postal) ?? a.code_postal;
    a.ville = villeLuOfficielle(a.code_postal, a.ville) ?? a.ville;
  }
  return a;
}

// ---------------------------------------------------------------------------
// Ligne complete
// ---------------------------------------------------------------------------

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES_ACHAT: readonly RoleContact[] = ["acheteur", "investisseur"];

/**
 * Prepare une ligne : saisie de contact, note d'import, erreurs (bloquantes)
 * et avertissements (valeur laissee de cote). Ligne sans nom, sans e-mail et
 * sans telephone : « vide ».
 */
export function preparerLigne(b: LigneBrute, opts: OptionsLigne): LignePreparee {
  const v = b.v;
  const erreurs: ProblemeLigne[] = [];
  const avert: ProblemeLigne[] = [];
  const note: string[] = [];
  const L = opts.libelles;
  const ajouterNote = (libelle: string, valeur: string | null) => {
    if (valeur) note.push(`${libelle} : ${valeur.slice(0, 2000)}`);
  };
  /** Valeur non reconnue : avertissement ET texte garde dans la note (aucune colonne perdue). */
  const garder = (champ: ChampImport, code: string, valeur: string | null | undefined) => {
    avert.push({ champ, code });
    ajouterNote(L.champs[champ] ?? champ, t(valeur));
  };

  // Nom
  let nom = t(v.nom);
  let prenom = t(v.prenom);
  if (!nom && v.nom_complet) {
    const c = couperNomComplet(v.nom_complet);
    nom = c.nom;
    prenom ??= c.prenom;
  }
  const societe = t(v.societe);
  const email = t(v.email)?.toLowerCase() ?? null;
  const telBrut = t(v.mobile) ?? t(v.telephone);
  if (!nom && !prenom && !societe && !email && !telBrut) {
    return { n: b.n, etat: "vide", erreurs: [], avertissements: [], saisie: null, identifiant: null, note: null, a_qualifier: false, telephones: [], telephone_a_verifier: false, internationaux: [], langue_de: "defaut", demande: null };
  }
  let typeContact: SaisieImport["type_contact"] = "personne_physique";
  if (!nom && !prenom && societe) {
    typeContact = "societe";
    nom = societe;
  } else if (!nom && prenom) {
    erreurs.push({ champ: "nom", code: "nom_manquant" });
  } else if (!nom) {
    erreurs.push({ champ: "nom", code: "nom_manquant" });
  }
  if (typeContact === "personne_physique") ajouterNote(L.societe, societe);
  for (const [k, x] of [["nom", nom], ["prenom", prenom]] as const) if (x && x.length > LONGUEUR_MAX) erreurs.push({ champ: k, code: "trop_long" });

  // E-mail
  if (email && (!RE_EMAIL.test(email) || email.length > LONGUEUR_MAX)) erreurs.push({ champ: "email", code: "email_invalide" });

  // Telephones : lus, corriges (Excel) ou a verifier (importes tels quels, signales sur la fiche).
  const telephones: EtatTelephone[] = [];
  const internationaux: string[] = [];
  const excel = new Set(b.x ?? []);
  const lus: { champ: "telephone" | "mobile"; lu: TelephoneLu }[] = [];
  for (const champ of ["mobile", "telephone"] as const) {
    const lu = lireTelephone(v[champ], opts.paysDefaut, { excel: excel.has(champ) });
    if (!lu) continue;
    lus.push({ champ, lu });
    telephones.push({ champ, etat: lu.etat });
    if (lu.international) internationaux.push(lu.international);
  }
  let telephone: string | null = null;
  let telephonePays: string | null = null;
  let telephoneAVerifier = false;
  // Numero principal : le premier lisible (mobile d'abord), sinon le premier a verifier.
  const principal = lus.find((x) => x.lu.etat !== "a_verifier") ?? lus[0];
  if (principal) {
    telephone = principal.lu.numero;
    telephonePays = principal.lu.pays;
    telephoneAVerifier = principal.lu.etat === "a_verifier";
    if (telephoneAVerifier) note.push(L.telephone_a_verifier);
  }
  for (const x of lus) {
    if (x === principal) continue;
    ajouterNote(x.lu.etat === "a_verifier" ? `${L.autre_telephone} (${L.telephone_a_verifier})` : L.autre_telephone, x.lu.numero);
  }

  // Adresse
  const a = adresseDeLigne(v);
  let adresse4: Adresse | undefined;
  let adresseLigne: string | null = null;
  if (a.rue || a.code_postal || a.ville || a.pays) {
    const trop = [a.rue, a.code_postal, a.ville].some((x) => x && x.length > 200);
    if (!trop && !validerAdresse(a)) adresse4 = a;
    else {
      // Adresse non verifiable au Luxembourg : gardee sur une ligne (chiffree), rien n'est perdu.
      adresseLigne = adresseEnLigne(a, (c) => nomPays(c, "fr"))?.slice(0, LONGUEUR_MAX) ?? null;
      avert.push({ champ: v.adresse ? "adresse" : "code_postal", code: "adresse_non_verifiee" });
      note.push(L.adresse_non_verifiee);
    }
  }

  // Fiche (identite)
  const fiche: FicheComplete = {};
  if (telephonePays) fiche.telephone_pays = telephonePays;
  if (typeContact === "personne_physique") {
    const civ = civilite(v.civilite);
    if (civ) fiche.civilite = civ;
    else if (t(v.civilite)) garder("civilite", "valeur_inconnue", v.civilite);
    const nn = t(v.nom_naissance);
    if (nn && nn.length <= 200) fiche.nom_naissance = nn;
    if (v.date_naissance) {
      const d = dateIso(v.date_naissance);
      if (d && d <= new Date().toISOString().slice(0, 10)) fiche.date_naissance = d;
      else garder("date_naissance", "date_invalide", v.date_naissance);
    }
    if (v.nationalite) {
      const n = nationalites(v.nationalite);
      if (n.codes.length) fiche.nationalites = n.codes;
      if (n.inconnues) garder("nationalite", "valeur_inconnue", v.nationalite);
    }
  }

  // Type (roles)
  const roles: RoleContact[] = [];
  let aQualifier = false;
  // Export des demandes sans colonne de type de contact : le type de la demande (Achat, Location...) donne le role s'il est connu.
  const sourceType = v.type ?? (opts.genre === "demandes" ? v.demande_type : undefined);
  for (const morceau of morceauxType(sourceType ?? "")) {
    const cle = simplifierEntete(morceau);
    const choix = opts.types[cle] ?? typeConnu(morceau) ?? "a_qualifier";
    if (choix === "a_qualifier") aQualifier = true;
    else if (!roles.includes(choix)) roles.push(choix);
  }
  if (!sourceType) aQualifier = true;
  if (aQualifier && v.type) ajouterNote(L.type_a_qualifier, t(v.type));

  // Recherche
  const tb = typesBienDe(v.type_bien);
  if (tb.inconnus) garder("type_bien", "valeur_inconnue", v.type_bien);
  const cm = communesDe(v.communes);
  if (cm.inconnues.length) ajouterNote(L.communes_inconnues, cm.inconnues.join(", "));
  let budgetMin: number | null = null;
  let budgetMax: number | null = null;
  if (v.budget_max) {
    const bg = budgetDe(v.budget_max);
    if (bg) [budgetMin, budgetMax] = [bg.min, bg.max];
    else garder("budget_max", "montant_invalide", v.budget_max);
  }
  if (v.budget_min) {
    const m = montantDe(v.budget_min);
    if (m !== null) budgetMin = m;
    else garder("budget_min", "montant_invalide", v.budget_min);
  }
  if (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax) [budgetMin, budgetMax] = [budgetMax, budgetMin];
  let chambres: number | null = null;
  if (v.chambres) {
    chambres = chambresDe(v.chambres);
    if (chambres === null) garder("chambres", "valeur_inconnue", v.chambres);
  }
  ajouterNote(L.surface, t(v.surface));
  const achat = roles.some((r) => ROLES_ACHAT.includes(r));
  const location = roles.includes("locataire");
  const projet: SaisieImport["projet"] = achat && !location ? "achat" : location && !achat ? "location" : null;

  // Langue : reconnue dans le fichier, choisie par Julien, sinon la langue par defaut. Jamais imposee.
  const lg = langueDeLigne(v.langue, opts);
  if (lg.inconnue) avert.push({ champ: "langue", code: "langue_a_choisir" });

  // Demande (export des demandes) : origine, dates et message vont sur la demande.
  const genre = opts.genre ?? "contacts";
  let demande: DemandePreparee | null = null;
  if (genre === "demandes") {
    const dates: Partial<Record<ChampDateHeure, string | null>> = {};
    for (const champ of ["recue_le", "ouverte_le", "assignee_le", "cloturee_le", "creee_le", "maj_le"] as const) {
      const brut = t(v[champ]);
      if (!brut) continue;
      const d = lireDateHeure(brut);
      if (d) dates[champ] = d.iso;
      else {
        // Date illisible : gardee dans la note, rien n'est perdu.
        garder(champ, "date_invalide", brut);
      }
    }
    const nouvelles: DemandePreparee["nouvelles"] = [];
    const liste = (l: ListeDemande) => {
      const r = valeurDeListe(l, v[CHAMP_DE_LISTE[l]], opts);
      if (r?.nouvelle) nouvelles.push({ liste: l, valeur: r.valeur });
      return r?.valeur ?? null;
    };
    const court = (x: string | undefined, n: number) => t(x)?.slice(0, n) ?? null;
    const libre = (x: string | undefined) => (typeof x === "string" && x.trim() ? x.replace(/\r\n?/g, "\n").trim().slice(0, 8000) : null);
    const valeursListes = Object.fromEntries(LISTES_DEMANDE.map((l) => [l, liste(l)])) as Record<ListeDemande, string | null>;
    demande = {
      reference: court(v.demande_reference, 120),
      agence: court(v.agence, 200),
      utilisateur: court(v.utilisateur, 200),
      ...valeursListes,
      produit: court(v.produit, 300),
      produit_id: court(v.produit_id, 60),
      ville: court(v.demande_ville, 200),
      demande: libre(v.demande),
      langue_origine: court(v.langue, 60),
      message: libre(v.message),
      recue_le: dates.recue_le ?? null,
      ouverte_le: dates.ouverte_le ?? null,
      assignee_le: dates.assignee_le ?? null,
      cloturee_le: dates.cloturee_le ?? null,
      creee_le: dates.creee_le ?? null,
      maj_le: dates.maj_le ?? null,
      nouvelles,
    };
  }

  // Note d'import (contacts : origine dans la note ; demandes : origine sur la demande)
  if (genre !== "demandes") ajouterNote(L.origine, t(v.origine));
  if (v.date_creation) ajouterNote(L.date_creation, dateIso(v.date_creation) ?? t(v.date_creation));
  ajouterNote(L.notes, t(v.notes));
  // Colonnes envoyees vers la note par Julien : en-tete et texte, tels quels.
  for (const x of b.notes ?? []) ajouterNote(x.e, x.v);

  const identifiant = t(v.identifiant)?.slice(0, 120) ?? null;
  const commun = { telephones, telephone_a_verifier: telephoneAVerifier, internationaux, langue_de: lg.de, demande };
  if (erreurs.length) return { n: b.n, etat: "erreur", erreurs, avertissements: avert, saisie: null, identifiant, note: null, a_qualifier: aQualifier, ...commun };
  const saisie: SaisieImport = {
    type_contact: typeContact,
    nom: nom as string,
    prenom: typeContact === "societe" ? null : prenom,
    telephone,
    email,
    adresse: adresseLigne,
    ...(adresse4 ? { adresse4 } : {}),
    langue: lg.langue,
    source: "import_apimo",
    roles,
    projet,
    types_bien: tb.codes,
    communes: cm.communes,
    chambres_min: chambres,
    budget_min: budgetMin,
    budget_max: budgetMax,
    fiche,
  };
  const texte = note.length ? [L.titre, ...note].join("\n").slice(0, 8000) : null;
  return { n: b.n, etat: "ok", erreurs: [], avertissements: avert, saisie, identifiant, note: texte, a_qualifier: aQualifier, ...commun };
}
