// Audit A44 (28 dec. 2026) : la notice contient encore une phrase a valider par
// Julien (hebergement), donc plus aucun document de ce type ne se cree. Les
// controles qui ont besoin d'une notice complete remplacent cette phrase, en
// memoire seulement, par une phrase inventee. Jamais utilise par le site.
import { TEXTES } from "../../lib/conformite/documents/generer";

const LANGUES = ["fr", "en", "de"] as const;
export const HEBERGEMENT_REEL = Object.fromEntries(LANGUES.map((l) => [l, TEXTES[l].notice.hebergement])) as Record<(typeof LANGUES)[number], string>;
export const PHRASE_FICTIVE = "Phrase fictive et complete, pour les controles seulement.";

export const poserHebergementFictif = () => LANGUES.forEach((l) => void (TEXTES[l].notice.hebergement = PHRASE_FICTIVE));
export const remettreHebergementReel = () => LANGUES.forEach((l) => void (TEXTES[l].notice.hebergement = HEBERGEMENT_REEL[l]));
