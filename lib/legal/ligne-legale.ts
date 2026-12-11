// Chantier 2A (dec. 2026) : ligne legale du pied de page des documents
// remis aux clients (questionnaires, liste des pieces, notice). Les numeros
// RCS, autorisation et TVA restent dans lib/legal/ (regle du projet).
export const MARQUE_DOCUMENTS = {
  fr: "MAPA PROPERTY, une marque de MAPA Synergy Sàrl",
  en: "MAPA PROPERTY, a brand of MAPA Synergy Sàrl",
  de: "MAPA PROPERTY, eine Marke der MAPA Synergy Sàrl",
} as const;

export const LIGNE_LEGALE_DOCUMENTS = {
  fr: "26, rue du Commerce, L-3450 Dudelange, Luxembourg. RCS Luxembourg B241974. Autorisation d'établissement 10108681/0-1-2-3. TVA LU 31988923.",
  en: "26, rue du Commerce, L-3450 Dudelange, Luxembourg. RCS Luxembourg B241974. Establishment authorisation 10108681/0-1-2-3. VAT LU 31988923.",
  de: "26, rue du Commerce, L-3450 Dudelange, Luxemburg. RCS Luxemburg B241974. Niederlassungsgenehmigung 10108681/0-1-2-3. MwSt. LU 31988923.",
} as const;

/** Referent donnees personnelles cite dans la notice (texte juridique, modele 03). */
export const REFERENT_DONNEES = {
  fr: "Frédéric Mannis, gérant",
  en: "Frédéric Mannis, managing director",
  de: "Frédéric Mannis, Geschäftsführer",
} as const;

/** Numero RCS, repris dans les modeles internes de conformite (modele 08). */
export const RCS_DOCUMENTS = "B241974";
