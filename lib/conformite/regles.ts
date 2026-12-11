// Chantier 2A (dec. 2026) : regles de la conformite anti-blanchiment, en
// fonctions pures (aucune lecture en base ici : l'appelant fournit les
// donnees). Reference : politique (modele 07), dossier (modele 04),
// checklist (modele 05).
//   - niveau de risque propose a partir des 8 signaux ;
//   - date de prochaine revue ;
//   - regle du seuil (qui doit avoir un dossier) ;
//   - regle de blocage (compromis, bail, acte) avec ses raisons en francais
//     simple, citant seulement des references (jamais un nom) ;
//   - rappel : filtrage a refaire avant l'acte apres 30 jours.
import { libelle, ROLES, SIGNAUX, SOURCES_FILTRAGE, TYPES_PIECE, type ColonneSignal, type Decision, type NiveauRisque, type ResultatFiltrage, type Role, type SourceFiltrage, type StatutPiece, type TypeAffaire, type TypePiece } from "@/lib/conformite/listes";

// ---------------------------------------------------------------------------
// Risque
// ---------------------------------------------------------------------------

export type Signaux = Partial<Record<ColonneSignal, boolean | null>>;

export type RisquePropose =
  | { niveau: NiveauRisque; signauxOui: ColonneSignal[]; vigilanceRenforcee: boolean; raison: string }
  | { niveau: null; signauxManquants: ColonneSignal[]; raison: string };

/**
 * Niveau propose : un seul « oui » donne au minimum la vigilance renforcee,
 * donc le risque eleve (modele 04, partie F). Aucun « oui » : faible. Tant
 * qu'un signal n'a pas de reponse : aucune proposition. Le niveau « moyen »
 * reste un choix motive du responsable (jamais propose automatiquement).
 */
export function niveauRisquePropose(signaux: Signaux): RisquePropose {
  const manquants = SIGNAUX.map((s) => s.colonne).filter((c) => typeof signaux[c] !== "boolean");
  const oui = SIGNAUX.map((s) => s.colonne).filter((c) => signaux[c] === true);
  if (oui.length > 0) {
    return {
      niveau: "eleve",
      signauxOui: oui,
      vigilanceRenforcee: true,
      raison: `${oui.length} signal${oui.length > 1 ? "s" : ""} d'alerte à « oui » : vigilance renforcée obligatoire.`,
    };
  }
  if (manquants.length > 0) {
    return { niveau: null, signauxManquants: manquants, raison: `${manquants.length} signal${manquants.length > 1 ? "s" : ""} sans réponse : répondre à tous avant de coter le risque.` };
  }
  return { niveau: "faible", signauxOui: [], vigilanceRenforcee: false, raison: "Aucun signal d'alerte." };
}

/** Le niveau choisi est-il permis par les signaux ? (meme regle que la base) */
export function niveauPermis(niveau: NiveauRisque, signaux: Signaux): boolean {
  const unOui = SIGNAUX.some((s) => signaux[s.colonne] === true);
  return !unOui || niveau === "eleve";
}

function ajouterMois(d: Date, mois: number): Date {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois, d.getUTCDate()));
  // 31 aout + 6 mois : fin fevrier (comme Postgres), jamais debut mars.
  if (r.getUTCDate() !== d.getUTCDate()) r.setUTCDate(0);
  return r;
}

/** Prochaine revue : 2 ans si faible, 1 an si moyen, 6 mois si eleve. Format AAAA-MM-JJ. */
export function prochaineRevue(niveau: NiveauRisque, depuis: Date | string): string {
  const d = typeof depuis === "string" ? new Date(`${depuis.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(depuis.getUTCFullYear(), depuis.getUTCMonth(), depuis.getUTCDate()));
  const mois = niveau === "faible" ? 24 : niveau === "moyen" ? 12 : 6;
  return ajouterMois(d, mois).toISOString().slice(0, 10);
}

/** Fin de conservation : fin de relation + 5 ans (meme calcul que la base). */
export function finConservation(finRelation: string | null | undefined): string | null {
  if (!finRelation) return null;
  return ajouterMois(new Date(`${finRelation.slice(0, 10)}T00:00:00Z`), 60).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Seuil : qui doit avoir un dossier de conformite
// ---------------------------------------------------------------------------

export const SEUIL_LOYER_MENSUEL = 10_000;

/**
 * Roles soumis a la vigilance : vente, vendeur et acquereur toujours ;
 * location, bailleur et locataire des 10 000 euros de loyer mensuel. Un
 * mandataire est verifie des que l'operation est soumise (modele 05).
 */
export function rolesSoumis(type: TypeAffaire, loyerOuPrix: number | null | undefined): Role[] {
  if (type === "vente") return ["vendeur", "acquereur", "mandataire"];
  const loyer = Number(loyerOuPrix ?? NaN);
  if (type === "location_10000_plus" || (Number.isFinite(loyer) && loyer >= SEUIL_LOYER_MENSUEL)) return ["bailleur", "locataire", "mandataire"];
  return [];
}

/** Roles qui doivent figurer dans l'affaire (le mandataire est facultatif). */
export function rolesObligatoires(type: TypeAffaire, loyerOuPrix: number | null | undefined): Role[] {
  return rolesSoumis(type, loyerOuPrix).filter((r) => r !== "mandataire");
}

/** Type d'affaire coherent avec le loyer (meme regle que la base). */
export function typeLocationPour(loyer: number): TypeAffaire {
  return loyer >= SEUIL_LOYER_MENSUEL ? "location_10000_plus" : "location_inferieure";
}

// ---------------------------------------------------------------------------
// Blocage : compromis, bail ou acte
// ---------------------------------------------------------------------------

export type Signature = "compromis" | "bail" | "acte";

export const DELAI_REFILTRAGE_JOURS = 30;
/** Roles qui ne paient pas : partie E (origine des fonds) « Sans objet » d'office. */
export const ROLES_SANS_ORIGINE_FONDS: readonly Role[] = ["vendeur", "bailleur", "mandataire"];
/** Pieces de la partie E (origine des fonds). */
export const PIECES_ORIGINE_FONDS: readonly TypePiece[] = ["questionnaire_client", "preuve_fonds_propres", "accord_pret", "origine_apport", "identite_payeur_tiers", "justificatifs_revenus"];
export const SOURCES_SANCTIONS: SourceFiltrage[] = ["sanctions_ue", "sanctions_onu"];

export type PieceEtat = { type_piece: TypePiece; statut: StatutPiece; bloquante: boolean };
export type FiltrageEtat = { source: SourceFiltrage; fait_le: string; resultat: ResultatFiltrage; contact_reference?: string | null };
export type DossierEtat = {
  reference: string;
  decision: Decision | null;
  valide_le: string | null;
  niveau_risque: NiveauRisque | null;
  vr_accord_gerant?: boolean;
  /** Date d'expiration de la piece d'identite, deja dechiffree (AAAA-MM-JJ). */
  piece_expiration?: string | null;
  ppe_controle_fait?: boolean;
};
export type PartieEtat = {
  role: Role;
  contact_reference: string;
  dossier: DossierEtat | null;
  pieces: PieceEtat[];
  filtrages: FiltrageEtat[];
};
export type AffaireEtat = { reference: string; type_affaire: TypeAffaire; prix: number | null };

const jours = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / 86_400_000);


export type RappelFiltrage = { contact_reference: string; dossier_reference: string; source: SourceFiltrage; fait_le: string; jours: number };

/** Dernier filtrage de chaque source pour une partie. */
function derniers(filtrages: FiltrageEtat[]): Map<SourceFiltrage, FiltrageEtat> {
  const m = new Map<SourceFiltrage, FiltrageEtat>();
  for (const f of filtrages) {
    const prev = m.get(f.source);
    if (!prev || prev.fait_le < f.fait_le) m.set(f.source, f);
  }
  return m;
}

/**
 * Rappel automatique : filtrages de sanctions de plus de 30 jours a la date
 * prevue de l'acte (ou aujourd'hui), a refaire avant la signature.
 */
export function filtragesARefaire(parties: PartieEtat[], dateActe: Date = new Date()): RappelFiltrage[] {
  const out: RappelFiltrage[] = [];
  for (const p of parties) {
    if (!p.dossier) continue;
    const d = derniers(p.filtrages);
    for (const s of SOURCES_SANCTIONS) {
      const f = d.get(s);
      if (!f) continue;
      const age = jours(dateActe, new Date(f.fait_le));
      if (age > DELAI_REFILTRAGE_JOURS) out.push({ contact_reference: p.contact_reference, dossier_reference: p.dossier.reference, source: s, fait_le: f.fait_le.slice(0, 10), jours: age });
    }
  }
  return out;
}

/**
 * Raison de blocage structuree (chantier 2B) : une cle et des valeurs
 * (references, codes de liste, nombres), jamais un nom. Les ecrans la
 * traduisent avec next-intl (namespace admin_raisons, cle = `cle`) ;
 * raisonsBlocage() en donne le texte francais d'origine.
 */
export type RaisonBlocage =
  | { cle: "vente_pas_de_bail"; affaire: string }
  | { cle: "location_pas_de_compromis"; affaire: string }
  | { cle: "role_absent"; role: Role; affaire: string }
  | { cle: "dossier_non_ouvert"; contact: string; role: Role }
  | { cle: "dossier_non_valide"; dossier: string; contact: string; role: Role }
  | { cle: "dossier_suspendu"; dossier: string; contact: string; role: Role }
  | { cle: "dossier_refuse"; dossier: string; contact: string; role: Role }
  | { cle: "accord_gerant_risque"; contact: string; role: Role }
  | { cle: "piece_identite_expiree"; contact: string; role: Role }
  | { cle: "piece_manquante"; contact: string; role: Role; piece: TypePiece }
  | { cle: "filtrage_absent"; contact: string; role: Role; source: SourceFiltrage }
  | { cle: "filtrage_confirme"; contact: string; role: Role; source: SourceFiltrage }
  | { cle: "filtrage_a_examiner"; contact: string; role: Role; source: SourceFiltrage }
  | { cle: "ppe_absent"; contact: string; role: Role }
  | { cle: "accord_gerant_ppe"; contact: string; role: Role }
  | { cle: "filtrage_a_refaire"; contact: string; source: SourceFiltrage; jours: number }
  | { cle: "controle_interne" };

/** Texte francais d'une raison (formulation d'origine du chantier 2A). */
export function texteRaison(r: RaisonBlocage): string {
  const qui = "role" in r && "contact" in r ? `${r.contact} (${libelle(ROLES, r.role).toLowerCase()})` : "";
  switch (r.cle) {
    case "vente_pas_de_bail":
      return `L'affaire ${r.affaire} est une vente : pas de bail.`;
    case "location_pas_de_compromis":
      return `L'affaire ${r.affaire} est une location : il faut un bail, pas un compromis.`;
    case "role_absent":
      return `Aucun ${libelle(ROLES, r.role).toLowerCase()} n'est enregistré dans l'affaire ${r.affaire}.`;
    case "dossier_non_ouvert":
      return `Le dossier de conformité de ${qui} n'est pas ouvert.`;
    case "dossier_non_valide":
      return `Le dossier ${r.dossier} de ${qui} n'est pas encore validé.`;
    case "dossier_suspendu":
      return `Le dossier ${r.dossier} de ${qui} est suspendu.`;
    case "dossier_refuse":
      return `Le dossier ${r.dossier} de ${qui} est refusé : l'opération ne peut pas se faire.`;
    case "accord_gerant_risque":
      return `Risque élevé pour ${qui} : l'accord écrit du gérant manque.`;
    case "piece_identite_expiree":
      return `La pièce d'identité de ${qui} sera expirée à la date de signature.`;
    case "piece_manquante":
      return `Pièce manquante pour ${qui} : ${libelle(TYPES_PIECE, r.piece).toLowerCase()}.`;
    case "filtrage_absent":
      return `Filtrage « ${libelle(SOURCES_FILTRAGE, r.source)} » pas encore fait pour ${qui}.`;
    case "filtrage_confirme":
      return `Correspondance confirmée sur la liste « ${libelle(SOURCES_FILTRAGE, r.source)} » pour ${qui} : ne rien exécuter, prévenir le responsable du contrôle.`;
    case "filtrage_a_examiner":
      return `Correspondance à examiner sur la liste « ${libelle(SOURCES_FILTRAGE, r.source)} » pour ${qui}.`;
    case "ppe_absent":
      return `Contrôle « personne politiquement exposée » pas encore fait pour ${qui}.`;
    case "accord_gerant_ppe":
      return `Personne politiquement exposée pour ${qui} : l'accord écrit du gérant manque.`;
    case "filtrage_a_refaire":
      return `Le filtrage « ${libelle(SOURCES_FILTRAGE, r.source)} » de ${r.contact} date de ${r.jours} jours : à refaire avant la signature.`;
    case "controle_interne":
      return "Un contrôle interne est en cours : voir le responsable du contrôle avant toute signature.";
  }
}

/**
 * Raisons qui empechent de signer, structurees. Liste vide : la signature
 * est possible. `alerteOuverte` n'est fourni que pour le responsable ou le
 * suppleant : la raison ne dit jamais ce qu'est l'alerte.
 */
export function raisonsBlocageDetail(input: {
  affaire: AffaireEtat;
  parties: PartieEtat[];
  signature: Signature;
  maintenant?: Date;
  dateSignature?: Date;
  alerteOuverte?: boolean;
}): RaisonBlocage[] {
  const { affaire, parties, signature } = input;
  const maintenant = input.maintenant ?? new Date();
  const dateSignature = input.dateSignature ?? maintenant;
  const raisons: RaisonBlocage[] = [];
  const soumis = rolesSoumis(affaire.type_affaire, affaire.prix);

  if (signature === "bail" && affaire.type_affaire === "vente") raisons.push({ cle: "vente_pas_de_bail", affaire: affaire.reference });
  if (signature === "compromis" && affaire.type_affaire !== "vente") raisons.push({ cle: "location_pas_de_compromis", affaire: affaire.reference });

  for (const r of rolesObligatoires(affaire.type_affaire, affaire.prix)) {
    if (!parties.some((p) => p.role === r)) raisons.push({ cle: "role_absent", role: r, affaire: affaire.reference });
  }

  for (const p of parties.filter((x) => soumis.includes(x.role))) {
    const qui = { contact: p.contact_reference, role: p.role };
    const d = p.dossier;
    if (!d) {
      raisons.push({ cle: "dossier_non_ouvert", ...qui });
      continue;
    }
    if (!d.decision || !d.valide_le) {
      raisons.push({ cle: "dossier_non_valide", dossier: d.reference, ...qui });
    } else if (d.decision === "suspendre") {
      raisons.push({ cle: "dossier_suspendu", dossier: d.reference, ...qui });
    } else if (d.decision === "refuser") {
      raisons.push({ cle: "dossier_refuse", dossier: d.reference, ...qui });
    }
    if (d.niveau_risque === "eleve" && !d.vr_accord_gerant) raisons.push({ cle: "accord_gerant_risque", ...qui });
    if (d.piece_expiration && d.piece_expiration.slice(0, 10) < dateSignature.toISOString().slice(0, 10)) raisons.push({ cle: "piece_identite_expiree", ...qui });
    for (const pc of p.pieces) {
      // Documents exacts : les pieces de l'origine des fonds ne bloquent jamais qui ne paie pas (partie E « Sans objet »).
      if (ROLES_SANS_ORIGINE_FONDS.includes(p.role) && PIECES_ORIGINE_FONDS.includes(pc.type_piece)) continue;
      if (pc.statut === "manque" && pc.bloquante) raisons.push({ cle: "piece_manquante", ...qui, piece: pc.type_piece });
    }
    const d2 = derniers(p.filtrages);
    for (const s of SOURCES_SANCTIONS) {
      const f = d2.get(s);
      if (!f) raisons.push({ cle: "filtrage_absent", ...qui, source: s });
      else if (f.resultat === "confirmee") raisons.push({ cle: "filtrage_confirme", ...qui, source: s });
      else if (f.resultat === "a_examiner") raisons.push({ cle: "filtrage_a_examiner", ...qui, source: s });
    }
    const ppe = d2.get("ppe");
    if (!d.ppe_controle_fait && !ppe) raisons.push({ cle: "ppe_absent", ...qui });
    if (ppe && ppe.resultat !== "aucune_correspondance" && !d.vr_accord_gerant) raisons.push({ cle: "accord_gerant_ppe", ...qui });
  }

  if (signature === "acte" || signature === "bail") {
    for (const r of filtragesARefaire(parties.filter((x) => soumis.includes(x.role)), dateSignature)) {
      raisons.push({ cle: "filtrage_a_refaire", contact: r.contact_reference, source: r.source, jours: r.jours });
    }
  }

  if (input.alerteOuverte) raisons.push({ cle: "controle_interne" });
  // Sans doublon (meme raison deux fois).
  const vus = new Set<string>();
  return raisons.filter((r) => {
    const k = JSON.stringify(r);
    if (vus.has(k)) return false;
    vus.add(k);
    return true;
  });
}

/**
 * Raisons qui empechent de signer, en francais simple. Liste vide : la
 * signature est possible. `alerteOuverte` n'est fourni que pour le
 * responsable ou le suppleant : le texte ne dit jamais ce qu'est l'alerte.
 */
export function raisonsBlocage(input: Parameters<typeof raisonsBlocageDetail>[0]): string[] {
  return [...new Set(raisonsBlocageDetail(input).map(texteRaison))];
}

/** Signature possible ? */
export function signaturePossible(input: Parameters<typeof raisonsBlocage>[0]): boolean {
  return raisonsBlocage(input).length === 0;
}
