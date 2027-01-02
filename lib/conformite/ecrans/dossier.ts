// Chantier 2B (dec. 2026) : ecran du dossier de conformite (maquette 4) et
// liste des dossiers. Serveur seulement (chiffrement, base).
//   1. Calculs purs : avancement, etat de la piece d'identite, raisons de
//      blocage d'une partie, rappels de la liste, validations des saisies.
//   2. Lecture de l'ecran (apres requireAdminPage, dans la meme fonction
//      que supabaseService()) : ouverture journalisee AVANT, par ouvrirDossier.
//   3. Ecritures (appelees par app/admin/conformite/dossiers/actions.ts,
//      apres requireAdmin) : listes fermees, champs chiffres, journal ecrit
//      AVANT l'ecriture (journal indisponible : rien n'est ecrit).
// Jamais de nom de client dans un journal ni vers une IA : seulement des
// references et des codes.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { alerteOuverteSurAffaire, chargerAffaire, ouvrirDossier, signatureAVenir, type AffaireComplete } from "@/lib/conformite/donnees";
import { BUCKET_CONFORMITE, cheminFichier, chiffrerFichier } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import {
  DECISIONS, estDans, ETATS_PARTIE, MODES_RENCONTRE, NIVEAUX_RISQUE, OBJETS_OPERATION, PARTIES_DOSSIER, RESULTATS_FILTRAGE, REVUES_FILTRAGE,
  SIGNAUX, STATUTS_PIECE, TYPES_CONTROLE, TYPES_PIECE, TYPES_PIECE_IDENTITE, VALIDATEURS,
  type ColonneSignal, type Decision, type EtatPartie, type NiveauRisque, type ReponsePpe, type ResultatFiltrage, type RevueFiltrage, type Role,
  type SourceFiltrage, type StatutPiece, type TypeAffaire, type TypeContact, type TypeControle, type TypePiece, type TypePieceIdentite, type Validateur,
} from "@/lib/conformite/listes";
import {
  DELAI_REFILTRAGE_JOURS, filtragesARefaire, finConservation, niveauPermis, niveauRisquePropose, prochaineRevue, raisonsBlocageDetail, SEUIL_LOYER_MENSUEL,
  type PartieEtat, type RaisonBlocage, type Signature, type Signaux,
} from "@/lib/conformite/regles";
import { casDeLaBase, ErreurPage } from "@/lib/admin/erreur-page";
import { annuaireDepuis, nomAdmin } from "@/lib/admin/nom-admin";
import { ADMIN_TIME_ZONE, formatDateNumeric, formatDateTimeShort, luxembourgIsoDate } from "@/lib/datetime";
// Documents exacts (dec. 2026) : un seul moteur de filtrage sanctions, celui
// de « Lancer les controles » de la fiche contact.
import { lireContactParReference } from "@/lib/crm/contacts";
import { dateExiste } from "@/lib/crm/fiche";
import { ErreurLecture, sanctionsDe } from "@/lib/crm/controles";
import { resultatFiltrageSanctions } from "@/lib/crm/controles-regles";

// ===========================================================================
// 1. Calculs purs
// ===========================================================================

export const REF_DOSSIER = /^KYC-\d{4}-\d{4,}$/;
export const REF_CONTACT = /^C-\d{4}-\d{4,}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type Lettre = (typeof PARTIES_DOSSIER)[number]["lettre"];
export const LETTRES: Lettre[] = PARTIES_DOSSIER.map((p) => p.lettre);
export const TOTAL_PARTIES = PARTIES_DOSSIER.length;

/** Colonne d'etat d'une partie A a H. */
export function colonneEtat(lettre: string): (typeof PARTIES_DOSSIER)[number]["colonne"] | null {
  return PARTIES_DOSSIER.find((p) => p.lettre === lettre)?.colonne ?? null;
}

/** Nombre de parties « Fait » ou « Sans objet » (sur 8). */
export function avancement(d: Record<string, unknown>): number {
  return PARTIES_DOSSIER.filter((p) => d[p.colonne] === "fait" || d[p.colonne] === "sans_objet").length;
}

/** Date du jour a Luxembourg, AAAA-MM-JJ. */
export function aujourdhuiLux(maintenant: Date = new Date()): string {
  return luxembourgIsoDate(maintenant);
}

export function ajouterJours(date: string, n: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** « 08/12/2026 » pour une date AAAA-MM-JJ (sans decalage de fuseau). */
export function dateCourte(date: string | null | undefined): string {
  if (!date || !DATE.test(date.slice(0, 10))) return "";
  const [a, m, j] = date.slice(0, 10).split("-");
  return `${j}/${m}/${a}`;
}

/** « 08/12/2026 10 h 42 » pour un horodatage (heure de Luxembourg). */
export function dateHeure(horodatage: string | null | undefined): string {
  if (!horodatage) return "";
  const d = new Date(horodatage);
  if (Number.isNaN(d.getTime())) return "";
  // Module commun des dates : "10/12/2026 14 h 05", fuseau de Luxembourg.
  return formatDateTimeShort(d, "fr");
}

/** « 09/12 18:52 » (journal d'acces). */
export function jourHeure(horodatage: string | null | undefined): string {
  if (!horodatage) return "";
  const d = new Date(horodatage);
  if (Number.isNaN(d.getTime())) return "";
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Luxembourg", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const v = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}/${v("month")} ${v("hour")}:${v("minute")}`;
}

export const JOURS_EXPIRATION_PROCHE = 60;
export type EtatPieceIdentite = "valide" | "expire_bientot" | "expiree";

/** Valide, expire dans les 60 jours, ou expiree. Sans date : null. */
export function etatPieceIdentite(expiration: string | null | undefined, aujourdhui: string): EtatPieceIdentite | null {
  if (!expiration || !DATE.test(expiration.slice(0, 10))) return null;
  const e = expiration.slice(0, 10);
  if (e < aujourdhui) return "expiree";
  if (e <= ajouterJours(aujourdhui, JOURS_EXPIRATION_PROCHE)) return "expire_bientot";
  return "valide";
}

/** Compromis pour une vente, bail pour une location. */
export function signaturePour(type: TypeAffaire): Signature {
  return type === "vente" ? "compromis" : "bail";
}

// ---------------------------------------------------------------------------
// Documents exacts (dec. 2026) : questions propres a un role
// ---------------------------------------------------------------------------

export type RaisonSansObjetE = "vendeur" | "bailleur" | "mandataire" | "loyer_inferieur";
export type OrigineFonds = { applicable: true; paie: "prix" | "loyer" } | { applicable: false; raison: RaisonSansObjetE };

/**
 * Partie E « Origine des fonds » : seulement pour qui paie, c'est-a-dire
 * l'acquereur (l'investisseur achete : meme role), et le locataire d'un loyer
 * de 10 000 EUR ou plus par mois. Vendeur, bailleur et mandataire : classee
 * d'office « Sans objet », avec la raison. Accepte les roles des parties
 * (acquereur...) et ceux de la fiche contact (acheteur, investisseur).
 * Role inconnu : la partie reste affichee (prudence).
 */
export function origineFonds(role: string | null | undefined, typeAffaire?: TypeAffaire | string | null, prixOuLoyer?: number | string | null): OrigineFonds {
  const r = role === "acheteur" || role === "investisseur" ? "acquereur" : role;
  if (r === "vendeur" || r === "bailleur" || r === "mandataire") return { applicable: false, raison: r };
  if (r === "locataire") {
    const loyer = prixOuLoyer === null || prixOuLoyer === undefined || prixOuLoyer === "" ? NaN : Number(prixOuLoyer);
    const inferieur = typeAffaire === "location_inferieure" || (typeAffaire !== "location_10000_plus" && Number.isFinite(loyer) && loyer < SEUIL_LOYER_MENSUEL);
    return inferieur ? { applicable: false, raison: "loyer_inferieur" } : { applicable: true, paie: "loyer" };
  }
  return { applicable: true, paie: "prix" };
}

/**
 * Etat de la partie E tel qu'il compte : « Sans objet » d'office quand elle
 * ne s'applique pas ; « A faire » quand elle s'applique de nouveau (role
 * change, loyer de 10 000 EUR ou plus) : l'origine des fonds est alors exigee.
 */
export function etatEffectifE(etat: unknown, of: OrigineFonds): EtatPartie {
  if (!of.applicable) return "sans_objet";
  if (etat === "sans_objet") return "a_faire";
  return estDans(ETATS_PARTIE, etat) ? etat : "a_faire";
}

/** Question « compte au nom du client » du role : qui recoit le prix (vendeur), qui paie (acquereur, locataire). */
export type ChampCompte = "compte_recoit_au_nom" | "e_compte_payeur_au_nom";
export function champCompteDuRole(role: string | null | undefined, of: OrigineFonds): ChampCompte | null {
  if (role === "vendeur") return "compte_recoit_au_nom";
  if (of.applicable) return "e_compte_payeur_au_nom";
  return null;
}

/**
 * Compte au nom du client : oui ou non ; « non » demande le titulaire et la
 * raison (chiffres en base). « oui » ou sans reponse : titulaire et raison
 * effaces.
 */
export function validerCompte(input: { valeur: unknown; titulaire?: unknown; raison?: unknown }):
  | { ok: true; valeur: boolean | null; titulaire: string | null; raison: string | null }
  | { ok: false; erreur: "saisie" | "compte_incomplet" } {
  if (input.valeur !== null && typeof input.valeur !== "boolean") return { ok: false, erreur: "saisie" };
  if (input.valeur !== false) return { ok: true, valeur: input.valeur, titulaire: null, raison: null };
  const titulaire = typeof input.titulaire === "string" ? input.titulaire.replace(/\s+/g, " ").trim() : "";
  const raison = typeof input.raison === "string" ? input.raison.trim() : "";
  if (titulaire.length < 2 || raison.length < 3) return { ok: false, erreur: "compte_incomplet" };
  if (titulaire.length > 200 || raison.length > 500) return { ok: false, erreur: "saisie" };
  return { ok: true, valeur: false, titulaire, raison };
}

/**
 * Ligne « Sanctions du Luxembourg » du dossier : pas de liste nationale
 * distincte (loi du 19 decembre 2020 : listes ONU et UE). « Couvert » quand
 * les deux lignes UE et ONU sont sans correspondance ; sinon elle suit la
 * plus grave des deux. Aucune action propre.
 */
export type EtatLux = "couvert" | "a_examiner" | "confirme" | "pas_fait";
export function etatLigneLux(ue: ResultatFiltrage | null, onu: ResultatFiltrage | null): EtatLux {
  if (ue === "confirmee" || onu === "confirmee") return "confirme";
  if (ue === "a_examiner" || onu === "a_examiner") return "a_examiner";
  if (ue === null || onu === null) return "pas_fait";
  return "couvert";
}

/**
 * Date d'une liste de sanctions en francais, heure de Luxembourg : « 10/12/2026
 * a 15 h 54 » (jamais 2026-12-10T15:54:36.135+01:00). Date seule :
 * « 10/12/2026 ». Valeur illisible : rendue telle quelle.
 */
export function versionListe(version: string | null | undefined): string {
  const v = String(version ?? "").trim();
  if (!v) return "";
  if (DATE.test(v)) return dateCourte(v);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = new Intl.DateTimeFormat("fr-FR", { timeZone: ADMIN_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const x = (t: string) => p.find((y) => y.type === t)?.value ?? "";
  return `${formatDateNumeric(d, "fr")} à ${x("hour")} h ${x("minute")}`;
}

/** Etat des parties d'une affaire chargee (memes champs que la regle de blocage). */
export function partiesEtatAffaire(a: AffaireComplete): PartieEtat[] {
  return a.parties.map((p) => ({
    role: p.role,
    contact_reference: p.contact.reference,
    dossier: p.dossier
      ? {
          reference: String(p.dossier.reference),
          decision: (p.dossier.decision as Decision | null) ?? null,
          valide_le: (p.dossier.valide_le as string | null) ?? null,
          niveau_risque: (p.dossier.niveau_risque as NiveauRisque | null) ?? null,
          vr_accord_gerant: p.dossier.vr_accord_gerant === true,
          piece_expiration: (p.dossier.piece_expiration as string | null) ?? null,
          ppe_controle_fait: p.dossier.ppe_controle_fait === true,
        }
      : null,
    pieces: p.pieces as PartieEtat["pieces"],
    filtrages: p.filtrages as PartieEtat["filtrages"],
  }));
}

/** Raisons de blocage de l'affaire qui concernent ce contact. */
export function raisonsDeLaPartie(raisons: RaisonBlocage[], contactReference: string): RaisonBlocage[] {
  return raisons.filter((r) => "contact" in r && r.contact === contactReference);
}

/** Ce qui reste a faire dans la grille A a H (F et H ensemble : « ta decision »). */
export type ManqueDossier = Lettre | "FH";

/** Parties A a H encore « a faire », dans l'ordre de la grille. */
export function manquesDossier(etats: Partial<Record<Lettre, EtatPartie>>): ManqueDossier[] {
  const a = LETTRES.filter((l) => etats[l] === "a_faire");
  const fh = a.includes("F") && a.includes("H");
  const out: ManqueDossier[] = [];
  for (const l of a) {
    if (fh && l === "F") continue;
    out.push(fh && l === "H" ? "FH" : l);
  }
  return out;
}

/**
 * Bandeau de la page d'un dossier : la raison « dossier pas encore valide
 * (ou pas ouvert) » n'a pas de sens sur le dossier lui-meme ; elle est
 * remplacee par les parties de la grille encore a faire. Les autres raisons
 * (pieces, filtrage, accord du gerant...) restent.
 */
export function bandeauDossier(raisons: RaisonBlocage[], etats: Partial<Record<Lettre, EtatPartie>>): { manques: ManqueDossier[]; autres: RaisonBlocage[] } {
  const surLuiMeme = (r: RaisonBlocage) => r.cle === "dossier_non_valide" || r.cle === "dossier_non_ouvert";
  const autres = raisons.filter((r) => !surLuiMeme(r));
  if (!raisons.some(surLuiMeme)) return { manques: [], autres };
  const manques = manquesDossier(etats);
  return { manques: manques.length ? manques : ["H"], autres };
}

/** Raisons de blocage d'une partie (jamais l'alerte : elle n'est pas propre a la partie). */
export function raisonsPartie(a: AffaireComplete, contactReference: string, maintenant: Date = new Date()): { signature: Signature; date: Date | undefined; raisons: RaisonBlocage[] } {
  const { signature, date } = signatureAVenir(a, maintenant);
  const toutes = raisonsBlocageDetail({ affaire: a.affaire, parties: partiesEtatAffaire(a), signature, maintenant, dateSignature: date });
  return { signature, date, raisons: raisonsDeLaPartie(toutes, contactReference) };
}

export type PropositionRisque = { niveau: NiveauRisque | null; cle: "oui" | "manquants" | "aucun"; n: number };

/** Niveau propose (regles.ts), sous une forme traduisible a l'ecran. */
export function proposition(signaux: Signaux): PropositionRisque {
  const p = niveauRisquePropose(signaux);
  if (p.niveau === null) return { niveau: null, cle: "manquants", n: p.signauxManquants.length };
  if (p.signauxOui.length) return { niveau: p.niveau, cle: "oui", n: p.signauxOui.length };
  return { niveau: p.niveau, cle: "aucun", n: 0 };
}

export function signauxDe(d: Record<string, unknown>): Record<ColonneSignal, boolean | null> {
  return Object.fromEntries(SIGNAUX.map((s) => [s.colonne, typeof d[s.colonne] === "boolean" ? (d[s.colonne] as boolean) : null])) as Record<ColonneSignal, boolean | null>;
}

/** Vigilance renforcee applicable : risque eleve ou personne exposee. */
export function vigilanceApplicable(niveau: NiveauRisque | null, ppeReponse: ReponsePpe | null, signalPpe: boolean | null): boolean {
  return niveau === "eleve" || signalPpe === true || (typeof ppeReponse === "string" && ppeReponse.startsWith("oui_"));
}

export const LONGUEUR_JUSTIFICATION_MIN = 10;
export const LONGUEUR_TEXTE_MAX = 2000;

export type CodeErreur =
  | "interdit" | "saisie" | "introuvable" | "journal" | "cle_absente" | "justification" | "niveau_interdit" | "niveau_absent"
  | "validation" | "conditions" | "depot" | "fichier" | "fichier_trop_gros" | "ecriture" | "sql50" | "signal_niveau"
  | "deja_revu" | "pas_a_examiner" | "listes_absentes" | "contrainte" | "contact_inconnu" | "date" | "pas_societe"
  | "sql54" | "sql55" | "role" | "compte_incomplet" | "date_impossible"
  | "lecture" | "confirmation" | "pas_echu" | "effacement_reserve" | "effacement";

export type Retour = { ok: true; info?: Record<string, number> } | { ok: false; erreur: CodeErreur };

/** Niveau de risque retenu : liste fermee, justification d'au moins 10 caracteres, niveau permis par les signaux. */
export function validerRisque(input: { niveau: unknown; justification: unknown }, signaux: Signaux): { ok: true; niveau: NiveauRisque; justification: string } | { ok: false; erreur: CodeErreur } {
  if (!estDans(NIVEAUX_RISQUE, input.niveau)) return { ok: false, erreur: "saisie" };
  const j = typeof input.justification === "string" ? input.justification.trim() : "";
  if (j.length < LONGUEUR_JUSTIFICATION_MIN) return { ok: false, erreur: "justification" };
  if (j.length > LONGUEUR_TEXTE_MAX) return { ok: false, erreur: "saisie" };
  if (!niveauPermis(input.niveau, signaux)) return { ok: false, erreur: "niveau_interdit" };
  return { ok: true, niveau: input.niveau, justification: j };
}

/** Decision : liste fermee, validation obligatoire, niveau de risque deja retenu, conditions si « sous conditions ». */
export function validerDecision(
  input: { decision: unknown; validePar: unknown; conditions?: unknown },
  niveau: NiveauRisque | null,
): { ok: true; decision: Decision; validePar: Validateur; conditions: string | null } | { ok: false; erreur: CodeErreur } {
  if (!estDans(DECISIONS, input.decision)) return { ok: false, erreur: "saisie" };
  if (!estDans(VALIDATEURS, input.validePar)) return { ok: false, erreur: "validation" };
  if (!niveau) return { ok: false, erreur: "niveau_absent" };
  const c = typeof input.conditions === "string" ? input.conditions.trim() : "";
  if (c.length > LONGUEUR_TEXTE_MAX) return { ok: false, erreur: "saisie" };
  if (input.decision === "sous_conditions" && c.length < 3) return { ok: false, erreur: "conditions" };
  return { ok: true, decision: input.decision, validePar: input.validePar, conditions: input.decision === "sous_conditions" ? c : null };
}

/** Resultat d'un filtrage apres la revue (contrainte kyc_filtrages_revue). */
export function resultatApresRevue(revue: RevueFiltrage): ResultatFiltrage {
  return revue === "faux_positif" ? "aucune_correspondance" : "confirmee";
}

/** Champs « choix » modifiables du dossier, chacun avec sa liste fermee. */
export const CHAMPS_CHOIX = {
  mode_rencontre: MODES_RENCONTRE,
  objet: OBJETS_OPERATION,
} as const;
export type ChampChoix = keyof typeof CHAMPS_CHOIX;

/** Champs oui / non modifiables du dossier. */
export const CHAMPS_OUI_NON = ["e_compte_payeur_au_nom", "e_coherence", ...SIGNAUX.map((s) => s.colonne)] as const;
export type ChampOuiNon = (typeof CHAMPS_OUI_NON)[number];

/** Sources saisies a la main (resultat date). */
export const SOURCES_MANUELLES = ["pays_haut_risque", "presse_defavorable", "rbe"] as const satisfies readonly SourceFiltrage[];

/** Pieces que l'ecran gere par statut et depot. */
export const PIECES_ECRAN = [
  "piece_identite", "justificatif_domicile", "titre_sejour", "procuration_mandataire", "extrait_rcs", "statuts_coordonnes", "pouvoir_signataire",
  "extrait_rbe", "questionnaire_client", "preuve_fonds_propres", "accord_pret", "justificatifs_revenus", "notice_donnees_remise",
] as const satisfies readonly TypePiece[];

/** 4 Mo : l'hebergeur refuse tout envoi de plus de 4,5 Mo (audit IA21), comme TAILLE_MAX_SIGNE. */
export const TAILLE_MAX_PIECE = 4 * 1024 * 1024;

/** Type du fichier depose, lu dans son contenu (jamais dans son nom). */
export function typeFichier(contenu: Uint8Array): { mime: string; ext: string } | null {
  const b = Buffer.from(contenu.subarray(0, 8));
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  return null;
}

/** Document remis au client, d'apres le nom du fichier envoye. */
export function categorieDocument(nom: string): "pieces" | "questionnaire" | "notice" | null {
  if (/Pieces-a-fournir/i.test(nom)) return "pieces";
  if (/Questionnaire/i.test(nom)) return "questionnaire";
  if (/Notice/i.test(nom)) return "notice";
  return null;
}

// ---------------------------------------------------------------------------
// Liste des dossiers : lignes, filtres, rappels
// ---------------------------------------------------------------------------

export type LigneDossier = {
  reference: string;
  contact_reference: string;
  contact_nom: string;
  affaire_reference: string | null;
  role: Role | null;
  avancement: number;
  niveau_risque: NiveauRisque | null;
  decision: Decision | null;
  prochaine_revue: string | null;
  piece_expiration: string | null;
  date_acte: string | null;
  filtrages: { source: SourceFiltrage; fait_le: string; resultat: ResultatFiltrage }[];
  /** Espace conformite (dec. 2026) : controle PPE fait et partie C (beneficiaires effectifs) encore a faire. */
  ppe_controle_fait: boolean;
  beneficiaires_a_faire: boolean;
  /** Audit A9, E9 : fin des 5 ans de conservation (voir conservationDossier), et identifiant pour l'effacement confirme. */
  id?: string;
  fin_conservation?: string | null;
};

/**
 * Fin de conservation d'un dossier : la date de la base (kyc_dossiers) ou
 * celle calculee depuis la fin de relation notee sur l'affaire (l'ecran de
 * cloture n'ecrit que la). Les deux connues : la plus tardive (prudence).
 */
export function conservationDossier(finDossier: unknown, finRelationAffaire: unknown): string | null {
  const dates = [typeof finDossier === "string" ? finDossier.slice(0, 10) : null, typeof finRelationAffaire === "string" ? finConservation(finRelationAffaire) : null].filter((x): x is string => !!x && DATE.test(x));
  return dates.sort().at(-1) ?? null;
}

/** Conservation terminee : a partir du lendemain de la date. */
export const conservationEchue = (fin: string | null | undefined, aujourdhui: string): boolean => !!fin && fin.slice(0, 10) < aujourdhui;

// Espace conformite (dec. 2026) : filtres ouverts depuis les lignes de
// l'espace conformite (« voir les dossiers ou ce controle manque »).
export const FILTRES_LISTE = ["tous", "a_decider", "incomplets", "risque_eleve", "revue", "sans_filtrage", "sans_ppe", "sans_presse", "sans_beneficiaires", "a_effacer"] as const;
export type FiltreListe = (typeof FILTRES_LISTE)[number];
export const JOURS_REVUE_PROCHE = 30;

export function revueProche(l: Pick<LigneDossier, "prochaine_revue">, aujourdhui: string): boolean {
  return !!l.prochaine_revue && l.prochaine_revue.slice(0, 10) <= ajouterJours(aujourdhui, JOURS_REVUE_PROCHE);
}

export function correspond(l: LigneDossier, f: FiltreListe, aujourdhui: string): boolean {
  switch (f) {
    case "tous":
      return true;
    case "a_decider":
      return !l.decision;
    case "incomplets":
      return l.avancement < TOTAL_PARTIES;
    case "risque_eleve":
      return l.niveau_risque === "eleve";
    case "revue":
      return revueProche(l, aujourdhui);
    case "sans_filtrage":
      return !l.filtrages.some((f) => f.source === "sanctions_ue") || !l.filtrages.some((f) => f.source === "sanctions_onu");
    case "sans_ppe":
      return !l.ppe_controle_fait;
    case "sans_presse":
      return !l.filtrages.some((f) => f.source === "presse_defavorable");
    case "sans_beneficiaires":
      return l.beneficiaires_a_faire;
    case "a_effacer":
      return conservationEchue(l.fin_conservation, aujourdhui);
  }
}

export type Rappel =
  | { type: "filtrage"; dossier: string; contact: string; source: SourceFiltrage; jours: number }
  | { type: "revue"; dossier: string; contact: string; date: string }
  | { type: "expiration"; dossier: string; contact: string; date: string }
  | { type: "conservation"; dossier: string; contact: string; date: string };

/**
 * Rappels de la liste : filtrages de plus de 30 jours a la date de l'acte
 * (acte a venir), revues dans les 30 jours (ou depassees), pieces d'identite
 * qui expirent dans les 60 jours (ou expirees). Dossier dont les 5 ans de
 * conservation sont passes : ce seul rappel, tant qu'il n'est pas efface.
 */
export function rappelsDossiers(lignes: LigneDossier[], aujourdhui: string): Rappel[] {
  const out: Rappel[] = [];
  for (const l of lignes) {
    if (conservationEchue(l.fin_conservation, aujourdhui)) {
      out.push({ type: "conservation", dossier: l.reference, contact: l.contact_reference, date: l.fin_conservation!.slice(0, 10) });
      continue;
    }
    if (l.date_acte && l.date_acte.slice(0, 10) >= aujourdhui) {
      const p: PartieEtat = { role: l.role ?? "acquereur", contact_reference: l.contact_reference, dossier: { reference: l.reference, decision: null, valide_le: null, niveau_risque: null }, pieces: [], filtrages: l.filtrages };
      for (const r of filtragesARefaire([p], new Date(`${l.date_acte.slice(0, 10)}T12:00:00Z`))) {
        out.push({ type: "filtrage", dossier: l.reference, contact: l.contact_reference, source: r.source, jours: r.jours });
      }
    }
    if (revueProche(l, aujourdhui)) out.push({ type: "revue", dossier: l.reference, contact: l.contact_reference, date: l.prochaine_revue!.slice(0, 10) });
    if (l.piece_expiration && DATE.test(l.piece_expiration.slice(0, 10)) && l.piece_expiration.slice(0, 10) <= ajouterJours(aujourdhui, JOURS_EXPIRATION_PROCHE)) {
      out.push({ type: "expiration", dossier: l.reference, contact: l.contact_reference, date: l.piece_expiration.slice(0, 10) });
    }
  }
  return out;
}

export const DELAI_REFILTRAGE = DELAI_REFILTRAGE_JOURS;

// ===========================================================================
// 2. Lecture
// ===========================================================================

type Erreur = { code?: string } | null | undefined;
const ABSENT = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);
export const estAbsent = (e: Erreur) => !!e && ABSENT.has(String(e.code ?? ""));

export function nomAffiche(c: Record<string, unknown> | null | undefined): string {
  if (!c) return "";
  return [c.prenom, c.nom].filter((x): x is string => typeof x === "string" && x.trim() !== "").join(" ").trim();
}

export type PieceVue = { id: string; statut: StatutPiece; date_reception: string | null; a_fichier: boolean };
export type FiltrageVue = {
  id: string;
  source: SourceFiltrage;
  contact_reference: string;
  fait_le: string;
  resultat: ResultatFiltrage;
  version_liste: string | null;
  revue: RevueFiltrage | null;
  revue_le: string | null;
};
export type BeneficiaireVue = {
  id: string;
  personne_reference: string;
  personne_nom: string;
  pourcentage: number | null;
  type_controle: TypeControle;
  identite_verifiee: boolean;
  conforme_rbe: boolean | null;
  rbe_extrait_depose: boolean;
  rbe_date: string | null;
};
export type JournalVue = { qui: string; objet: string; action: string; le: string };
export type DocumentVue = { cle: "pieces" | "questionnaire" | "notice"; envoye_le: string | null; recue_le: string | null };

export type DossierVue = {
  aujourdhui: string;
  sql50: boolean;
  cleAbsente: boolean;
  dossier: {
    id: string;
    reference: string;
    cree_le: string;
    etats: Record<Lettre, EtatPartie>;
    mode_rencontre: string | null;
    objet: string | null;
    piece_vue_original_le: string | null;
    piece_type: TypePieceIdentite | null;
    piece_numero: string | null;
    piece_expiration: string | null;
    etat_piece: EtatPieceIdentite | null;
    ppe_reponse: ReponsePpe;
    ppe_controle_fait: boolean;
    signaux: Record<ColonneSignal, boolean | null>;
    niveau_risque: NiveauRisque | null;
    justification_risque: string | null;
    vr: { origine: boolean; justificatifs: boolean; raison: boolean; accord: boolean; accord_le: string | null; suivi: boolean };
    decision: Decision | null;
    conditions_decision: string | null;
    valide_par: Validateur | null;
    valide_le: string | null;
    prochaine_revue: string | null;
    fin_conservation: string | null;
    e_compte_payeur_au_nom: boolean | null;
    e_coherence: boolean | null;
    /** Documents exacts : vendeur, compte qui recoit le prix au nom du client ? */
    compte_recoit_au_nom: boolean | null;
    /** « Non » : titulaire du compte et raison (dechiffres). */
    compte_titulaire: string | null;
    compte_raison: string | null;
  };
  /** Partie E : affichee seulement pour qui paie (sinon « Sans objet » d'office, avec la raison). */
  origineFonds: OrigineFonds;
  contact: { id: string; reference: string; nom: string; type_contact: TypeContact; consentement_offres: boolean | null };
  partie: { role: Role; avec_pret: boolean | null; est_societe: boolean };
  affaire: { reference: string; type_affaire: TypeAffaire } | null;
  bien: { reference: string | null; titre: string | null; prix: number | null } | null;
  charge_par: string | null;
  pieces: Partial<Record<TypePiece, PieceVue>>;
  beneficiaires: BeneficiaireVue[];
  filtrages: FiltrageVue[];
  refiltrage: { contact: string; source: SourceFiltrage; jours: number }[];
  signature: Signature;
  raisons: RaisonBlocage[];
  /** Regle de blocage non calculable (affaire mal lue) : ni vert ni « complet ». */
  blocageInconnu: boolean;
  /** Absent (undefined) pour qui n'est ni responsable ni suppleant : rien n'est affiche. */
  alerteOuverte?: boolean;
  validateurs: Record<Validateur, string>;
  documents: DocumentVue[];
  journal: JournalVue[];
  proposition: PropositionRisque;
  niveauxPermis: NiveauRisque[];
};

export type ChargementDossier = { ok: true; vue: DossierVue } | { ok: false; erreur: "introuvable" | "journal" | "lecture" };

const parEtat = (v: unknown): EtatPartie => (estDans(ETATS_PARTIE, v) ? v : "a_faire");

/**
 * Charge l'ecran d'un dossier. L'ouverture est journalisee AVANT toute
 * lecture du contenu (ouvrirDossier) : journal indisponible, refus.
 */
export async function chargerEcranDossier(svc: SupabaseClient, qui: string, reference: string, maintenant: Date = new Date()): Promise<ChargementDossier> {
  if (!REF_DOSSIER.test(reference)) return { ok: false, erreur: "introuvable" };
  // Audit I170 : une lecture en panne ferme l'ecran (« lecture impossible »),
  // jamais un dossier affiche avec des pieces ou des filtrages en moins.
  const illisible: ChargementDossier = { ok: false, erreur: "lecture" };
  const enPanne = (e: Erreur) => !!e && !estAbsent(e);
  const { data: trouve, error: eTrouve } = await svc.from("kyc_dossiers").select("id").eq("reference", reference).maybeSingle();
  if (eTrouve) return illisible;
  if (!trouve) return { ok: false, erreur: "introuvable" };
  const o = await ouvrirDossier(svc, qui, trouve.id as string);
  if (!o.ok) return { ok: false, erreur: o.erreur === "journal" ? "journal" : o.erreur === "introuvable" ? "introuvable" : "lecture" };
  const d = o.valeur as Record<string, unknown> & { illisibles?: string[] };
  const aujourdhui = aujourdhuiLux(maintenant);
  let sql50 = "piece_vue_original_le" in d;

  const { data: partie } = await svc.from("crm_parties").select("id,role,avec_pret,affaire_id,contact_id,societe_representee_id").eq("id", d.partie_id as string).maybeSingle();
  if (!partie) return { ok: false, erreur: "lecture" };
  const { data: cBrut, error: eC } = await svc.from("crm_contacts").select("*").eq("id", partie.contact_id as string).maybeSingle();
  if (eC) return illisible;
  const contact = cBrut ? (ouvrir("crm_contacts", cBrut as Record<string, unknown>) as Record<string, unknown> & { illisibles?: string[] }) : null;
  if (contact && !("consentement_offres" in contact)) sql50 = false;
  const cleAbsente = !!(d.illisibles?.length || contact?.illisibles?.length);
  const estSociete = contact?.type_contact === "societe" || !!partie.societe_representee_id;
  const societeId = contact?.type_contact === "societe" ? (partie.contact_id as string) : ((partie.societe_representee_id as string | null) ?? null);

  // Affaire (regle de blocage), bien, charge.
  const a = await chargerAffaire(svc, partie.affaire_id as string);
  const { data: aBrut, error: eA } = await svc.from("crm_affaires").select("*").eq("id", partie.affaire_id as string).maybeSingle();
  if (enPanne(eA)) return illisible;
  if (eA) sql50 = false;
  const aff = (aBrut ?? {}) as Record<string, unknown>;
  if (aBrut && !("date_acte" in aff)) sql50 = false;
  let signature: Signature = "compromis";
  let raisons: RaisonBlocage[] = [];
  let refiltrage: DossierVue["refiltrage"] = [];
  // Partie absente de l'affaire lue (lecture incomplete) : on ne dit jamais « rien ne bloque ».
  const blocageInconnu = !a.ok || !contact || !a.valeur.parties.some((p) => p.id === partie.id);
  if (a.ok && contact && !blocageInconnu) {
    const r = raisonsPartie(a.valeur, contact.reference as string, maintenant);
    signature = r.signature;
    raisons = r.raisons;
    const etat = partiesEtatAffaire(a.valeur).filter((p) => p.contact_reference === contact.reference);
    // Date prevue de la signature (celle de la carte du Briefing), sinon l'acte note a la cloture, sinon aujourd'hui.
    const dateActe = r.date ?? (typeof aff.date_acte === "string" ? new Date(`${aff.date_acte}T12:00:00Z`) : maintenant);
    refiltrage = filtragesARefaire(etat, dateActe).map((x) => ({ contact: x.contact_reference, source: x.source, jours: x.jours }));
  }

  // Documents exacts : partie E « Sans objet » d'office pour qui ne paie pas
  // (vendeur, bailleur, mandataire, loyer de moins de 10 000 EUR), enregistree
  // une fois (journal d'abord ; journal indisponible : affichee seulement).
  const of = origineFonds(partie.role as string, (aff.type_affaire as string | undefined) ?? (a.ok ? a.valeur.affaire.type_affaire : null), (aff.prix as number | null | undefined) ?? (a.ok ? a.valeur.affaire.prix : null));
  if (!of.applicable && d.etat_e_origine_fonds !== "sans_objet") {
    const cible = { id: d.id as string, reference };
    if (await tracer(svc, qui, cible, `etat_e_origine_fonds sans_objet auto ${of.raison}`)) await maj(svc, cible, { etat_e_origine_fonds: "sans_objet" });
  } else if (of.applicable && d.etat_e_origine_fonds === "sans_objet") {
    // La partie E s'applique de nouveau : « Sans objet » ne vaut plus, retour a « A faire ».
    const cible = { id: d.id as string, reference };
    if (await tracer(svc, qui, cible, "etat_e_origine_fonds a_faire auto applicable")) await maj(svc, cible, { etat_e_origine_fonds: "a_faire" });
  }

  // Pieces : la plus recente par type.
  const { data: pc, error: eP } = await svc.from("kyc_pieces").select("id,type_piece,statut,date_reception,fichier_chemin,cree_le").eq("dossier_id", d.id as string).order("cree_le", { ascending: true });
  if (eP) return illisible;
  const pieces: Partial<Record<TypePiece, PieceVue>> = {};
  for (const p of (pc ?? []) as Record<string, unknown>[]) {
    if (!estDans(TYPES_PIECE, p.type_piece) || !estDans(STATUTS_PIECE, p.statut)) continue;
    pieces[p.type_piece] = { id: p.id as string, statut: p.statut, date_reception: (p.date_reception as string | null) ?? null, a_fichier: !!p.fichier_chemin };
  }

  // Filtrages : le plus recent par source et par personne.
  const lireFiltrages = (colonnes: string) => svc.from("kyc_filtrages").select(colonnes).eq("dossier_id", d.id as string).order("fait_le", { ascending: false });
  let rf = await lireFiltrages("id,contact_id,source,fait_le,resultat,version_liste,revue,revue_le");
  if (rf.error && estAbsent(rf.error)) {
    sql50 = false;
    rf = await lireFiltrages("id,contact_id,source,fait_le,resultat,version_liste");
  }
  if (rf.error) return illisible;
  const lignesF = (rf.data ?? []) as unknown as Record<string, unknown>[];
  const ids = [...new Set(lignesF.map((f) => f.contact_id as string))];
  const refs = new Map<string, string>();
  if (ids.length) {
    const { data: cs, error: eR } = await svc.from("crm_contacts").select("id,reference").in("id", ids);
    if (eR) return illisible;
    for (const c of (cs ?? []) as { id: string; reference: string }[]) refs.set(c.id, c.reference);
  }
  const vus = new Set<string>();
  const filtrages: FiltrageVue[] = [];
  for (const f of lignesF) {
    const k = `${f.source}|${f.contact_id}`;
    if (vus.has(k)) continue;
    vus.add(k);
    filtrages.push({
      id: f.id as string,
      source: f.source as SourceFiltrage,
      contact_reference: refs.get(f.contact_id as string) ?? "",
      fait_le: f.fait_le as string,
      resultat: f.resultat as ResultatFiltrage,
      version_liste: (f.version_liste as string | null) ?? null,
      revue: (f.revue as RevueFiltrage | null | undefined) ?? null,
      revue_le: (f.revue_le as string | null | undefined) ?? null,
    });
  }

  // Beneficiaires effectifs (societe).
  const beneficiaires: BeneficiaireVue[] = [];
  if (societeId) {
    const { data: bs, error: eB } = await svc.from("kyc_beneficiaires").select("*, personne:crm_contacts!kyc_beneficiaires_personne_id_fkey(reference,nom,prenom)").eq("societe_id", societeId).order("cree_le", { ascending: true });
    if (eB) return illisible;
    for (const b of (bs ?? []) as Record<string, unknown>[]) {
      const per = b.personne ? (ouvrir("crm_contacts", b.personne as Record<string, unknown>) as Record<string, unknown>) : null;
      beneficiaires.push({
        id: b.id as string,
        personne_reference: (per?.reference as string) ?? "",
        personne_nom: nomAffiche(per),
        pourcentage: b.pourcentage === null || b.pourcentage === undefined ? null : Number(b.pourcentage),
        type_controle: b.type_controle as TypeControle,
        identite_verifiee: b.identite_verifiee === true,
        conforme_rbe: typeof b.conforme_rbe === "boolean" ? b.conforme_rbe : null,
        rbe_extrait_depose: b.rbe_extrait_depose === true,
        rbe_date: (b.rbe_date as string | null) ?? null,
      });
    }
  }

  // Alerte : seulement pour le responsable et le suppleant (sinon undefined).
  const alerteOuverte = await alerteOuverteSurAffaire(svc, qui, partie.affaire_id as string);
  const { data: reg, error: eReg } = await svc.from("conformite_reglages").select("responsable_nom,suppleant_nom,responsable_email,suppleant_email").eq("id", 1).maybeSingle();
  if (enPanne(eReg)) return illisible;
  const annuaire = annuaireDepuis(reg as Record<string, unknown> | null);

  // Documents remis au client.
  const { data: envois, error: eEnv } = await svc.from("envois_documents_client").select("documents,envoye_le,resultat").eq("partie_id", partie.id as string).order("envoye_le", { ascending: false });
  if (enPanne(eEnv)) return illisible;
  const envoye: Partial<Record<DocumentVue["cle"], string>> = {};
  for (const e of (envois ?? []) as { documents: string[]; envoye_le: string; resultat: string }[]) {
    if (e.resultat !== "envoye") continue;
    for (const n of e.documents ?? []) {
      const c = categorieDocument(n);
      if (c && !envoye[c]) envoye[c] = e.envoye_le;
    }
  }
  const recue = (t: TypePiece) => (pieces[t]?.statut === "recue" ? (pieces[t]?.date_reception ?? null) : null);
  const documents: DocumentVue[] = [
    { cle: "pieces", envoye_le: envoye.pieces ?? null, recue_le: null },
    { cle: "questionnaire", envoye_le: envoye.questionnaire ?? null, recue_le: recue("questionnaire_client") },
    { cle: "notice", envoye_le: envoye.notice ?? null, recue_le: recue("notice_donnees_remise") },
  ];

  // Journal d'acces de ce dossier et de ses pieces.
  const { data: jl, error: eJ } = await svc.from("journal_acces_conformite").select("qui,objet,action,le").eq("cible_reference", reference).order("le", { ascending: false }).limit(6);
  if (enPanne(eJ)) return illisible;
  const journal = ((jl ?? []) as JournalVue[]).map((j) => ({ qui: nomAdmin(j.qui, annuaire), objet: j.objet, action: j.action, le: j.le }));

  const signaux = signauxDe(d);
  const niveau = estDans(NIVEAUX_RISQUE, d.niveau_risque) ? d.niveau_risque : null;
  const expiration = (d.piece_expiration as string | null) ?? null;
  const prix = a.ok ? a.valeur.affaire.prix : null;
  return {
    ok: true,
    vue: {
      aujourdhui,
      sql50,
      cleAbsente,
      dossier: {
        id: d.id as string,
        reference,
        cree_le: d.cree_le as string,
        etats: Object.fromEntries(PARTIES_DOSSIER.map((p) => [p.lettre, p.lettre === "E" ? etatEffectifE(d[p.colonne], of) : parEtat(d[p.colonne])])) as Record<Lettre, EtatPartie>,
        mode_rencontre: (d.mode_rencontre as string | null) ?? null,
        objet: (d.objet as string | null) ?? null,
        piece_vue_original_le: (d.piece_vue_original_le as string | null | undefined) ?? null,
        piece_type: estDans(TYPES_PIECE_IDENTITE, d.piece_type) ? d.piece_type : null,
        piece_numero: (d.piece_numero as string | null) ?? null,
        piece_expiration: expiration,
        etat_piece: etatPieceIdentite(expiration, aujourdhui),
        ppe_reponse: (d.ppe_reponse as ReponsePpe) ?? "sans_reponse",
        ppe_controle_fait: d.ppe_controle_fait === true,
        signaux,
        niveau_risque: niveau,
        justification_risque: (d.justification_risque as string | null) ?? null,
        vr: {
          origine: d.vr_origine_patrimoine === true,
          justificatifs: d.vr_justificatifs_supplementaires === true,
          raison: d.vr_raison_economique === true,
          accord: d.vr_accord_gerant === true,
          accord_le: (d.vr_accord_gerant_le as string | null) ?? null,
          suivi: d.vr_suivi_renforce === true,
        },
        decision: estDans(DECISIONS, d.decision) ? d.decision : null,
        conditions_decision: (d.conditions_decision as string | null) ?? null,
        valide_par: estDans(VALIDATEURS, d.valide_par) ? d.valide_par : null,
        valide_le: (d.valide_le as string | null) ?? null,
        prochaine_revue: (d.prochaine_revue as string | null) ?? null,
        fin_conservation: conservationDossier(d.fin_conservation, aff.fin_relation),
        e_compte_payeur_au_nom: typeof d.e_compte_payeur_au_nom === "boolean" ? d.e_compte_payeur_au_nom : null,
        e_coherence: typeof d.e_coherence === "boolean" ? d.e_coherence : null,
        compte_recoit_au_nom: typeof d.compte_recoit_au_nom === "boolean" ? d.compte_recoit_au_nom : null,
        compte_titulaire: typeof d.compte_titulaire === "string" ? d.compte_titulaire : null,
        compte_raison: typeof d.compte_raison === "string" ? d.compte_raison : null,
      },
      origineFonds: of,
      contact: {
        id: partie.contact_id as string,
        reference: (contact?.reference as string) ?? "",
        nom: nomAffiche(contact),
        type_contact: (contact?.type_contact as TypeContact) ?? "personne_physique",
        consentement_offres: typeof contact?.consentement_offres === "boolean" ? contact.consentement_offres : null,
      },
      partie: { role: partie.role as Role, avec_pret: (partie.avec_pret as boolean | null) ?? null, est_societe: estSociete },
      affaire: a.ok ? { reference: a.valeur.affaire.reference, type_affaire: a.valeur.affaire.type_affaire } : null,
      bien: a.ok && a.valeur.bien ? { reference: a.valeur.bien.reference, titre: a.valeur.bien.titre, prix } : a.ok ? { reference: null, titre: null, prix } : null,
      charge_par: nomAdmin((typeof aff.charge_par === "string" && aff.charge_par) || (typeof contact?.charge_par === "string" && contact.charge_par) || null, annuaire) || null,
      pieces,
      beneficiaires,
      filtrages,
      refiltrage,
      signature,
      raisons,
      blocageInconnu,
      ...(alerteOuverte === undefined ? {} : { alerteOuverte }),
      validateurs: { responsable: (reg?.responsable_nom as string) ?? "", suppleant: (reg?.suppleant_nom as string) ?? "" },
      documents,
      journal,
      proposition: proposition(signaux),
      niveauxPermis: NIVEAUX_RISQUE.map((n) => n.code).filter((n) => niveauPermis(n, signaux)),
    },
  };
}

const un = (v: unknown): Record<string, unknown> | null => (Array.isArray(v) ? ((v[0] as Record<string, unknown>) ?? null) : ((v as Record<string, unknown> | null) ?? null));
const PAGE = 1000;

export type ListeDossiers = { lignes: LigneDossier[]; sql50: boolean; cleAbsente: boolean; erreur?: "journal" | "lecture" };

/**
 * Lignes de la liste des dossiers (expiration dechiffree sur le serveur),
 * toutes, par pages de 1 000.
 * Avec `qui` (l'ecran) : une ligne au journal AVANT la lecture des noms (audit
 * IA19) ; journal ou lecture en panne : `erreur`, jamais « aucun dossier »
 * (audit I168).
 * Sans `qui` (rapport du jour) : aucun nom n'est demande a la base ; lecture
 * en panne : exception.
 */
export async function chargerListeDossiers(svc: SupabaseClient, qui?: string): Promise<ListeDossiers> {
  if (qui !== undefined && !(await journaliser(svc, { qui, objet: "dossier", action: "ouverture", detail: "liste" }))) return { lignes: [], sql50: true, cleAbsente: false, erreur: "journal" };
  const etats = PARTIES_DOSSIER.map((p) => p.colonne).join(",");
  const contact = qui === undefined ? "reference" : "reference,nom,prenom";
  const base = `id,reference,${etats},niveau_risque,decision,prochaine_revue,piece_expiration,fin_conservation,ppe_controle_fait,kyc_filtrages(source,fait_le,resultat),crm_parties(role,contact:crm_contacts!crm_parties_contact_id_fkey(${contact}),crm_affaires(reference,type_affaire,prix,AFF))`;
  let sql50 = true;
  const data: Record<string, unknown>[] = [];
  for (let de = 0; ; de += PAGE) {
    const page = (colonnes: string) => svc.from("kyc_dossiers").select(colonnes).order("reference", { ascending: false }).range(de, de + PAGE - 1);
    let r = await page(sql50 ? base.replace("AFF", "date_acte,fin_relation") : base.replace(",AFF", ""));
    if (sql50 && r.error && estAbsent(r.error)) {
      sql50 = false;
      r = await page(base.replace(",AFF", ""));
    }
    if (r.error || !r.data) {
      console.error("[conformite/dossiers] liste illisible", { code: r.error?.code });
      if (qui === undefined) throw new ErreurPage(casDeLaBase(r.error), "dossiers_illisibles");
      return { lignes: [], sql50, cleAbsente: false, erreur: "lecture" };
    }
    data.push(...(r.data as unknown as Record<string, unknown>[]));
    if (r.data.length < PAGE) break;
  }
  let cleAbsente = false;
  const lignes = data.map((r) => {
    const d = ouvrir("kyc_dossiers", r) as Record<string, unknown> & { illisibles?: string[] };
    const p = un(r.crm_parties);
    const c = p ? un(p.contact) : null;
    const co = c ? (ouvrir("crm_contacts", c) as Record<string, unknown> & { illisibles?: string[] }) : null;
    const af = p ? un(p.crm_affaires) : null;
    if (d.illisibles?.length || co?.illisibles?.length) cleAbsente = true;
    return {
      id: d.id as string,
      fin_conservation: conservationDossier(d.fin_conservation, af?.fin_relation),
      reference: d.reference as string,
      contact_reference: (co?.reference as string) ?? "",
      contact_nom: qui === undefined ? "" : nomAffiche(co),
      affaire_reference: (af?.reference as string | null) ?? null,
      role: (p?.role as Role | null) ?? null,
      avancement: avancement({ ...d, etat_e_origine_fonds: etatEffectifE(d.etat_e_origine_fonds, origineFonds(p?.role as string | undefined, af?.type_affaire as string | undefined, af?.prix as number | null | undefined)) }),
      niveau_risque: estDans(NIVEAUX_RISQUE, d.niveau_risque) ? d.niveau_risque : null,
      decision: estDans(DECISIONS, d.decision) ? d.decision : null,
      prochaine_revue: (d.prochaine_revue as string | null) ?? null,
      piece_expiration: (d.piece_expiration as string | null) ?? null,
      date_acte: (af?.date_acte as string | null | undefined) ?? null,
      filtrages: ((r.kyc_filtrages as LigneDossier["filtrages"]) ?? []),
      ppe_controle_fait: r.ppe_controle_fait === true,
      beneficiaires_a_faire: r.etat_c_beneficiaires === "a_faire",
    } satisfies LigneDossier;
  });
  return { lignes, sql50, cleAbsente };
}

// ===========================================================================
// 3. Ecritures (apres requireAdmin, dans l'action serveur)
// ===========================================================================

type DossierCharge = { id: string; reference: string } & Record<string, unknown>;

/** Ligne du dossier, ou le code du refus : une panne de lecture n'est jamais « introuvable » (audit I170). */
async function chargerDossier(svc: SupabaseClient, dossierId: unknown, colonnes = ""): Promise<DossierCharge | "introuvable" | "lecture" | "sql50"> {
  if (typeof dossierId !== "string" || !UUID.test(dossierId)) return "introuvable";
  const { data, error } = await svc.from("kyc_dossiers").select(`id,reference${colonnes ? `,${colonnes}` : ""}`).eq("id", dossierId).maybeSingle();
  if (error) return estAbsent(error) ? "sql50" : "lecture";
  return (data as DossierCharge | null) ?? "introuvable";
}

/** Ligne au journal AVANT l'ecriture : false, rien n'est ecrit. */
function tracer(svc: SupabaseClient, qui: string, d: DossierCharge, detail: string, objet: "dossier" | "piece" = "dossier", action: "modification" | "creation" = "modification") {
  return journaliser(svc, { qui, objet, action, cible_id: d.id, cible_reference: d.reference, detail });
}

function erreurBase(e: Erreur): CodeErreur {
  if (estAbsent(e)) return "sql50";
  if (e && String(e.code) === "23514") return "contrainte";
  return "ecriture";
}

async function maj(svc: SupabaseClient, d: DossierCharge, ligne: Record<string, unknown>): Promise<Retour> {
  const { error } = await svc.from("kyc_dossiers").update(ligne).eq("id", d.id);
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

/** Role de la partie et affaire du dossier : partie E applicable ou non. */
async function origineFondsDuDossier(svc: SupabaseClient, partieId: unknown): Promise<{ role: string; of: OrigineFonds } | null | "lecture"> {
  if (typeof partieId !== "string") return null;
  const { data: p, error: eP } = await svc.from("crm_parties").select("role,affaire_id").eq("id", partieId).maybeSingle();
  if (eP) return "lecture";
  if (!p) return null;
  const { data: a, error: eA } = await svc.from("crm_affaires").select("type_affaire,prix").eq("id", (p as Record<string, unknown>).affaire_id as string).maybeSingle();
  if (eA) return "lecture";
  const role = String((p as Record<string, unknown>).role ?? "");
  return { role, of: origineFonds(role, (a as Record<string, unknown> | null)?.type_affaire as string | undefined, (a as Record<string, unknown> | null)?.prix as number | null | undefined) };
}

export async function modifierEtatPartie(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; lettre?: unknown; etat?: unknown }): Promise<Retour> {
  const col = colonneEtat(String(input?.lettre ?? ""));
  if (!col || !estDans(ETATS_PARTIE, input.etat)) return { ok: false, erreur: "saisie" };
  const d = await chargerDossier(svc, input.dossierId, input.lettre === "E" ? "partie_id" : "");
  if (typeof d === "string") return { ok: false, erreur: d };
  // Partie E « Sans objet » d'office pour qui ne paie pas : elle ne se rouvre pas.
  // Pour qui paie (acquereur, locataire de 10 000 EUR ou plus) : jamais « Sans objet ».
  if (input.lettre === "E") {
    const r = await origineFondsDuDossier(svc, d.partie_id);
    if (r === "lecture") return { ok: false, erreur: "lecture" };
    if (r && !r.of.applicable && input.etat !== "sans_objet") return { ok: false, erreur: "role" };
    if (r && r.of.applicable && input.etat === "sans_objet") return { ok: false, erreur: "role" };
  }
  if (!(await tracer(svc, qui, d, col))) return { ok: false, erreur: "journal" };
  return maj(svc, d, { [col]: input.etat });
}

export async function modifierChoix(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; champ?: unknown; valeur?: unknown }): Promise<Retour> {
  const champ = input?.champ;
  if (typeof champ !== "string" || !(champ in CHAMPS_CHOIX)) return { ok: false, erreur: "saisie" };
  const liste = CHAMPS_CHOIX[champ as ChampChoix];
  if (input.valeur !== null && !estDans(liste, input.valeur)) return { ok: false, erreur: "saisie" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, champ))) return { ok: false, erreur: "journal" };
  return maj(svc, d, { [champ]: input.valeur });
}

export async function modifierOuiNon(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; champ?: unknown; valeur?: unknown }): Promise<Retour> {
  const champ = input?.champ;
  if (typeof champ !== "string" || !(CHAMPS_OUI_NON as readonly string[]).includes(champ)) return { ok: false, erreur: "saisie" };
  if (input.valeur !== null && typeof input.valeur !== "boolean") return { ok: false, erreur: "saisie" };
  const d = await chargerDossier(svc, input.dossierId, "niveau_risque");
  if (typeof d === "string") return { ok: false, erreur: d };
  // Un signal a « oui » impose le risque eleve (contrainte kyc_dossiers_signal_eleve).
  if (champ.startsWith("signal_") && input.valeur === true && d.niveau_risque && d.niveau_risque !== "eleve") return { ok: false, erreur: "signal_niveau" };
  if (!(await tracer(svc, qui, d, champ))) return { ok: false, erreur: "journal" };
  return maj(svc, d, { [champ]: input.valeur });
}

/**
 * Compte au nom du client (Documents exacts) : vendeur, compte qui recoit le
 * prix ; acquereur ou locataire, compte qui paie. « Non » : titulaire et
 * raison, TOUJOURS chiffres (f1:). Question refusee pour un autre role.
 */
export async function modifierCompte(
  svc: SupabaseClient,
  qui: string,
  input: { dossierId?: unknown; champ?: unknown; valeur?: unknown; titulaire?: unknown; raison?: unknown },
  opts: { key?: Buffer } = {},
): Promise<Retour> {
  if (input?.champ !== "compte_recoit_au_nom" && input?.champ !== "e_compte_payeur_au_nom") return { ok: false, erreur: "saisie" };
  const v = validerCompte({ valeur: input.valeur, titulaire: input.titulaire, raison: input.raison });
  if (!v.ok) return v;
  const d = await chargerDossier(svc, input.dossierId, "partie_id");
  if (typeof d === "string") return { ok: false, erreur: d };
  const r = await origineFondsDuDossier(svc, d.partie_id);
  if (!r || r === "lecture") return { ok: false, erreur: r ?? "introuvable" };
  if (champCompteDuRole(r.role, r.of) !== input.champ) return { ok: false, erreur: "role" };
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("kyc_dossiers", { [input.champ]: v.valeur, compte_titulaire: v.titulaire, compte_raison: v.raison }, opts);
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, input.champ))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("kyc_dossiers").update(ligne).eq("id", d.id);
  if (error && estAbsent(error)) return { ok: false, erreur: "sql55" };
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

export async function modifierPieceVueOriginal(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; date?: unknown }): Promise<Retour> {
  const date = input?.date === "" || input?.date === null ? null : input?.date;
  if (date !== null && (typeof date !== "string" || !DATE.test(date))) return { ok: false, erreur: "date" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, "piece_vue_original_le"))) return { ok: false, erreur: "journal" };
  return maj(svc, d, { piece_vue_original_le: date });
}

/** Piece d'identite : type en clair, numero et expiration TOUJOURS chiffres. */
export function lignePieceIdentite(input: { type: TypePieceIdentite | null; numero: string | null; expiration: string | null }, opts: { key?: Buffer } = {}): Record<string, unknown> {
  return sceller("kyc_dossiers", { piece_type: input.type, piece_numero: input.numero, piece_expiration: input.expiration }, opts);
}

export async function modifierPieceIdentite(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; type?: unknown; numero?: unknown; expiration?: unknown }): Promise<Retour> {
  const type = input?.type === "" || input?.type === null ? null : input?.type;
  if (type !== null && !estDans(TYPES_PIECE_IDENTITE, type)) return { ok: false, erreur: "saisie" };
  const numero = typeof input.numero === "string" ? input.numero.trim() : "";
  if (numero.length > 60) return { ok: false, erreur: "saisie" };
  const expiration = typeof input.expiration === "string" ? input.expiration.trim() : "";
  if (expiration && !DATE.test(expiration)) return { ok: false, erreur: "date" };
  // 24 dec. 2026 : une date qui n'existe pas (31 fevrier...) a son propre message.
  if (expiration && !dateExiste(expiration)) return { ok: false, erreur: "date_impossible" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  let ligne: Record<string, unknown>;
  try {
    ligne = lignePieceIdentite({ type: type as TypePieceIdentite | null, numero: numero || null, expiration: expiration || null });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, "piece_identite"))) return { ok: false, erreur: "journal" };
  return maj(svc, d, ligne);
}

type PieceLue = { id: string; date_reception: string | null; fichier_chemin: string | null };

/** Derniere piece de ce type ; "lecture" si la base ne repond pas (audit E37), jamais « aucune piece ». */
async function pieceExistante(svc: SupabaseClient, dossierId: string, type: TypePiece): Promise<PieceLue | null | "lecture"> {
  const { data, error } = await svc.from("kyc_pieces").select("id,date_reception,fichier_chemin").eq("dossier_id", dossierId).eq("type_piece", type).order("cree_le", { ascending: false }).limit(1);
  if (error) return "lecture";
  return ((data ?? [])[0] as PieceLue | undefined) ?? null;
}

export async function modifierStatutPiece(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; typePiece?: unknown; statut?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  if (!estDans(TYPES_PIECE, input?.typePiece) || !estDans(STATUTS_PIECE, input.statut)) return { ok: false, erreur: "saisie" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  const ex = await pieceExistante(svc, d.id, input.typePiece);
  if (ex === "lecture") return { ok: false, erreur: "lecture" };
  if (!(await tracer(svc, qui, d, `statut ${input.typePiece}`, "piece"))) return { ok: false, erreur: "journal" };
  const ligne: Record<string, unknown> = { statut: input.statut };
  if (input.statut === "recue" && !ex?.date_reception) ligne.date_reception = aujourdhuiLux(maintenant);
  const { error } = ex
    ? await svc.from("kyc_pieces").update(ligne).eq("id", ex.id)
    : await svc.from("kyc_pieces").insert({ dossier_id: d.id, type_piece: input.typePiece, ...ligne });
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

/** Depot du fichier deja chiffre dans l'espace prive « conformite » (fourni par l'action, cote admin). */
export type DepotChiffre = (chemin: string, chiffre: Buffer) => Promise<boolean>;

/** Retrait d'un fichier qui vient d'etre depose (l'ecriture en base a echoue). */
export type RetraitFichier = (chemin: string) => Promise<boolean>;

/**
 * Depot d'une piece : chiffree, espace prive « conformite », statut recue date
 * du jour. Ecriture en base en echec : le fichier depose est retire (audit
 * E10, I174). Piece remplacee : l'ancien fichier est garde, son chemin (une
 * reference et un numero, jamais un nom) est note au journal.
 */
export async function deposerPiece(
  svc: SupabaseClient,
  qui: string,
  input: { dossierId?: unknown; typePiece?: unknown; contenu?: Uint8Array | null },
  depot: DepotChiffre,
  maintenant: Date = new Date(),
  retirer?: RetraitFichier,
): Promise<Retour> {
  if (!estDans(TYPES_PIECE, input?.typePiece)) return { ok: false, erreur: "saisie" };
  const contenu = input.contenu;
  if (!contenu || contenu.length === 0) return { ok: false, erreur: "fichier" };
  if (contenu.length > TAILLE_MAX_PIECE) return { ok: false, erreur: "fichier_trop_gros" };
  if (!typeFichier(contenu)) return { ok: false, erreur: "fichier" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  let chemin: string;
  let chiffre: Buffer;
  try {
    chemin = cheminFichier(d.reference, "piece");
    chiffre = chiffrerFichier(Buffer.from(contenu), chemin);
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const ex = await pieceExistante(svc, d.id, input.typePiece);
  if (ex === "lecture") return { ok: false, erreur: "lecture" };
  if (!(await tracer(svc, qui, d, `depot ${input.typePiece}${ex?.fichier_chemin ? `, remplace ${ex.fichier_chemin}` : ""}`, "piece", "creation"))) return { ok: false, erreur: "journal" };
  if (!(await depot(chemin, chiffre))) return { ok: false, erreur: "depot" };
  const ligne = { fichier_chemin: chemin, statut: "recue", date_reception: aujourdhuiLux(maintenant) };
  const { error } = ex
    ? await svc.from("kyc_pieces").update(ligne).eq("id", ex.id)
    : await svc.from("kyc_pieces").insert({ dossier_id: d.id, type_piece: input.typePiece, ...ligne });
  if (!error) return { ok: true };
  if (retirer && !(await retirer(chemin))) console.error("[conformite/dossiers] fichier sans ligne en base, retrait impossible");
  return { ok: false, erreur: erreurBase(error) };
}

export async function enregistrerRisque(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; niveau?: unknown; justification?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  if (!estDans(NIVEAUX_RISQUE, input?.niveau)) return { ok: false, erreur: "saisie" };
  const d = await chargerDossier(svc, input.dossierId, `valide_le,${SIGNAUX.map((s) => s.colonne).join(",")}`);
  if (typeof d === "string") return { ok: false, erreur: d };
  const v = validerRisque({ niveau: input.niveau, justification: input.justification }, signauxDe(d));
  if (!v.ok) return v;
  const depuis = typeof d.valide_le === "string" ? d.valide_le : maintenant;
  // Refonte KYC, etape 2 (23 dec. 2026) : un niveau retenu sur cet ecran est un
  // choix a la main ; le parcours ne le baisse jamais tout seul.
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("kyc_dossiers", { niveau_risque: v.niveau, justification_risque: v.justification, niveau_risque_mode: "manuel", prochaine_revue: prochaineRevue(v.niveau, depuis) });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, "niveau_risque"))) return { ok: false, erreur: "journal" };
  return maj(svc, d, ligne);
}

export async function enregistrerVigilance(
  svc: SupabaseClient,
  qui: string,
  input: { dossierId?: unknown; origine?: unknown; justificatifs?: unknown; raison?: unknown; accord?: unknown; accordLe?: unknown; suivi?: unknown },
): Promise<Retour> {
  const b = (x: unknown) => x === true;
  for (const k of ["origine", "justificatifs", "raison", "accord", "suivi"] as const) if (input?.[k] !== undefined && typeof input[k] !== "boolean") return { ok: false, erreur: "saisie" };
  const accordLe = typeof input.accordLe === "string" && input.accordLe ? input.accordLe : null;
  if (accordLe && !DATE.test(accordLe)) return { ok: false, erreur: "date" };
  if (b(input.accord) && !accordLe) return { ok: false, erreur: "date" };
  const d = await chargerDossier(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, "vigilance_renforcee"))) return { ok: false, erreur: "journal" };
  return maj(svc, d, {
    vr_origine_patrimoine: b(input.origine),
    vr_justificatifs_supplementaires: b(input.justificatifs),
    vr_raison_economique: b(input.raison),
    vr_accord_gerant: b(input.accord),
    vr_accord_gerant_le: b(input.accord) ? accordLe : null,
    vr_suivi_renforce: b(input.suivi),
  });
}

export async function enregistrerDecision(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; decision?: unknown; validePar?: unknown; conditions?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  if (!estDans(DECISIONS, input?.decision)) return { ok: false, erreur: "saisie" };
  if (!estDans(VALIDATEURS, input.validePar)) return { ok: false, erreur: "validation" };
  const d = await chargerDossier(svc, input.dossierId, "niveau_risque");
  if (typeof d === "string") return { ok: false, erreur: d };
  const niveau = estDans(NIVEAUX_RISQUE, d.niveau_risque) ? d.niveau_risque : null;
  const v = validerDecision({ decision: input.decision, validePar: input.validePar, conditions: input.conditions }, niveau);
  if (!v.ok) return v;
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("kyc_dossiers", {
      decision: v.decision,
      conditions_decision: v.conditions,
      valide_par: v.validePar,
      valide_le: maintenant.toISOString(),
      prochaine_revue: prochaineRevue(niveau!, maintenant),
    });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, `decision ${v.decision}`))) return { ok: false, erreur: "journal" };
  return maj(svc, d, ligne);
}

/** Personnes a filtrer : la partie, la societe representee, ses signataires et ses beneficiaires effectifs. */
async function personnesAFiltrer(svc: SupabaseClient, partieId: string): Promise<string[] | "lecture"> {
  const { data: p, error: eP } = await svc.from("crm_parties").select("affaire_id,contact_id,societe_representee_id,contact:crm_contacts!crm_parties_contact_id_fkey(type_contact)").eq("id", partieId).maybeSingle();
  if (eP) return "lecture";
  if (!p) return [];
  const r = p as unknown as { affaire_id: string; contact_id: string; societe_representee_id: string | null; contact: { type_contact: string } | { type_contact: string }[] | null };
  const c = Array.isArray(r.contact) ? r.contact[0] : r.contact;
  const ids = new Set<string>([r.contact_id]);
  const societe = c?.type_contact === "societe" ? r.contact_id : r.societe_representee_id;
  if (societe) {
    ids.add(societe);
    const { data: sig, error: eS } = await svc.from("crm_parties").select("contact_id").eq("affaire_id", r.affaire_id).eq("societe_representee_id", societe);
    if (eS) return "lecture";
    for (const s of (sig ?? []) as { contact_id: string }[]) ids.add(s.contact_id);
    const { data: be, error: eB } = await svc.from("kyc_beneficiaires").select("personne_id").eq("societe_id", societe);
    if (eB) return "lecture";
    for (const b of (be ?? []) as { personne_id: string }[]) ids.add(b.personne_id);
  }
  return [...ids];
}

/**
 * Filtrage sanctions UE et ONU sur les listes deja en base (aucun acces
 * reseau), par le MEME moteur que « Lancer les controles » de la fiche
 * contact (sanctionsDe, lib/crm/controles.ts) : score propre aux sanctions,
 * personne contre personne, societe contre entite, homonymes classes
 * automatiquement (date de naissance ou nationalite differente, motif
 * enregistre), reponses « Ce n'est pas lui » et « C'est lui » de la fiche
 * reprises. Un filtrage date par liste et par personne (version comprise).
 * Les noms sont dechiffres et compares sur le serveur seulement.
 */
export async function lancerFiltrage(svc: SupabaseClient, qui: string, input: { dossierId?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  const d = await chargerDossier(svc, input?.dossierId, "partie_id");
  if (typeof d === "string") return { ok: false, erreur: d };
  const ids = await personnesAFiltrer(svc, d.partie_id as string);
  if (ids === "lecture") return { ok: false, erreur: "lecture" };
  if (!ids.length) return { ok: false, erreur: "introuvable" };
  const { data: cs, error: eC } = await svc.from("crm_contacts").select("id,reference").in("id", ids);
  if (eC) return { ok: false, erreur: "lecture" };
  const personnes = ((cs ?? []) as Record<string, unknown>[]).map((c) => ({ id: String(c.id), reference: String(c.reference ?? "") })).filter((p) => REF_CONTACT.test(p.reference));
  // Audit I169 : une personne non lue n'est jamais sautee en silence.
  if (personnes.length !== ids.length) return { ok: false, erreur: "introuvable" };
  if (!(await tracer(svc, qui, d, `filtrage sanctions ue onu, ${personnes.length} personne(s)`))) return { ok: false, erreur: "journal" };
  let aExaminer = 0;
  let faits = 0;
  let absentes = 0;
  for (const p of personnes) {
    const lu = await lireContactParReference(svc, p.reference);
    // Reference lue juste avant : une fiche absente ici est une lecture en panne.
    if (!lu) return { ok: false, erreur: "lecture" };
    if (!lu.sql54) return { ok: false, erreur: "sql54" };
    if (lu.contact.illisibles.length) return { ok: false, erreur: "cle_absente" };
    let s: Awaited<ReturnType<typeof sanctionsDe>>;
    try {
      s = await sanctionsDe(svc, lu.contact, qui, maintenant);
    } catch (e) {
      return { ok: false, erreur: e instanceof ErreurLecture ? "lecture" : "cle_absente" };
    }
    for (const liste of ["ue", "onu"] as const) {
      const source = liste === "ue" ? "sanctions_ue" : "sanctions_onu";
      const r = resultatFiltrageSanctions(source, s[liste]);
      const l = s.listes[liste];
      if (!r || !l) {
        absentes++;
        continue;
      }
      const { error } = await svc.from("kyc_filtrages").insert({
        dossier_id: d.id,
        contact_id: p.id,
        source,
        fait_le: maintenant.toISOString(),
        resultat: r.resultat,
        version_liste: l.version,
        sanctions_liste_id: l.id,
        meilleur_score: r.meilleur_score,
      });
      if (error) return { ok: false, erreur: "ecriture" };
      faits++;
      if (r.resultat !== "aucune_correspondance") aExaminer++;
    }
  }
  if (!faits && absentes) return { ok: false, erreur: "listes_absentes" };
  if (!faits) return { ok: false, erreur: "ecriture" };
  return { ok: true, info: { personnes: personnes.length, a_examiner: aExaminer, listes_absentes: absentes } };
}

/** Revue d'une correspondance « a examiner » : faux positif ou confirmee. */
export async function revoirFiltrage(svc: SupabaseClient, qui: string, input: { filtrageId?: unknown; revue?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  if (typeof input?.filtrageId !== "string" || !UUID.test(input.filtrageId) || !estDans(REVUES_FILTRAGE, input.revue)) return { ok: false, erreur: "saisie" };
  const { data: f, error: eL } = await svc.from("kyc_filtrages").select("id,dossier_id,resultat,revue").eq("id", input.filtrageId).maybeSingle();
  if (eL) return { ok: false, erreur: estAbsent(eL) ? "sql50" : "lecture" };
  if (!f) return { ok: false, erreur: "introuvable" };
  if (f.revue) return { ok: false, erreur: "deja_revu" };
  if (f.resultat !== "a_examiner") return { ok: false, erreur: "pas_a_examiner" };
  const d = await chargerDossier(svc, f.dossier_id);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, `revue filtrage ${input.revue}`))) return { ok: false, erreur: "journal" };
  const { error } = await svc
    .from("kyc_filtrages")
    .update({ revue: input.revue, revue_le: maintenant.toISOString(), revue_par: String(qui).slice(0, 200), resultat: resultatApresRevue(input.revue) })
    .eq("id", f.id as string);
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

/** Resultat saisi a la main (pays a haut risque, presse, registre des beneficiaires), date. */
export async function enregistrerFiltrageManuel(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; source?: unknown; resultat?: unknown; date?: unknown }): Promise<Retour> {
  if (!(SOURCES_MANUELLES as readonly unknown[]).includes(input?.source) || !estDans(RESULTATS_FILTRAGE, input.resultat)) return { ok: false, erreur: "saisie" };
  if (typeof input.date !== "string" || !DATE.test(input.date)) return { ok: false, erreur: "date" };
  const d = await chargerDossier(svc, input.dossierId, "partie_id");
  if (typeof d === "string") return { ok: false, erreur: d };
  const { data: p, error: eP } = await svc.from("crm_parties").select("contact_id").eq("id", d.partie_id as string).maybeSingle();
  if (eP) return { ok: false, erreur: "lecture" };
  if (!p) return { ok: false, erreur: "introuvable" };
  if (!(await tracer(svc, qui, d, `filtrage ${input.source}`))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("kyc_filtrages").insert({ dossier_id: d.id, contact_id: p.contact_id, source: input.source, resultat: input.resultat, fait_le: `${input.date}T12:00:00Z` });
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

/** Beneficiaire effectif d'une societe (contact existant, par sa reference C-). */
export async function enregistrerBeneficiaire(
  svc: SupabaseClient,
  qui: string,
  input: { dossierId?: unknown; personneReference?: unknown; pourcentage?: unknown; typeControle?: unknown; identiteVerifiee?: unknown; conformeRbe?: unknown; rbeDepose?: unknown; rbeDate?: unknown },
): Promise<Retour> {
  const ref = typeof input?.personneReference === "string" ? input.personneReference.trim().toUpperCase() : "";
  if (!REF_CONTACT.test(ref) || !estDans(TYPES_CONTROLE, input.typeControle)) return { ok: false, erreur: "saisie" };
  const pc = input.pourcentage === "" || input.pourcentage === null || input.pourcentage === undefined ? null : Number(input.pourcentage);
  if (pc !== null && (!Number.isFinite(pc) || pc < 0 || pc > 100)) return { ok: false, erreur: "saisie" };
  if (input.conformeRbe !== null && input.conformeRbe !== undefined && typeof input.conformeRbe !== "boolean") return { ok: false, erreur: "saisie" };
  const rbeDate = typeof input.rbeDate === "string" && input.rbeDate ? input.rbeDate : null;
  if (rbeDate && !DATE.test(rbeDate)) return { ok: false, erreur: "date" };
  if (input.rbeDepose === true && !rbeDate) return { ok: false, erreur: "date" };
  const d = await chargerDossier(svc, input.dossierId, "partie_id");
  if (typeof d === "string") return { ok: false, erreur: d };
  const { data: p, error: eP } = await svc.from("crm_parties").select("contact_id,societe_representee_id,contact:crm_contacts!crm_parties_contact_id_fkey(type_contact)").eq("id", d.partie_id as string).maybeSingle();
  if (eP) return { ok: false, erreur: "lecture" };
  if (!p) return { ok: false, erreur: "introuvable" };
  const r = p as unknown as { contact_id: string; societe_representee_id: string | null; contact: { type_contact: string } | { type_contact: string }[] | null };
  const c = Array.isArray(r.contact) ? r.contact[0] : r.contact;
  const societe = c?.type_contact === "societe" ? r.contact_id : r.societe_representee_id;
  if (!societe) return { ok: false, erreur: "pas_societe" };
  const { data: per, error: ePer } = await svc.from("crm_contacts").select("id").eq("reference", ref).maybeSingle();
  if (ePer) return { ok: false, erreur: "lecture" };
  if (!per || per.id === societe) return { ok: false, erreur: "contact_inconnu" };
  if (!(await tracer(svc, qui, d, `beneficiaire ${ref}`))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("kyc_beneficiaires").upsert(
    {
      societe_id: societe,
      personne_id: per.id,
      pourcentage: pc,
      type_controle: input.typeControle,
      identite_verifiee: input.identiteVerifiee === true,
      conforme_rbe: typeof input.conformeRbe === "boolean" ? input.conformeRbe : null,
      rbe_extrait_depose: input.rbeDepose === true,
      rbe_date: input.rbeDepose === true ? rbeDate : null,
    },
    { onConflict: "societe_id,personne_id" },
  );
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

// ---------------------------------------------------------------------------
// Fin des 5 ans : effacement CONFIRME d'un dossier (audit A9, A37, E9)
// ---------------------------------------------------------------------------

/**
 * Efface un dossier dont la conservation est terminee : ses fichiers (ceux
 * cites en base et ceux restes dans son dossier de stockage), puis ses lignes,
 * le dossier en dernier. Jamais appele par une tache automatique : seulement
 * par un administrateur qui tape la reference du dossier.
 *   - toute lecture en panne, tout doute sur la date : rien n'est efface ;
 *   - dossier ou affaire liee a une alerte interne : refus, sans en dire la
 *     raison (l'alerte reste reservee au responsable) ;
 *   - journal ecrit avant ; une etape en echec s'arrete la, et un second essai
 *     termine le travail.
 */
export async function effacerDossierEchu(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; confirmation?: unknown }, maintenant: Date = new Date()): Promise<Retour> {
  const non = (erreur: CodeErreur): Retour => ({ ok: false, erreur });
  const d = await chargerDossier(svc, input?.dossierId, "partie_id,fin_conservation,ppe_preuve_chemin");
  if (typeof d === "string") return non(d);
  if (!REF_DOSSIER.test(d.reference) || typeof input.confirmation !== "string" || input.confirmation.trim().toUpperCase() !== d.reference) return non("confirmation");

  const { data: partie, error: eP } = await svc.from("crm_parties").select("affaire_id,crm_affaires(fin_relation)").eq("id", d.partie_id as string).maybeSingle();
  if (eP) return non(estAbsent(eP) ? "sql50" : "lecture");
  if (!partie) return non("introuvable");
  const p = partie as unknown as Record<string, unknown>;
  const fin = conservationDossier(d.fin_conservation, un(p.crm_affaires)?.fin_relation);
  if (!conservationEchue(fin, aujourdhuiLux(maintenant))) return non("pas_echu");

  for (const [colonne, id] of [["dossier_id", d.id], ["affaire_id", p.affaire_id as string]] as const) {
    const { data, error } = await svc.from("kyc_alertes").select("id").eq(colonne, id).limit(1);
    if (error || !data) return non("lecture");
    if (data.length) return non("effacement_reserve");
  }

  const { data: pieces, error: ePi } = await svc.from("kyc_pieces").select("fichier_chemin").eq("dossier_id", d.id);
  const { data: filtrages, error: eF } = await svc.from("kyc_filtrages").select("preuve_chemin").eq("dossier_id", d.id);
  if (ePi || eF || !pieces || !filtrages) return non("lecture");
  const espace = svc.storage.from(BUCKET_CONFORMITE);
  const cites = [d.ppe_preuve_chemin, ...pieces.map((x) => x.fichier_chemin), ...filtrages.map((x) => x.preuve_chemin)];
  const chemins = new Set(cites.filter((x): x is string => typeof x === "string" && x.startsWith(`${d.reference}/`)));
  // Fichiers d'anciennes pieces remplacees : plus cites en base, mais dans le dossier du client.
  for (const categorie of ["piece", "filtrage", "ppe"]) {
    const { data, error } = await espace.list(`${d.reference}/${categorie}`, { limit: PAGE });
    if (error || !data || data.length >= PAGE) return non("lecture");
    for (const f of data) chemins.add(`${d.reference}/${categorie}/${f.name}`);
  }

  if (!(await tracer(svc, qui, d, `effacement confirme, conservation finie le ${fin}, ${chemins.size} fichier(s)`))) return non("journal");
  if (chemins.size) {
    const { error } = await espace.remove([...chemins]);
    if (error) return non("effacement");
  }
  for (const table of ["kyc_pieces", "kyc_filtrages", "kyc_parcours_attentes"]) {
    const { error } = await svc.from(table).delete().eq("dossier_id", d.id);
    if (error && !(table === "kyc_parcours_attentes" && estAbsent(error))) return non("effacement");
  }
  const { error } = await svc.from("kyc_dossiers").delete().eq("id", d.id);
  return error ? non("effacement") : { ok: true };
}
