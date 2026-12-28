// Chiffres affiches par les simulateurs publics : une seule source (audit du
// 28 dec. 2026, J17, J46, J67, J68). Les valeurs sont celles deja affichees :
// les faire converger est une decision de Julien, a appliquer ici puis dans
// messages/*.json (scripts/test-audit-7-simulateurs.mts compare les deux).
import { LEGAL_FEES } from "./legal-fees";

/** Part des revenus prise comme repere usuel (« 35 % »). */
export const ENDETTEMENT_USUEL = 0.35;
/** Limite haute du simulateur de capacite d'emprunt (« 40 % »). */
export const ENDETTEMENT_LIMITE_HAUTE = 0.4;
/** Zone confort du simulateur de capacite d'emprunt. */
export const ENDETTEMENT_CONFORT = 0.33;

/** Droits d'enregistrement et de transcription au Luxembourg (6 % + 1 %). */
const DROITS_LUXEMBOURG = LEGAL_FEES.LU.registration_rights;
/**
 * Frais retires du budget par l'onglet « Capacite d'emprunt », et « ~7 % » des
 * textes : les droits seuls. Le plan de financement ajoute 1 % de notaire (8 %).
 */
export const FRAIS_ACQUISITION_CAPACITE = DROITS_LUXEMBOURG;
