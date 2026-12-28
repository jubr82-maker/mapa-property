// Les vraies listes du code quand elles existent ; sinon (types TypeScript
// seulement) les valeurs recopiees du fichier indique.
import { codes, DECISIONS, ETATS_PARTIE, ETATS_REPRISE, GRAVITES_INCIDENT, NIVEAUX_RISQUE, RESULTATS_CONTROLE, RESULTATS_FILTRAGE, STATUTS_PIECE } from "@/lib/conformite/listes";
import { ETATS_KYC } from "@/lib/crm/kyc4-listes";
import type { SourceDeStatut } from "../types";

export const SOURCES_CONFORMITE: readonly SourceDeStatut[] = [
  {
    prefixe: "conf_points",
    valeurs: [
      "pret", "a_signer", "a_approuver", "a_completer", "a_revoir", "incomplets", "societes_incompletes", "sans_filtrage", "manque",
      "formations_vides", "formation_ancienne", "controles_vides", "listes_absentes", "listes_anciennes", "illisible",
    ],
    ou: "StatutPoint, lib/conformite/ecrans/espace.ts",
  },
  { prefixe: "conf_documents", valeurs: ["approuvee_version", "approuvee", "non_approuvee", "a_completer", "a_revoir", "en_service", "a_corriger", "relu", "illisible"], ou: "documentsReference, lib/conformite/ecrans/espace.ts" },
  { prefixe: "conf_registres", valeurs: ["lignes", "vide", "aucune", "aucun", "a_regulariser", "illisible"], ou: "CompteRegistre, lib/conformite/ecrans/espace.ts" },
  { prefixe: "conf_echeances", valeurs: ["a_planifier", "avant_le", "le", "dossiers", "cle_absente", "a_relire", "illisible"], ou: "echeances, lib/conformite/ecrans/espace.ts" },
  { prefixe: "conf_actes", valeurs: ["alerte", "prochain"], ou: "EcheanceActes, lib/conformite/actes.ts" },
  { prefixe: "conf_veille", valeurs: ["integrees", "a_integrer", "a_relire"], ou: "EtatVeille, lib/conformite/ecrans/espace.ts" },
  { prefixe: "conf_liste", valeurs: ["active", "inactive", "jamais"], ou: "EtatListesSanctions, app/admin/conformite/_components/ui.tsx" },
  { prefixe: "conf_verifier", valeurs: ["pas_encore", "liste_absente", "aucune", "a_examiner", "a_cocher", "tout_coche", "illisible"], ou: "app/admin/conformite/_components/VerifierNom.tsx" },
  { prefixe: "conf_controle", valeurs: codes(RESULTATS_CONTROLE), ou: "RESULTATS_CONTROLE" },
  { prefixe: "conf_gravite", valeurs: codes(GRAVITES_INCIDENT), ou: "GRAVITES_INCIDENT" },
  { prefixe: "conf_reprise", valeurs: codes(ETATS_REPRISE), ou: "ETATS_REPRISE" },
  { prefixe: "conf_partie", valeurs: codes(ETATS_PARTIE), ou: "ETATS_PARTIE" },
  { prefixe: "conf_piece", valeurs: codes(STATUTS_PIECE), ou: "STATUTS_PIECE" },
  { prefixe: "conf_identite", valeurs: ["valide", "expire_bientot", "expiree"], ou: "EtatPieceIdentite, lib/conformite/ecrans/dossier.ts" },
  { prefixe: "conf_filtrage", valeurs: codes(RESULTATS_FILTRAGE), ou: "RESULTATS_FILTRAGE" },
  { prefixe: "conf_lux", valeurs: ["couvert", "a_examiner", "confirme", "pas_fait"], ou: "EtatLux, lib/conformite/ecrans/dossier.ts" },
  { prefixe: "conf_avant_acte", valeurs: ["prevu", "a_refaire"], ou: "app/admin/conformite/dossiers/_components/DossierView.tsx" },
  { prefixe: "conf_risque", valeurs: codes(NIVEAUX_RISQUE), ou: "NIVEAUX_RISQUE" },
  { prefixe: "conf_decision", valeurs: [...codes(DECISIONS), "a_decider"], ou: "DECISIONS" },
  { prefixe: "conf_envoi", valeurs: ["signe", "remise", "envoye", "pas_envoye"], ou: "app/admin/conformite/dossiers/_components/DossierView.tsx" },
  { prefixe: "conf_question", valeurs: ["faite", "en_attente", "a_faire", "sans_objet"], ou: "lib/conformite/parcours/questions.ts" },
  { prefixe: "conf_segment", valeurs: ["fait", "en_attente", "a_faire", "sans_objet"], ou: "lib/conformite/parcours/questions.ts" },
  { prefixe: "conf_fiche", valeurs: ETATS_KYC, ou: "ETATS_KYC" },
];
