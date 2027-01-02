// Chantier 2B (dec. 2026) : regles pures des alertes internes (modele 06).
// Aucun acces base, aucun reseau, aucune IA : utilisable par les vues, les
// actions serveur et les tests.
import { DECISIONS_ALERTE, estDans, type DecisionAlerte, type StatutAlerte } from "@/lib/conformite/listes";
import { fmtEuro } from "@/lib/admin/exports/format";
import { luxembourgIsoDate } from "@/lib/datetime";

export const REF_ALERTE = /^AL-\d{4}-\d{3,}$/;
export const REF_DOSSIER = /^KYC-\d{4}-\d{4,}$/;
export const REF_AFFAIRE = /^A-\d{4}-\d{4,}$/;
export const REF_CONTACT = /^C-\d{4}-\d{4,}$/;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

export const TEXTE_MAX = 5000;
export const COURT_MAX = 300;
export const REF_GOAML_MAX = 100;
export const PERSONNES_MAX = 20;

/** Portail goAML de la CRF (certificat LuxTrust). */
export const URL_GOAML = "https://goaml.b2g.etat.lu/";
/** Adresse du ministere des Finances pour les sanctions financieres. */
export const EMAIL_SANCTIONS = "sanctions@fi.etat.lu";

/** Les quatre references officielles de la maquette 6 (adresses exactes). */
export const LIENS_OFFICIELS = [
  { cle: "ref_crf_goaml", href: "https://crf.public.lu/en/comment/soumettre.html" },
  { cle: "ref_crf_declaration", href: "https://crf.public.lu/dam-assets/publications/lignes-directrices/2026-01-06-lignes-directrices-dos-v22.pdf" },
  { cle: "ref_crf_blocage", href: "https://crf.public.lu/dam-assets/publications/lignes-directrices/2026-01-06-lignes-directrices-blocage-v211.pdf" },
  // Documents exacts (11/12/2026) : page de l'AED (l'ancienne adresse du ministere menait a une 404).
  { cle: "ref_mfin", href: "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html" },
] as const;

/** Decisions qui peuvent etre prises (en_analyse = pas encore de decision). */
export const DECISIONS_PRISES = DECISIONS_ALERTE.filter((d) => d.code !== "en_analyse").map((d) => d.code);

export type ErreurAlerte =
  | "interdit"
  | "reserve"
  | "saisie"
  | "introuvable"
  | "motifs"
  | "cloture"
  | "faits"
  | "cle_absente"
  | "journal"
  /** Enregistrement vraiment refuse par la base. */
  | "base"
  /** Lecture ratee, avant tout enregistrement. */
  | "lecture"
  /** Erreur du site, avant tout enregistrement. */
  | "site"
  /** Pas de reponse : l'enregistrement a peut-etre eu lieu. */
  | "sans_reponse"
  /** Resume goAML non recu : rien n'etait a enregistrer. */
  | "resume"
  | "incoherent"
  | "personne";

export const ERREURS_ALERTE: readonly ErreurAlerte[] = ["interdit", "reserve", "saisie", "introuvable", "motifs", "cloture", "faits", "cle_absente", "journal", "base", "lecture", "site", "sans_reponse", "resume", "incoherent", "personne"];

export type Verdict<T> = { ok: true; valeur: T } | { ok: false; erreur: ErreurAlerte };

// ---------------------------------------------------------------------------
// Donnees affichees (props des vues, serialisables)
// ---------------------------------------------------------------------------

export type LigneRegistre = {
  reference: string;
  signale_le: string;
  affaire_reference: string | null;
  dossier_reference: string | null;
  decision: DecisionAlerte;
  declaration_goaml_le: string | null;
  reference_goaml: string | null;
  statut: StatutAlerte;
  cloture_le: string | null;
};

export type Responsables = { responsable_nom: string | null; suppleant_nom: string | null; goaml_acces_le: string | null };

export type PersonneAlerte = { reference: string; role: string | null; nom?: string | null };

export type FicheAlerte = {
  reference: string;
  signale_le: string;
  signale_par: string;
  /** Prenom de l'administrateur (conformite_reglages) ou partie avant le @. */
  signale_par_nom?: string;
  faits: string | null;
  operation_montant: string | null;
  operation_suspendue: boolean;
  echeance_operation: string | null;
  analyse: string | null;
  decision: DecisionAlerte;
  motifs: string | null;
  declaration_goaml_le: string | null;
  reference_goaml: string | null;
  instructions_crf: string | null;
  suite: string | null;
  statut: StatutAlerte;
  cloture_le: string | null;
  /** Un champ chiffre n'a pas pu etre lu (cle absente ou differente). */
  illisible: boolean;
  affaire_reference: string | null;
  dossier_reference: string | null;
  /** Partie du dossier concerne (role et reference du contact). */
  partie_dossier: PersonneAlerte | null;
  personnes: PersonneAlerte[];
};

export type PartieSignalement = { contact_reference: string; role: string };

export type ContexteSignalement = {
  dossier_reference: string | null;
  affaire_reference: string | null;
  parties: PartieSignalement[];
  /** Partie du dossier, cochee d'office. */
  partie_dossier_reference: string | null;
  echeance: string | null;
  prix: number | null;
};

// ---------------------------------------------------------------------------
// Validation des saisies
// ---------------------------------------------------------------------------

function texte(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string" || v.length > max) return null;
  return v.trim();
}

/** Date AAAA-MM-JJ reelle, ou vide (null). undefined : invalide. */
export function dateValide(v: unknown): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !DATE_ISO.test(v)) return undefined;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : undefined;
}

export type SaisieAlerte = {
  reference: string;
  operation_suspendue: boolean;
  analyse: string;
  decision: DecisionAlerte;
  motifs: string;
  declaration_goaml_le: string | null;
  reference_goaml: string;
  instructions_crf: string;
  suite: string;
  cloturer: boolean;
};

/** Saisie du responsable (analyse, decision, motifs, goAML, cloture). */
export function validerSaisieAlerte(x: unknown): Verdict<SaisieAlerte> {
  if (!x || typeof x !== "object") return { ok: false, erreur: "saisie" };
  const s = x as Record<string, unknown>;
  if (typeof s.reference !== "string" || !REF_ALERTE.test(s.reference)) return { ok: false, erreur: "saisie" };
  if (typeof s.operation_suspendue !== "boolean" || typeof s.cloturer !== "boolean") return { ok: false, erreur: "saisie" };
  if (!estDans(DECISIONS_ALERTE, s.decision)) return { ok: false, erreur: "saisie" };
  const analyse = texte(s.analyse, TEXTE_MAX);
  const motifs = texte(s.motifs, TEXTE_MAX);
  const instructions = texte(s.instructions_crf, TEXTE_MAX);
  const suite = texte(s.suite, TEXTE_MAX);
  const refGoaml = texte(s.reference_goaml, REF_GOAML_MAX);
  const dateGoaml = dateValide(s.declaration_goaml_le);
  if (analyse === null || motifs === null || instructions === null || suite === null || refGoaml === null || dateGoaml === undefined) return { ok: false, erreur: "saisie" };
  // Motifs obligatoires dans les deux cas (contrainte kyc_alertes_motifs).
  if (s.decision !== "en_analyse" && !motifs) return { ok: false, erreur: "motifs" };
  // Cloture seulement apres une decision (contrainte kyc_alertes_cloture).
  if (s.cloturer && s.decision === "en_analyse") return { ok: false, erreur: "cloture" };
  return {
    ok: true,
    valeur: {
      reference: s.reference,
      operation_suspendue: s.operation_suspendue,
      analyse,
      decision: s.decision,
      motifs,
      declaration_goaml_le: dateGoaml,
      reference_goaml: refGoaml,
      instructions_crf: instructions,
      suite,
      cloturer: s.cloturer,
    },
  };
}

export type SaisieSignalement = {
  dossier: string | null;
  affaire: string | null;
  personnes: string[];
  faits: string;
  operation_montant: string;
  operation_suspendue: boolean;
  echeance_operation: string | null;
};

/** Signalement d'un fait (tout administrateur). */
export function validerSignalement(x: unknown): Verdict<SaisieSignalement> {
  if (!x || typeof x !== "object") return { ok: false, erreur: "saisie" };
  const s = x as Record<string, unknown>;
  const dossier = s.dossier === undefined || s.dossier === null || s.dossier === "" ? null : s.dossier;
  const affaire = s.affaire === undefined || s.affaire === null || s.affaire === "" ? null : s.affaire;
  if (dossier !== null && (typeof dossier !== "string" || !REF_DOSSIER.test(dossier))) return { ok: false, erreur: "saisie" };
  if (affaire !== null && (typeof affaire !== "string" || !REF_AFFAIRE.test(affaire))) return { ok: false, erreur: "saisie" };
  const personnes = s.personnes === undefined ? [] : s.personnes;
  if (!Array.isArray(personnes) || personnes.length > PERSONNES_MAX || !personnes.every((p) => typeof p === "string" && REF_CONTACT.test(p))) return { ok: false, erreur: "saisie" };
  if (typeof s.operation_suspendue !== "boolean") return { ok: false, erreur: "saisie" };
  const faits = texte(s.faits, TEXTE_MAX);
  const operation = texte(s.operation_montant, COURT_MAX);
  const echeance = dateValide(s.echeance_operation);
  if (faits === null || operation === null || echeance === undefined) return { ok: false, erreur: "saisie" };
  if (!faits) return { ok: false, erreur: "faits" };
  return {
    ok: true,
    valeur: {
      dossier: dossier as string | null,
      affaire: affaire as string | null,
      personnes: [...new Set(personnes as string[])],
      faits,
      operation_montant: operation,
      operation_suspendue: s.operation_suspendue,
      echeance_operation: echeance,
    },
  };
}

// ---------------------------------------------------------------------------
// Affichage
// ---------------------------------------------------------------------------

/** Alertes ouvertes d'abord, puis les plus recentes. */
export function trierRegistre<T extends { statut: string; signale_le: string }>(lignes: T[]): T[] {
  return [...lignes].sort((a, b) => (a.statut === b.statut ? (a.signale_le < b.signale_le ? 1 : a.signale_le > b.signale_le ? -1 : 0) : a.statut === "ouverte" ? -1 : 1));
}

/** "2026-12-09" ou horodatage -> "09/12/2026" ; vide : "". */
export function dateCourte(v: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/**
 * 640000 -> "640 000 €" ; vide : "". Texte saisi puis enregistre (montant de
 * l'operation), repris dans les exports PDF : formatteur des exports
 * (espace ASCII, lib/admin/exports/format.ts), jamais Intl.
 */
export function montantEuros(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return fmtEuro(Math.round(n));
}

/** Date du jour a Luxembourg, AAAA-MM-JJ. */
export function aujourdhuiLuxembourg(maintenant: Date = new Date()): string {
  return luxembourgIsoDate(maintenant);
}

// ---------------------------------------------------------------------------
// Resume pour goAML (texte a recopier, jamais envoye)
// ---------------------------------------------------------------------------

export type LibellesResume = {
  titre: (ref: string) => string;
  signale: (date: string, qui: string) => string;
  affaire: (ref: string) => string;
  dossier: (ref: string) => string;
  personnes: string;
  personne: (role: string, ref: string, nom: string) => string;
  aucune_personne: string;
  operation: (v: string) => string;
  suspendue: (v: string) => string;
  echeance: (v: string) => string;
  faits: string;
  analyse: string;
  decision: (v: string) => string;
  motifs: string;
  goaml: (date: string, ref: string) => string;
  oui: string;
  non: string;
  vide: string;
  role: (code: string | null) => string;
  decisionLibelle: (code: DecisionAlerte) => string;
};

/**
 * Texte a recopier dans goAML : faits, personnes (references et noms),
 * montants, dates, decision. Rien n'est envoye : la fonction ne fait que
 * composer une chaine.
 */
export function construireResume(f: FicheAlerte, l: LibellesResume): string {
  const v = (x: string | null | undefined) => (x && x.trim() ? x.trim() : l.vide);
  const lignes: string[] = [l.titre(f.reference), l.signale(dateCourte(f.signale_le), f.signale_par)];
  if (f.affaire_reference) lignes.push(l.affaire(f.affaire_reference));
  if (f.dossier_reference) lignes.push(l.dossier(f.dossier_reference));
  lignes.push("", l.personnes);
  const personnes = [...f.personnes];
  if (f.partie_dossier && !personnes.some((p) => p.reference === f.partie_dossier?.reference)) personnes.unshift(f.partie_dossier);
  if (!personnes.length) lignes.push(`  ${l.aucune_personne}`);
  for (const p of personnes) lignes.push(`  ${l.personne(l.role(p.role), p.reference, v(p.nom))}`);
  lignes.push(
    "",
    l.operation(v(f.operation_montant)),
    l.suspendue(f.operation_suspendue ? l.oui : l.non),
    l.echeance(f.echeance_operation ? dateCourte(f.echeance_operation) : l.vide),
    "",
    l.faits,
    v(f.faits),
  );
  if (f.analyse) lignes.push("", l.analyse, f.analyse);
  lignes.push("", l.decision(l.decisionLibelle(f.decision)));
  if (f.motifs) lignes.push(l.motifs, f.motifs);
  if (f.declaration_goaml_le || f.reference_goaml) lignes.push(l.goaml(f.declaration_goaml_le ? dateCourte(f.declaration_goaml_le) : l.vide, v(f.reference_goaml)));
  return lignes.join("\n");
}
