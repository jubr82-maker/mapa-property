// Contact complet (dec. 2026) : fiche complete d'un contact (personne
// physique ou societe), adresse en 4 champs, blocs « Ce qu'il cherche » et
// « Ce qu'il vend ou loue », charge du contact.
//   - listes fermees (codes courts, libelles traduits a l'ecran) ;
//   - validation (aucune donnee en sortie d'erreur, codes seulement) ;
//   - taux de completude et champs manquants pour les controles ;
//   - champs « utiles » aux controles (leur changement relance les
//     controles et retire la validation du client).
// La fiche est stockee CHIFFREE (une colonne « f1: », SQL 54) : jamais en
// clair en base ni dans un journal.
// Fichier sans import serveur ni donnees lourdes : utilisable a l'ecran et
// dans les tests (adresse verifiee au Luxembourg : fiche-adresse.ts).
import { estCodePays } from "@/lib/geo/pays";
import type { RoleContact } from "@/lib/conformite/listes";

const liste = <const C extends string>(codes: readonly C[]) => codes;

export const CIVILITES = liste(["madame", "monsieur"]);
export const RAISONS_NOM_USAGE = liste(["mariage", "veuvage", "divorce_usage_conserve", "autre"]);
export const ETATS_CIVILS = liste(["celibataire", "marie", "partenariat", "divorce", "veuf"]);
export const REGIMES_MATRIMONIAUX = liste(["communaute_legale", "separation_biens", "participation_acquets", "communaute_universelle", "autre"]);
export const SECTEURS = liste([
  "salarie_prive", "fonction_publique", "independant", "profession_liberale", "dirigeant", "retraite", "etudiant", "sans_activite",
  "immobilier", "finance", "autre",
  // Refonte KYC, etape 2 (23 dec. 2026) : choix « Investisseur » du parcours
  // (colonne chiffree fiche_complete : aucun SQL).
  "investisseur",
]);
export const TYPES_PIECE_ID = liste(["carte_identite", "passeport", "titre_sejour"]);
export const ORIGINES_FONDS = liste(["epargne", "vente_bien", "pret_bancaire", "heritage_donation", "revenus_activite", "autre"]);
/**
 * Fiche KYC en 4 etapes (15 dec. 2026) : mode de paiement prevu (liste
 * fermee). Les trois derniers sont des signaux d'alerte (modele 04,
 * « paiement par un tiers, pret entre particuliers, especes ou crypto-actifs »).
 */
export const MODES_PAIEMENT = liste(["virement_compte_client", "pret_bancaire", "virement_tiers", "pret_particulier", "especes", "crypto_actifs"]);
export const MODES_PAIEMENT_SIGNAL: readonly string[] = ["virement_tiers", "pret_particulier", "especes", "crypto_actifs"];
export const FORMES_JURIDIQUES = liste(["sa", "sarl", "sarl_s", "sci", "scs", "secs", "asbl", "societe_etrangere", "autre"]);
export const REPONSES_PPE_FICHE = liste(["non", "oui_lui_meme", "oui_famille", "oui_proche_associe", "sans_reponse"]);
/** Charge du contact et auteur d'une validation : liste fermee. */
export const PERSONNES_MAPA = liste(["julien_brebion", "frederic_mannis"]);

export type PersonneMapa = (typeof PERSONNES_MAPA)[number];
export const dans = <C extends string>(l: readonly C[], v: unknown): v is C => typeof v === "string" && (l as readonly string[]).includes(v);

/** Roles qui cherchent un bien / qui vendent ou louent le leur. */
export const ROLES_CHERCHE: readonly RoleContact[] = ["acheteur", "locataire", "investisseur"];
export const ROLES_VEND: readonly RoleContact[] = ["vendeur", "bailleur"];
export const ROLES_FONDS: readonly RoleContact[] = ["acheteur", "investisseur"];
export const cherche = (roles: readonly string[]) => roles.some((r) => (ROLES_CHERCHE as readonly string[]).includes(r));
export const vend = (roles: readonly string[]) => roles.some((r) => (ROLES_VEND as readonly string[]).includes(r));
export const doitJustifierFonds = (roles: readonly string[]) => roles.some((r) => (ROLES_FONDS as readonly string[]).includes(r));
/**
 * Documents exacts (dec. 2026) : roles qui paient, seuls concernes par la
 * question « origine des fonds » (le locataire, au-dela de 10 000 EUR de
 * loyer, la renseigne dans son dossier). Vendeur et bailleur : jamais.
 * Aucun role encore choisi : la question reste visible.
 */
export const ROLES_PAYEUR: readonly RoleContact[] = ["acheteur", "investisseur", "locataire"];
export const paie = (roles: readonly string[]) => !roles.length || roles.some((r) => (ROLES_PAYEUR as readonly string[]).includes(r));

// ---------------------------------------------------------------------------
// Adresse en 4 champs
// ---------------------------------------------------------------------------

export type Adresse = { rue: string | null; code_postal: string | null; ville: string | null; pays: string | null };

/** « L-3450 », « 3450 », « l 3450 » -> « L-3450 » ; sinon null. */
export function codePostalLu(v: string | null | undefined): string | null {
  const m = /^\s*(?:L\s*-?\s*)?(\d{4})\s*$/i.exec(String(v ?? ""));
  return m ? `L-${m[1]}` : null;
}

/** Plage de codes postaux du Luxembourg : debut, fin (4 chiffres), localite. */
export type PlageCodePostal = [number, number, string];

/** Localites qui portent ce code postal (« L-3450 » ou « 3450 »), triees. */
export function villesPourCode(plages: readonly PlageCodePostal[], v: string | null | undefined): string[] {
  const c = codePostalLu(v);
  if (!c) return [];
  const n = Number(c.slice(2));
  return [...new Set(plages.filter(([d, f]) => n >= d && n <= f).map((p) => p[2]))].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Adresse sur une ligne (documents, ancienne colonne « adresse »). */
export function adresseEnLigne(a: Adresse, nomPays?: (code: string) => string): string | null {
  const ville = [a.pays === "LU" ? codePostalLu(a.code_postal) ?? a.code_postal : a.code_postal, a.ville].filter(Boolean).join(" ");
  const pays = a.pays ? (nomPays ? nomPays(a.pays) : a.pays) : null;
  const l = [a.rue, ville, pays].filter((x) => x && String(x).trim()).join(", ");
  return l || null;
}

// ---------------------------------------------------------------------------
// Fiche complete (chiffree en une colonne)
// ---------------------------------------------------------------------------

export type Beneficiaire = { reference: string; pourcentage: number | null };

export type FicheComplete = {
  // Pays de l'indicatif du telephone (13 dec. 2026) : indicatif partage
  // (+1, +7, +44...), pour retrouver le bon pays a la reouverture.
  telephone_pays?: string | null;
  // Personne physique : identite
  civilite?: string | null;
  nom_naissance?: string | null;
  nom_usage?: string | null;
  raison_nom_usage?: string | null;
  prenoms?: string[];
  date_naissance?: string | null;
  ville_naissance?: string | null;
  pays_naissance?: string | null;
  nationalites?: string[];
  etat_civil?: string | null;
  regime_matrimonial?: string | null;
  profession?: string | null;
  secteur?: string | null;
  // Piece d'identite
  piece_type?: string | null;
  piece_numero?: string | null;
  piece_pays?: string | null;
  piece_expiration?: string | null;
  // Argent
  origine_fonds?: string | null;
  origine_fonds_precision?: string | null;
  banque?: string | null;
  banque_pays?: string | null;
  mode_paiement?: string | null;
  // Reponse du questionnaire (personne politiquement exposee)
  ppe_reponse?: string | null;
  // Societe
  forme_juridique?: string | null;
  rcs_numero?: string | null;
  rcs_pays?: string | null;
  tva_numero?: string | null;
  date_constitution?: string | null;
  activite?: string | null;
  representants?: string[];
  beneficiaires?: Beneficiaire[];
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REF_CONTACT = /^C-\d{4}-\d{4,}$/;
const court = (v: unknown, max: number) => v === null || v === undefined || (typeof v === "string" && v.length <= max);
/**
 * Date AAAA-MM-JJ qui existe au calendrier (24 dec. 2026) : refuse le 30 ou
 * le 31 fevrier, le 29 fevrier d'une annee non bissextile, le 31 avril...
 * (new Date les reportait au mois suivant sans erreur).
 */
export function dateExiste(v: string): boolean {
  if (!DATE.test(v)) return false;
  const [a, m, j] = v.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}
const dateValide = (v: unknown) => v === null || v === undefined || v === "" || (typeof v === "string" && dateExiste(v));
const codeOuVide = <C extends string>(l: readonly C[], v: unknown) => v === null || v === undefined || v === "" || dans(l, v);
const paysOuVide = (v: unknown) => v === null || v === undefined || v === "" || estCodePays(v);

/** Validation de la fiche complete : un code d'erreur, ou null. */
export function validerFiche(f: FicheComplete): string | null {
  if (!f || typeof f !== "object") return "fiche";
  if (!codeOuVide(CIVILITES, f.civilite)) return "civilite";
  if (!court(f.nom_naissance, 200) || !court(f.nom_usage, 200)) return "nom_naissance";
  if (!codeOuVide(RAISONS_NOM_USAGE, f.raison_nom_usage)) return "raison_nom_usage";
  if (f.prenoms !== undefined && (!Array.isArray(f.prenoms) || f.prenoms.length > 8 || !f.prenoms.every((p) => typeof p === "string" && p.length <= 100))) return "prenoms";
  if (!paysOuVide(f.telephone_pays)) return "telephone_pays";
  if (!dateValide(f.date_naissance)) return "date_naissance";
  if (typeof f.date_naissance === "string" && f.date_naissance && f.date_naissance > new Date().toISOString().slice(0, 10)) return "date_naissance";
  if (!court(f.ville_naissance, 120) || !paysOuVide(f.pays_naissance)) return "lieu_naissance";
  if (f.nationalites !== undefined && (!Array.isArray(f.nationalites) || f.nationalites.length > 5 || !f.nationalites.every(estCodePays))) return "nationalites";
  if (!codeOuVide(ETATS_CIVILS, f.etat_civil)) return "etat_civil";
  if (!codeOuVide(REGIMES_MATRIMONIAUX, f.regime_matrimonial)) return "regime_matrimonial";
  if (!court(f.profession, 120) || !codeOuVide(SECTEURS, f.secteur)) return "profession";
  // Date d'expiration impossible : message a part, plus clair que « piece invalide ».
  if (!dateValide(f.piece_expiration)) return "piece_expiration";
  if (!codeOuVide(TYPES_PIECE_ID, f.piece_type) || !court(f.piece_numero, 40) || !paysOuVide(f.piece_pays) || !dateValide(f.piece_expiration)) return "piece";
  if (!codeOuVide(ORIGINES_FONDS, f.origine_fonds) || !court(f.origine_fonds_precision, 300)) return "origine_fonds";
  if (!court(f.banque, 120) || !paysOuVide(f.banque_pays)) return "banque";
  if (!codeOuVide(MODES_PAIEMENT, f.mode_paiement)) return "mode_paiement";
  if (!codeOuVide(REPONSES_PPE_FICHE, f.ppe_reponse)) return "ppe_reponse";
  if (!codeOuVide(FORMES_JURIDIQUES, f.forme_juridique)) return "forme_juridique";
  if (!court(f.rcs_numero, 40) || !paysOuVide(f.rcs_pays) || !court(f.tva_numero, 40)) return "rcs";
  if (!dateValide(f.date_constitution) || !court(f.activite, 300)) return "societe";
  if (f.representants !== undefined && (!Array.isArray(f.representants) || f.representants.length > 20 || !f.representants.every((r) => typeof r === "string" && REF_CONTACT.test(r)))) return "representants";
  if (
    f.beneficiaires !== undefined &&
    (!Array.isArray(f.beneficiaires) ||
      f.beneficiaires.length > 20 ||
      !f.beneficiaires.every((b) => b && typeof b.reference === "string" && REF_CONTACT.test(b.reference) && (b.pourcentage === null || (typeof b.pourcentage === "number" && b.pourcentage >= 0 && b.pourcentage <= 100))))
  )
    return "beneficiaires";
  return null;
}

const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Fiche nettoyee avant l'enregistrement : valeurs vides retirees, regime
 * matrimonial seulement si marie ou partenariat, raison du nom d'usage
 * seulement avec un nom d'usage, precision seulement pour « autre », champs
 * de l'autre type de contact retires, argent retire si le role n'en demande pas.
 */
export function nettoyerFiche(f: FicheComplete, typeContact: string, roles: readonly string[]): FicheComplete {
  const societe = typeContact === "societe";
  const out: FicheComplete = {};
  const pose = <K extends keyof FicheComplete>(k: K, v: FicheComplete[K] | null) => {
    if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out[k] = v as FicheComplete[K];
  };
  pose("telephone_pays", t(f.telephone_pays));
  if (!societe) {
    pose("civilite", t(f.civilite));
    pose("nom_naissance", t(f.nom_naissance));
    pose("nom_usage", t(f.nom_usage));
    if (t(f.nom_usage)) pose("raison_nom_usage", t(f.raison_nom_usage));
    pose("prenoms", (f.prenoms ?? []).map((p) => p.trim()).filter(Boolean));
    pose("date_naissance", t(f.date_naissance));
    pose("ville_naissance", t(f.ville_naissance));
    pose("pays_naissance", t(f.pays_naissance));
    pose("nationalites", [...new Set((f.nationalites ?? []).filter(Boolean))]);
    pose("etat_civil", t(f.etat_civil));
    if (f.etat_civil === "marie" || f.etat_civil === "partenariat") pose("regime_matrimonial", t(f.regime_matrimonial));
    pose("profession", t(f.profession));
    pose("secteur", t(f.secteur));
    pose("piece_type", t(f.piece_type));
    pose("piece_numero", t(f.piece_numero));
    pose("piece_pays", t(f.piece_pays));
    pose("piece_expiration", t(f.piece_expiration));
    pose("ppe_reponse", t(f.ppe_reponse));
  } else {
    pose("forme_juridique", t(f.forme_juridique));
    pose("rcs_numero", t(f.rcs_numero));
    pose("rcs_pays", t(f.rcs_pays));
    pose("tva_numero", t(f.tva_numero));
    pose("date_constitution", t(f.date_constitution));
    pose("activite", t(f.activite));
    pose("representants", [...new Set(f.representants ?? [])]);
    const vus = new Set<string>();
    pose("beneficiaires", (f.beneficiaires ?? []).filter((b) => !vus.has(b.reference) && vus.add(b.reference)));
  }
  if (doitJustifierFonds(roles) || t(f.origine_fonds) || t(f.banque)) {
    pose("origine_fonds", t(f.origine_fonds));
    if (f.origine_fonds === "autre") pose("origine_fonds_precision", t(f.origine_fonds_precision));
    pose("banque", t(f.banque));
    pose("banque_pays", t(f.banque_pays));
  }
  if (paie(roles) || t(f.mode_paiement)) pose("mode_paiement", t(f.mode_paiement));
  return out;
}

/** Fiche lue ; null : texte abime (jamais confondu avec une fiche vide, audit I177). */
function ficheOuNull(texte: string | null | undefined): FicheComplete | null {
  if (!texte) return {};
  try {
    const v = JSON.parse(texte) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as FicheComplete) : null;
  } catch {
    return null;
  }
}
export const lireFicheJson = (texte: string | null | undefined): FicheComplete => ficheOuNull(texte) ?? {};
export const ficheAbimee = (texte: string | null | undefined): boolean => ficheOuNull(texte) === null;

/** Champs qui vont ensemble : jamais le numero d'une piece avec le type d'une autre. */
const GROUPES_FICHE: (keyof FicheComplete)[][] = [
  ["piece_type", "piece_numero", "piece_pays", "piece_expiration"],
  ["nom_usage", "raison_nom_usage"],
  ["ville_naissance", "pays_naissance"],
  ["etat_civil", "regime_matrimonial"],
  ["origine_fonds", "origine_fonds_precision"],
  ["banque", "banque_pays"],
  ["rcs_numero", "rcs_pays"],
];

const enTexte = (k: string, v: unknown) => `${k.replaceAll("_", " ")} : ${typeof v === "string" ? v : JSON.stringify(v)}`;
/** Champs d'une fiche en texte (historique chiffre), sauf ceux que `sauf` porte deja a l'identique. */
export const champsDeFiche = (f: FicheComplete, sauf: FicheComplete = {}): string[] =>
  Object.entries(f).flatMap(([k, v]) => (JSON.stringify((sauf as Record<string, unknown>)[k]) === JSON.stringify(v) ? [] : [enTexte(k, v)]));

/** Fusion de deux fiches (audit I156) : `gagne` garde tout, ses vides sont completes par `autre` ; `perdues` : valeurs differentes, a noter dans l'historique. */
export function ficheReunie(gagne: FicheComplete, autre: FicheComplete): { fiche: FicheComplete; perdues: string[] } {
  const fiche: Record<string, unknown> = { ...gagne };
  const perdues: string[] = [];
  const pleine = (v: unknown) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
  for (const [k, v] of Object.entries(autre)) {
    if (!pleine(v)) continue;
    const groupe: string[] = GROUPES_FICHE.find((g) => (g as string[]).includes(k)) ?? [k];
    if (!groupe.some((x) => pleine((gagne as Record<string, unknown>)[x]))) fiche[k] = v;
    else if (JSON.stringify((gagne as Record<string, unknown>)[k]) !== JSON.stringify(v)) perdues.push(enTexte(k, v));
  }
  return { fiche: fiche as FicheComplete, perdues };
}

// ---------------------------------------------------------------------------
// Completude : ce qui manque pour les controles
// ---------------------------------------------------------------------------

export type ChampManquant =
  | "nom_naissance" | "prenoms" | "date_naissance" | "lieu_naissance" | "nationalites" | "adresse" | "contact" | "profession"
  | "piece" | "origine_fonds" | "banque" | "forme_juridique" | "rcs" | "activite" | "representants" | "beneficiaires";

/** Ancre du champ dans le formulaire de modification (lien direct). */
export const ANCRE_CHAMP: Record<ChampManquant, string> = {
  nom_naissance: "champ-nom-naissance",
  prenoms: "champ-prenoms",
  date_naissance: "champ-date-naissance",
  lieu_naissance: "champ-lieu-naissance",
  nationalites: "champ-nationalites",
  adresse: "champ-adresse",
  contact: "champ-telephone",
  profession: "champ-profession",
  piece: "champ-piece",
  origine_fonds: "champ-origine-fonds",
  banque: "champ-banque",
  forme_juridique: "champ-forme-juridique",
  rcs: "champ-rcs",
  activite: "champ-activite",
  representants: "champ-representants",
  beneficiaires: "champ-beneficiaires",
};

export type EtatFiche = {
  type_contact: string;
  roles: readonly string[];
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  adresse: Adresse;
  fiche: FicheComplete;
};

export function champsManquants(e: EtatFiche): ChampManquant[] {
  const f = e.fiche;
  const a = e.adresse;
  const out: ChampManquant[] = [];
  if (!e.telephone && !e.email) out.push("contact");
  if (!a.rue || !a.code_postal || !a.ville || !a.pays) out.push("adresse");
  if (e.type_contact === "societe") {
    if (!f.forme_juridique) out.push("forme_juridique");
    if (!f.rcs_numero || !f.rcs_pays) out.push("rcs");
    if (!f.activite) out.push("activite");
    if (!f.representants?.length) out.push("representants");
    if (!f.beneficiaires?.length) out.push("beneficiaires");
  } else {
    if (!f.nom_naissance && !e.nom) out.push("nom_naissance");
    if (!f.prenoms?.length && !e.prenom) out.push("prenoms");
    if (!f.date_naissance) out.push("date_naissance");
    if (!f.ville_naissance || !f.pays_naissance) out.push("lieu_naissance");
    if (!f.nationalites?.length) out.push("nationalites");
    if (!f.profession) out.push("profession");
    if (!f.piece_type || !f.piece_numero || !f.piece_pays || !f.piece_expiration) out.push("piece");
  }
  if (doitJustifierFonds(e.roles)) {
    if (!f.origine_fonds || (f.origine_fonds === "autre" && !f.origine_fonds_precision)) out.push("origine_fonds");
    if (!f.banque) out.push("banque");
  }
  return out;
}

/** Nombre de champs comptes pour le pourcentage (meme regle que champsManquants). */
function champsAttendus(e: EtatFiche): number {
  const base = 2 + (e.type_contact === "societe" ? 5 : 7);
  return base + (doitJustifierFonds(e.roles) ? 2 : 0);
}

/** « Fiche complete a X % » (arrondi vers le bas : 100 seulement si rien ne manque). */
export function completude(e: EtatFiche): { pct: number; manquants: ChampManquant[] } {
  const manquants = champsManquants(e);
  const total = champsAttendus(e);
  return { pct: Math.floor(((total - manquants.length) / total) * 100), manquants };
}

// ---------------------------------------------------------------------------
// Noms a filtrer : toutes les orthographes
// ---------------------------------------------------------------------------

/**
 * Noms complets a chercher dans les listes de sanctions : nom de naissance,
 * nom d'usage et nom courant, chacun avec tous les prenoms et avec le
 * premier prenom seul. Societe : la denomination.
 */
export function nomsAFiltrer(e: { type_contact: string; nom: string | null; prenom: string | null; fiche: FicheComplete }): string[] {
  if (e.type_contact === "societe") return e.nom?.trim() ? [e.nom.trim()] : [];
  const noms = [...new Set([e.fiche.nom_naissance, e.fiche.nom_usage, e.nom].map(t).filter((x): x is string => !!x))];
  const prenoms = (e.fiche.prenoms ?? []).map((p) => p.trim()).filter(Boolean);
  const listes = [prenoms.join(" "), prenoms[0], t(e.prenom)].filter((x): x is string => !!x);
  const out = new Set<string>();
  for (const n of noms) {
    if (!listes.length) out.add(n);
    for (const p of listes) out.add(`${p} ${n}`);
  }
  return [...out];
}

/**
 * Valeurs utiles aux controles, dans un ordre fixe : leur empreinte change
 * des qu'une de ces valeurs change (relance des controles, validation retiree).
 */
export function valeursUtiles(e: EtatFiche & { liens?: readonly string[] }): string {
  const f = e.fiche;
  return JSON.stringify([
    e.type_contact,
    [...e.roles].sort(),
    e.nom ?? "",
    e.prenom ?? "",
    f.nom_naissance ?? "",
    f.nom_usage ?? "",
    f.prenoms ?? [],
    f.date_naissance ?? "",
    f.ville_naissance ?? "",
    f.pays_naissance ?? "",
    [...(f.nationalites ?? [])].sort(),
    e.adresse.pays ?? "",
    f.piece_type ?? "",
    f.piece_numero ?? "",
    f.piece_pays ?? "",
    f.piece_expiration ?? "",
    f.origine_fonds ?? "",
    f.banque_pays ?? "",
    f.ppe_reponse ?? "",
    f.rcs_numero ?? "",
    f.rcs_pays ?? "",
    [...(f.representants ?? [])].sort(),
    (f.beneficiaires ?? []).map((b) => b.reference).sort(),
    [...(e.liens ?? [])].sort(),
  ]);
}
