// Refonte KYC, etape 2 (23 dec. 2026) : parcours en questions, une par
// ecran. Logique PURE (aucune lecture en base, aucun import serveur) :
// utilisee par le serveur (lib/conformite/parcours/serveur.ts) et par
// l'ecran des signaux dans le navigateur (niveau calcule en direct).
//   - les 26 questions de la maquette, leurs choix fermes et branchements
//     (docs/kyc-refonte/inventaire.md, section 1) ;
//   - l'etat de chaque question : a faire, en attente, faite (ou sans objet
//     quand un branchement l'ecarte) ;
//   - la reprise au premier point manquant, dans l'ordre A a H ;
//   - le calcul automatique du risque, sans jamais baisser un niveau choisi
//     a la main ;
//   - la decision bloquee tant qu'une question applicable n'est pas faite.
import { SIGNAUX, type ColonneSignal, type Decision, type NiveauRisque, type ResultatFiltrage, type Role, type StatutPiece, type TypeAffaire, type TypePiece } from "@/lib/conformite/listes";
import { SEUIL_LOYER_MENSUEL } from "@/lib/conformite/regles";

// ---------------------------------------------------------------------------
// Les questions
// ---------------------------------------------------------------------------

export const LETTRES_PARCOURS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type LettreParcours = (typeof LETTRES_PARCOURS)[number];

/**
 * Genre d'ecran :
 *  - lecture : reprise d'une source qui fait foi ailleurs (affaire, fiche
 *    contact), corrigee a sa source ;
 *  - choix : pastilles, un choix enregistre et passe a la suite ;
 *  - document : « Oui, depose » ouvre le depot du fichier (circuit existant) ;
 *  - montant, date : un champ et « Enregistrer » ;
 *  - pays : liste fermee des pays de la fiche contact et « Enregistrer » ;
 *  - action : le filtrage (bouton) et le controle PPE (preuve PDF) ;
 *  - signaux : les 8 signaux sur un seul ecran ;
 *  - multiple : plusieurs choix (vigilance renforcee) ;
 *  - decision : la decision et ses sous-questions.
 */
export type Genre = "lecture" | "choix" | "pays" | "document" | "montant" | "date" | "action" | "signaux" | "multiple" | "decision";

export const QUESTIONS = [
  { code: "role", partie: "A", genre: "lecture", choix: ["acquereur", "vendeur", "bailleur", "locataire"] },
  { code: "forme", partie: "A", genre: "lecture", choix: ["personne", "societe"] },
  { code: "prix", partie: "A", genre: "montant", choix: [] },
  { code: "rencontre", partie: "A", genre: "choix", choix: ["en_personne", "a_distance"] },
  { code: "pourautrui", partie: "A", genre: "choix", choix: ["non", "oui"] },
  { code: "pouvoirs", partie: "A", genre: "document", choix: ["oui_depose", "non"] },
  { code: "fiche", partie: "B", genre: "lecture", choix: [] },
  { code: "piece", partie: "B", genre: "choix", choix: ["passeport", "carte_identite", "titre_sejour"] },
  // Pays qui a delivre la piece (24 dec. 2026) : exige par la fiche KYC (champsManquants, lib/crm/fiche.ts).
  { code: "pays_piece", partie: "B", genre: "pays", choix: [] },
  { code: "original", partie: "B", genre: "choix", choix: ["oui", "pas_encore"] },
  { code: "expiration", partie: "B", genre: "date", choix: [] },
  { code: "domicile", partie: "B", genre: "document", choix: ["oui_depose", "non"] },
  { code: "profession", partie: "B", genre: "choix", choix: ["salarie", "independant", "retraite", "investisseur", "sans_activite"] },
  { code: "rcs", partie: "B", genre: "document", choix: ["oui_depose", "non"] },
  { code: "statuts", partie: "B", genre: "document", choix: ["oui_depose", "non"] },
  { code: "rbe", partie: "C", genre: "document", choix: ["oui_depose", "non"] },
  { code: "ube", partie: "C", genre: "choix", choix: ["oui_toutes", "pas_encore"] },
  { code: "filtrage", partie: "D", genre: "action", choix: [] },
  { code: "presse", partie: "D", genre: "choix", choix: ["rien", "quelque_chose"] },
  { code: "financement", partie: "E", genre: "choix", choix: ["pret_bancaire", "fonds_propres", "pret_societe", "vente_bien", "mixte"] },
  { code: "justif", partie: "E", genre: "document", choix: ["oui_depose", "non"] },
  { code: "compte", partie: "E", genre: "choix", choix: ["oui", "non"] },
  { code: "titre", partie: "E", genre: "document", choix: ["oui_depose", "non"] },
  { code: "recoit", partie: "E", genre: "choix", choix: ["oui", "non"] },
  { code: "signaux", partie: "F", genre: "signaux", choix: ["oui", "non"] },
  { code: "vr", partie: "G", genre: "multiple", choix: ["origine", "pret", "comptes_societe", "accord"] },
  { code: "decision", partie: "H", genre: "decision", choix: ["accepter", "sous_conditions", "refuser"] },
] as const satisfies readonly { code: string; partie: LettreParcours; genre: Genre; choix: readonly string[] }[];

export type CodeQuestion = (typeof QUESTIONS)[number]["code"];
export const CODES_QUESTIONS: CodeQuestion[] = QUESTIONS.map((q) => q.code);
export const estQuestion = (v: unknown): v is CodeQuestion => typeof v === "string" && (CODES_QUESTIONS as string[]).includes(v);
export const question = (code: CodeQuestion) => QUESTIONS.find((q) => q.code === code)!;
export const choixDe = (code: CodeQuestion): readonly string[] => question(code).choix;

/**
 * Questions sans « Je n'ai pas encore l'info » : leur code n'est pas dans la
 * contrainte kyc_parcours_attentes_question de la base (SQL du 23/12/2026),
 * que le code ne modifie jamais.
 */
export const SANS_ATTENTE = ["pays_piece"] as const satisfies readonly CodeQuestion[];
export const attentePossible = (code: CodeQuestion) => !(SANS_ATTENTE as readonly string[]).includes(code);

/**
 * Codes de la table kyc_parcours_attentes (contrainte de la base) : chaque
 * question, sauf « signaux » qui a un code par signal (un signal peut etre
 * en attente et pas les autres) et sauf les questions SANS_ATTENTE.
 */
export const CODES_ATTENTE = [...CODES_QUESTIONS.filter((c) => c !== "signaux" && attentePossible(c)), ...SIGNAUX.map((s) => s.colonne)] as const;
export type CodeAttente = Exclude<CodeQuestion, "signaux" | (typeof SANS_ATTENTE)[number]> | ColonneSignal;
export const estCodeAttente = (v: unknown): v is CodeAttente => typeof v === "string" && (CODES_ATTENTE as readonly string[]).includes(v);

/** Financement de l'achat (contrainte kyc_dossiers_financement_liste). */
export const FINANCEMENTS_PARCOURS = ["pret_bancaire", "fonds_propres", "pret_societe", "vente_bien", "mixte"] as const;
export type FinancementParcours = (typeof FINANCEMENTS_PARCOURS)[number];

/** Pieces demandees pour justifier l'origine des fonds, selon le financement. */
export const PIECES_JUSTIF: Record<FinancementParcours, readonly TypePiece[]> = {
  pret_bancaire: ["accord_pret"],
  fonds_propres: ["preuve_fonds_propres"],
  pret_societe: ["origine_apport", "identite_payeur_tiers"],
  vente_bien: ["origine_apport"],
  mixte: ["accord_pret", "preuve_fonds_propres"],
};

/** Choix de la vigilance renforcee et leur colonne dans kyc_dossiers. */
export const CHOIX_VR = { origine: "vr_origine_patrimoine", pret: "vr_pret_documente", comptes_societe: "vr_comptes_societe_verifies", accord: "vr_accord_gerant" } as const;
export type ChoixVr = keyof typeof CHOIX_VR;

/** Profession : choix de la maquette et codes de SECTEURS (lib/crm/fiche.ts). */
export const PROFESSIONS: Record<string, readonly string[]> = {
  salarie: ["salarie_prive", "fonction_publique"],
  independant: ["independant", "profession_liberale", "dirigeant"],
  retraite: ["retraite"],
  investisseur: ["investisseur"],
  sans_activite: ["sans_activite", "etudiant"],
};

/** Choix de la maquette pour un secteur deja enregistre (null : valeur ancienne hors maquette). */
export function choixProfession(secteur: string | null | undefined): string | null {
  if (!secteur) return null;
  return Object.keys(PROFESSIONS).find((c) => PROFESSIONS[c].includes(secteur)) ?? null;
}

/** Secteur a enregistrer : celui deja saisi s'il correspond au choix (rien n'est perdu), sinon le premier du choix. */
export function secteurPourChoix(choix: string, actuel: string | null | undefined): string | null {
  const l = PROFESSIONS[choix];
  if (!l) return null;
  return actuel && l.includes(actuel) ? actuel : l[0];
}

// ---------------------------------------------------------------------------
// Instantane : ce que le serveur a lu (aucune donnee nominative ici)
// ---------------------------------------------------------------------------

export type PieceInstant = { statut: StatutPiece; a_fichier: boolean };
export type ModeRisque = "auto" | "manuel";

export type Instantane = {
  role: Role | null;
  societe: boolean;
  typeAffaire: TypeAffaire | null;
  prix: number | null;
  dossier: {
    mode_rencontre: string | null;
    pour_autrui: boolean | null;
    piece_vue_original_le: string | null;
    financement: string | null;
    e_compte_payeur_au_nom: boolean | null;
    compte_recoit_au_nom: boolean | null;
    signaux: Record<ColonneSignal, boolean | null>;
    niveau_risque: NiveauRisque | null;
    niveau_risque_mode: ModeRisque | null;
    vr: Record<ChoixVr, boolean>;
    decision: Decision | null;
    ppe_controle_fait: boolean;
  };
  fiche: { identiteManquante: string[]; piece_type: string | null; piece_numero: boolean; piece_pays: string | null; piece_expiration: string | null; secteur: string | null };
  pieces: Partial<Record<TypePiece, PieceInstant>>;
  /** Extrait RBE depose sur la fiche de la societe (source qui fait foi). */
  rbe_fiche: boolean;
  beneficiaires: { identite_verifiee: boolean }[];
  /** Filtrage sanctions du dossier : chaque liste faite pour chaque personne, correspondances encore a examiner. */
  sanctions: { ue: boolean; onu: boolean; a_examiner: number };
  presse: ResultatFiltrage | null;
  /** Questions « en attente » (ligne presente, levee_le vide). */
  attentes: Partial<Record<CodeAttente, true>>;
};

// ---------------------------------------------------------------------------
// Branchements
// ---------------------------------------------------------------------------

/** Location soumise : loyer de 10 000 EUR ou plus par mois (regle actuelle ; loyer inconnu : soumise, par prudence). */
export function locationSoumise(type: TypeAffaire | null, prix: number | null): boolean {
  if (type === "location_10000_plus") return true;
  if (type === "location_inferieure") return false;
  return !(prix !== null && Number.isFinite(prix) && prix < SEUIL_LOYER_MENSUEL);
}

export type Contexte = { personne: boolean; societe: boolean; ach: boolean; ven: boolean; pourAutrui: boolean; eleve: boolean; aDistance: boolean };

export function contexte(i: Instantane): Contexte {
  const location = i.typeAffaire !== null && i.typeAffaire !== "vente";
  const argent = !location || locationSoumise(i.typeAffaire, i.prix);
  return {
    personne: !i.societe,
    societe: i.societe,
    // ACH : acquereur, ou locataire d'un loyer de 10 000 EUR ou plus.
    ach: argent && (i.role === "acquereur" || i.role === "locataire"),
    // VEN : vendeur, ou bailleur d'un loyer de 10 000 EUR ou plus.
    ven: argent && (i.role === "vendeur" || i.role === "bailleur"),
    pourAutrui: reponsePourAutrui(i) === "oui",
    eleve: i.dossier.niveau_risque === "eleve",
    aDistance: i.dossier.mode_rencontre === "a_distance",
  };
}

export function applicable(code: CodeQuestion, i: Instantane, c: Contexte = contexte(i)): boolean {
  switch (code) {
    case "pouvoirs":
      return c.societe || c.pourAutrui;
    case "fiche": case "piece": case "pays_piece": case "original": case "expiration": case "domicile": case "profession":
      return c.personne;
    case "rcs": case "statuts": case "rbe": case "ube":
      return c.societe;
    case "financement": case "justif": case "compte":
      return c.ach;
    case "titre": case "recoit":
      return c.ven;
    case "vr":
      return c.eleve;
    default:
      return true;
  }
}

// ---------------------------------------------------------------------------
// Reponses : le code de la reponse enregistree, ou null (pas encore repondu)
// ---------------------------------------------------------------------------

function reponsePourAutrui(i: Instantane): "oui" | "non" | null {
  if (i.dossier.pour_autrui === true) return "oui";
  if (i.dossier.pour_autrui === false) return "non";
  // Un dossier existant de role « mandataire » agit pour autrui (inventaire, A).
  return i.role === "mandataire" ? "oui" : null;
}

/** Piece du dossier qui porte une question « document ». */
export function pieceDe(code: CodeQuestion, i: Instantane): TypePiece | null {
  switch (code) {
    case "pouvoirs":
      return i.societe ? "pouvoir_signataire" : "procuration_mandataire";
    case "domicile":
      return "justificatif_domicile";
    case "rcs":
      return "extrait_rcs";
    case "statuts":
      return "statuts_coordonnes";
    case "titre":
      return "titre_propriete";
    case "rbe":
      return "extrait_rbe";
    case "original":
      // A distance : copie certifiee conforme a la place de l'original (regle de la fiche KYC).
      return i.dossier.mode_rencontre === "a_distance" ? "piece_identite" : null;
    default:
      return null;
  }
}

/** « oui_depose » (fichier depose), « recue » (recue sans fichier : original vu), « non » (manque), « sans_objet ». */
function reponsePiece(p: PieceInstant | undefined): "oui_depose" | "recue" | "non" | "sans_objet" | null {
  if (!p) return null;
  if (p.statut === "recue") return p.a_fichier ? "oui_depose" : "recue";
  if (p.statut === "sans_objet") return "sans_objet";
  return "non";
}

export function piecesJustif(financement: string | null): readonly TypePiece[] {
  return financement && financement in PIECES_JUSTIF ? PIECES_JUSTIF[financement as FinancementParcours] : [];
}

/** Choix de la vigilance renforcee demandes : le pret seulement s'il y en a un, les comptes seulement pour une societe. */
export function vrRequis(i: Instantane): ChoixVr[] {
  const pret = i.dossier.financement === "pret_bancaire" || i.dossier.financement === "pret_societe" || i.dossier.financement === "mixte";
  return (Object.keys(CHOIX_VR) as ChoixVr[]).filter((c) => (c === "pret" ? pret : c === "comptes_societe" ? i.societe : true));
}

export function reponse(code: CodeQuestion, i: Instantane): string | null {
  const d = i.dossier;
  const oui = (v: boolean | null) => (v === true ? "oui" : v === false ? "non" : null);
  switch (code) {
    case "role":
      return i.role;
    case "forme":
      return i.societe ? "societe" : "personne";
    case "prix":
      return i.prix !== null ? "renseigne" : null;
    case "rencontre":
      return d.mode_rencontre;
    case "pourautrui":
      return reponsePourAutrui(i);
    case "pouvoirs": case "domicile": case "rcs": case "statuts": case "titre":
      return reponsePiece(i.pieces[pieceDe(code, i)!]);
    case "fiche":
      return i.fiche.identiteManquante.length === 0 ? "complete" : null;
    case "piece":
      return i.fiche.piece_type && i.fiche.piece_numero ? i.fiche.piece_type : null;
    case "pays_piece":
      return i.fiche.piece_pays;
    case "original": {
      const p = pieceDe("original", i);
      if (p) return i.pieces[p]?.statut === "recue" ? "oui" : null;
      return d.piece_vue_original_le ? "oui" : null;
    }
    case "expiration":
      return i.fiche.piece_expiration ? "renseigne" : null;
    case "profession":
      return choixProfession(i.fiche.secteur) ?? i.fiche.secteur;
    case "rbe": {
      if (i.rbe_fiche) return "oui_depose";
      const r = reponsePiece(i.pieces.extrait_rbe);
      return r === "recue" ? "oui_depose" : r;
    }
    case "ube":
      return i.beneficiaires.length > 0 && i.beneficiaires.every((b) => b.identite_verifiee) ? "oui_toutes" : null;
    case "filtrage":
      return i.sanctions.ue && i.sanctions.onu && i.sanctions.a_examiner === 0 && d.ppe_controle_fait ? "fait" : null;
    case "presse":
      return i.presse === "aucune_correspondance" ? "rien" : i.presse ? "quelque_chose" : null;
    case "financement":
      return d.financement;
    case "justif": {
      const l = piecesJustif(d.financement);
      if (!l.length) return null;
      const r = l.map((t) => reponsePiece(i.pieces[t]));
      if (r.some((x) => x === null)) return null;
      return r.every((x) => x === "oui_depose" || x === "recue" || x === "sans_objet") ? "oui_depose" : "non";
    }
    case "compte":
      return oui(d.e_compte_payeur_au_nom);
    case "recoit":
      return oui(d.compte_recoit_au_nom);
    case "signaux":
      return SIGNAUX.every((s) => typeof d.signaux[s.colonne] === "boolean") ? "repondu" : null;
    case "vr":
      return vrRequis(i).every((c) => d.vr[c]) ? "fait" : null;
    case "decision":
      return d.decision;
  }
}

// ---------------------------------------------------------------------------
// Etats, reprise, avancement
// ---------------------------------------------------------------------------

export type EtatQuestion = "faite" | "en_attente" | "a_faire" | "sans_objet";

/** Codes d'attente d'une question (les 8 signaux pour « signaux »). */
export function codesAttenteDe(code: CodeQuestion): CodeAttente[] {
  if (code === "signaux") return SIGNAUX.map((s) => s.colonne);
  return attentePossible(code) ? [code as CodeAttente] : [];
}

export function etatQuestion(code: CodeQuestion, i: Instantane, c: Contexte = contexte(i)): EtatQuestion {
  if (!applicable(code, i, c)) return "sans_objet";
  if (reponse(code, i) !== null) return "faite";
  if (code === "signaux") {
    // En attente : un signal sans reponse est en attente.
    return SIGNAUX.some((s) => typeof i.dossier.signaux[s.colonne] !== "boolean" && i.attentes[s.colonne]) ? "en_attente" : "a_faire";
  }
  return attentePossible(code) && i.attentes[code as CodeAttente] ? "en_attente" : "a_faire";
}

export function etats(i: Instantane): Record<CodeQuestion, EtatQuestion> {
  const c = contexte(i);
  return Object.fromEntries(CODES_QUESTIONS.map((q) => [q, etatQuestion(q, i, c)])) as Record<CodeQuestion, EtatQuestion>;
}

/** Applicables, dans l'ordre A a H. */
export function questionsApplicables(i: Instantane): CodeQuestion[] {
  const c = contexte(i);
  return CODES_QUESTIONS.filter((q) => applicable(q, i, c));
}

/** Reprise : premiere question a faire ou en attente, dans l'ordre A a H ; null : tout est fait (recapitulatif). */
export function reprise(i: Instantane): CodeQuestion | null {
  const e = etats(i);
  return CODES_QUESTIONS.find((q) => e[q] === "a_faire" || e[q] === "en_attente") ?? null;
}

/** Question suivante applicable apres `code` (null : recapitulatif). */
export function suivante(code: CodeQuestion, i: Instantane): CodeQuestion | null {
  const l = questionsApplicables(i);
  const k = CODES_QUESTIONS.indexOf(code);
  return l.find((q) => CODES_QUESTIONS.indexOf(q) > k) ?? null;
}

/** Question precedente applicable (bouton « Retour » ; null : recapitulatif). */
export function precedente(code: CodeQuestion, i: Instantane): CodeQuestion | null {
  const l = questionsApplicables(i);
  const k = CODES_QUESTIONS.indexOf(code);
  return [...l].reverse().find((q) => CODES_QUESTIONS.indexOf(q) < k) ?? null;
}

export type EtatPartieParcours = "fait" | "en_attente" | "a_faire" | "sans_objet";

/** Barre d'avancement : vert si tout est fait, cuivre si une question attend, gris sinon. */
export function avancementParties(i: Instantane): Record<LettreParcours, EtatPartieParcours> {
  const e = etats(i);
  return Object.fromEntries(
    LETTRES_PARCOURS.map((l) => {
      const qs = QUESTIONS.filter((q) => q.partie === l).map((q) => e[q.code]).filter((x) => x !== "sans_objet");
      const v: EtatPartieParcours = !qs.length ? "sans_objet" : qs.every((x) => x === "faite") ? "fait" : qs.some((x) => x === "en_attente") ? "en_attente" : "a_faire";
      return [l, v];
    }),
  ) as Record<LettreParcours, EtatPartieParcours>;
}

/** Premiere question applicable d'une partie (clic sur un segment) : la premiere a faire, sinon la premiere. */
export function premiereDePartie(l: LettreParcours, i: Instantane): CodeQuestion | null {
  const e = etats(i);
  const qs = QUESTIONS.filter((q) => q.partie === l && e[q.code] !== "sans_objet").map((q) => q.code);
  return qs.find((q) => e[q] !== "faite") ?? qs[0] ?? null;
}

/** Decision bloquee : questions applicables (hors decision) qui ne sont pas faites. */
export function manquesAvantDecision(i: Instantane): CodeQuestion[] {
  const e = etats(i);
  return CODES_QUESTIONS.filter((q) => q !== "decision" && (e[q] === "a_faire" || e[q] === "en_attente"));
}

export const decisionPossible = (i: Instantane) => manquesAvantDecision(i).length === 0;

/**
 * Etats A a H du dossier (colonnes etat_*) a mettre a jour : une partie
 * « A faire » passe a « Fait » quand toutes ses questions sont faites, a
 * « Sans objet » quand aucune ne s'applique. Jamais l'inverse : une partie
 * deja « Fait » ou « Sans objet » n'est jamais remise a « A faire ».
 */
export function etatsDossierAMettreAJour(i: Instantane, actuels: Partial<Record<LettreParcours, string>>): Partial<Record<LettreParcours, "fait" | "sans_objet">> {
  const a = avancementParties(i);
  const out: Partial<Record<LettreParcours, "fait" | "sans_objet">> = {};
  for (const l of LETTRES_PARCOURS) {
    if (actuels[l] !== "a_faire") continue;
    if (a[l] === "fait") out[l] = "fait";
    else if (a[l] === "sans_objet") out[l] = "sans_objet";
  }
  return out;
}

// ---------------------------------------------------------------------------
// Risque (decisions validees du 23 dec. 2026)
// ---------------------------------------------------------------------------

export type CalculRisque = { ecrire: false } | { ecrire: true; niveau: NiveauRisque; justification: string; mode: ModeRisque };

/**
 * Niveau choisi a la main (Faible ou Moyen) remonte en Eleve par un signal
 * a Oui : le niveau et sa justification d'origine sont gardes a la fin de
 * la justification calculee, pour etre retablis quand les 8 signaux
 * repassent a Non. Aucune colonne de plus : la justification est le seul
 * endroit qui porte ce choix (texte chiffre en base, audit A16 ; dechiffre
 * avant cet appel, comme pour l'ecran et l'export AED).
 */
const MARQUE_MANUEL = "\nNiveau choisi à la main avant le calcul : ";
const RE_MANUEL = /\nNiveau choisi à la main avant le calcul : (faible|moyen)\. Justification : ([\s\S]+)$/;

export function niveauManuelAnterieur(actuel: { niveau: NiveauRisque | null; mode: ModeRisque | null; justification?: string | null }): { niveau: "faible" | "moyen"; justification: string } | null {
  const j = actuel.justification ?? "";
  if (actuel.mode === "auto") {
    const m = RE_MANUEL.exec(j);
    return m ? { niveau: m[1] as "faible" | "moyen", justification: m[2] } : null;
  }
  // Niveau choisi a la main (ou ancien, sans mode) : c'est lui qu'il faudra retablir.
  if ((actuel.niveau === "faible" || actuel.niveau === "moyen") && j.trim().length >= 10) return { niveau: actuel.niveau, justification: j };
  return null;
}

/** Justification redigee par le serveur, a partir de codes seulement (jamais un nom). */
export function justificationAuto(signaux: Partial<Record<ColonneSignal, boolean | null>>): string {
  const oui = SIGNAUX.map((s) => s.colonne).filter((c) => signaux[c] === true);
  if (oui.length) return `Calcul automatique du parcours : ${oui.length} signal${oui.length > 1 ? "s" : ""} à oui (${oui.join(", ")})`;
  return `Calcul automatique du parcours : ${SIGNAUX.length} signaux à non`;
}

/**
 * Niveau calcule apres une reponse aux signaux :
 *  - Eleve des qu'un signal est a Oui (hausse toujours permise : la base
 *    l'exige) ; un niveau Eleve choisi a la main reste tel quel ;
 *  - Faible quand les 8 signaux sont a Non, seulement si aucun niveau n'est
 *    enregistre ou si le niveau enregistre vient du calcul (mode « auto ») :
 *    JAMAIS de baisse automatique d'un niveau choisi a la main (ou ancien,
 *    sans mode) ;
 *  - signaux incomplets sans Oui : le niveau n'est pas touche.
 * « Moyen » n'est jamais calcule : seulement choisi a la main.
 */
export function calculRisque(signaux: Partial<Record<ColonneSignal, boolean | null>>, actuel: { niveau: NiveauRisque | null; mode: ModeRisque | null; justification?: string | null }): CalculRisque {
  const oui = SIGNAUX.some((s) => signaux[s.colonne] === true);
  const tousNon = SIGNAUX.every((s) => signaux[s.colonne] === false);
  const anterieur = niveauManuelAnterieur(actuel);
  const ecrire = (niveau: NiveauRisque, justification: string, mode: ModeRisque): CalculRisque =>
    actuel.niveau === niveau && actuel.mode === mode && actuel.justification === justification ? { ecrire: false } : { ecrire: true, niveau, justification, mode };
  if (oui) {
    if (actuel.niveau === "eleve" && actuel.mode !== "auto") return { ecrire: false };
    // Un niveau choisi a la main est garde dans la justification, pour etre retabli.
    const garde = anterieur ? `${MARQUE_MANUEL}${anterieur.niveau}. Justification : ${anterieur.justification}` : "";
    return ecrire("eleve", `${justificationAuto(signaux)}${garde}`, "auto");
  }
  if (tousNon) {
    // Retour au niveau choisi a la main, jamais en dessous.
    if (actuel.mode === "auto" && anterieur) return ecrire(anterieur.niveau, anterieur.justification, "manuel");
    if (actuel.niveau === null || actuel.mode === "auto") return ecrire("faible", justificationAuto(signaux), "auto");
    return { ecrire: false };
  }
  return { ecrire: false };
}

/** Niveau affiche en direct sur l'ecran des signaux. */
export function niveauApres(signaux: Partial<Record<ColonneSignal, boolean | null>>, actuel: { niveau: NiveauRisque | null; mode: ModeRisque | null; justification?: string | null }): NiveauRisque | null {
  const c = calculRisque(signaux, actuel);
  return c.ecrire ? c.niveau : actuel.niveau;
}
