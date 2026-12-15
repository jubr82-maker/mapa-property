// Fiche client KYC en 4 etapes (15 dec. 2026) : listes fermees et types
// communs a l'ecran (composant client) et au moteur (lib/crm/kyc4.ts).
// Aucun import serveur ici : ce fichier part dans le navigateur.

export const ETAPES_KYC = ["client", "controles", "documents", "decision"] as const;
export type EtapeKyc = (typeof ETAPES_KYC)[number];
export const estEtapeKyc = (v: unknown): v is EtapeKyc => typeof v === "string" && (ETAPES_KYC as readonly string[]).includes(v);

/** Pastilles : Fait, Auto (rempli tout seul), A faire, En attente, Sans objet, Bloquant. */
export const ETATS_KYC = ["fait", "auto", "a_faire", "en_attente", "sans_objet", "bloquant"] as const;
export type EtatKyc4 = (typeof ETATS_KYC)[number];

/** Motif d'un refus (liste fermee). */
export const MOTIFS_REFUS = [
  "sanctions_confirmee",
  "identite_non_verifiee",
  "origine_fonds_non_justifiee",
  "documents_non_fournis",
  "pays_appel_action",
  "soupcon",
] as const;
export type MotifRefus = (typeof MOTIFS_REFUS)[number];
export const estMotifRefus = (v: unknown): v is MotifRefus => typeof v === "string" && (MOTIFS_REFUS as readonly string[]).includes(v);

/** Comparaison des beneficiaires de la fiche avec l'extrait du registre (RBE). */
export const RESULTATS_RBE = ["identique", "different"] as const;
export type ResultatRbe = (typeof RESULTATS_RBE)[number];

/** Actions de l'ecran, executees par app/admin/contacts/[ref]/kyc/actions.ts. */
export const ACTIONS_KYC = ["lancer_controles", "presse_rien", "vigilance_pays_fait", "vigilance_ppe_fait", "rbe_identique", "rbe_different", "accepter", "refuser"] as const;
export type CodeActionKyc = (typeof ACTIONS_KYC)[number];
export const estActionKyc = (v: unknown): v is CodeActionKyc => typeof v === "string" && (ACTIONS_KYC as readonly string[]).includes(v);

/** Style des boutons (couleurs de la maquette, variables de admin-theme.css). */
export type StyleBouton = "principal" | "secondaire" | "externe" | "ok" | "probleme";

export type ActionKyc =
  /** Lien interne vers l'endroit exact (champ, partie du dossier, autre etape). */
  | { genre: "lien"; cle: string; href: string; style: StyleBouton }
  /** Site officiel (nouvel onglet). */
  | { genre: "externe"; cle: string; href: string }
  /** Recherche construite DANS LE NAVIGATEUR au clic (le nom ne passe pas par le serveur). */
  | { genre: "recherche"; cle: string; quoi: "ppe" | "presse" }
  /** Action serveur existante. */
  | { genre: "action"; cle: string; code: CodeActionKyc; style: StyleBouton }
  /** Document du gerant a signer (ActionSigner de l'espace conformite). */
  | { genre: "signer"; cle: string; document: "nomination" | "politique" | "evaluation" };

/** Detail d'une ligne : un code traduit a l'ecran, avec des valeurs neutres (dates, nombres, references, codes). */
export type DetailKyc = { code: string; date?: string | null; n?: number; ref?: string; valeur?: string };

export type LigneKyc = { cle: string; etat: EtatKyc4; detail?: DetailKyc; actions: ActionKyc[]; ref?: string };
export type SectionKyc = { lettre: string; cle: string; lignes: LigneKyc[]; faits: number; total: number };
export type EtapeVue = { etape: EtapeKyc; sections: SectionKyc[]; aFaire: number; bloquants: number; faits: number; total: number };
export type FicheKyc = { etapes: EtapeVue[]; decisionPossible: boolean };

/** Etats qui comptent comme termines. */
export const TERMINE: readonly EtatKyc4[] = ["fait", "auto"];
export const estTermine = (e: EtatKyc4) => e === "fait" || e === "auto";
export const estVert = (e: EtatKyc4) => e === "fait" || e === "auto" || e === "sans_objet";

/** Adresse d'une etape (lien direct). */
export const lienEtape = (reference: string, etape: EtapeKyc) => `/admin/contacts/${reference}/kyc/${etape}`;

/**
 * Rapport du jour (lignes du bloc KYC) : etape exacte de la fiche pour un
 * rappel de dossier. « KYC-... : A B D » (parties a finir) mene a l'etape de
 * la premiere partie ; expiration de piece : etape 1 ; revue et contrôles
 * avant l'acte : etape 2.
 */
export function lienRappelKyc(cle: string, texte: string): string | null {
  const m = /^(KYC-\d{4}-\d{4,})(?: : (.*))?$/.exec(texte);
  if (!m) return null;
  let etape: EtapeKyc | null = null;
  if (cle === "expirations") etape = "client";
  else if (cle === "revues" || cle === "avant_acte") etape = "controles";
  else if (cle === "a_finir") {
    const premiere = (m[2] ?? "").trim().split(" ")[0] ?? "";
    etape = "ABC".includes(premiere) && premiere ? "client" : "DEFG".includes(premiere) && premiere ? "controles" : premiere === "H" ? "decision" : "client";
  }
  return etape ? `/admin/conformite/dossiers/${m[1]}/kyc?etape=${etape}` : null;
}
