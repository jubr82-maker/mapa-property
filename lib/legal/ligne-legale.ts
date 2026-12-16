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

/** Numero de TVA, repris dans la signature des e-mails clients. */
export const TVA_DOCUMENTS = "LU 31988923";

/**
 * Etape 11 (dec. 2026) : ligne legale de la signature des e-mails clients,
 * demandee explicitement par Julien. Les numeros restent ici (lib/legal/) ;
 * seul le modele lib/email/layout.ts l'utilise.
 */
export const LIGNE_SIGNATURE_EMAIL = {
  fr: `Luxembourg · N° LBR ${RCS_DOCUMENTS} · TVA ${TVA_DOCUMENTS}`,
  en: `Luxembourg · No. LBR ${RCS_DOCUMENTS} · VAT ${TVA_DOCUMENTS}`,
  de: `Luxemburg · Nr. LBR ${RCS_DOCUMENTS} · USt-IdNr. ${TVA_DOCUMENTS}`,
  // 16 dec. 2026 : luxembourgeois, texte valide par Julien (docs/emails/modeles-emails.json, mentions_grises.lb.legal).
  lb: `Lëtzebuerg · Nr. LBR ${RCS_DOCUMENTS} · TVA ${TVA_DOCUMENTS}`,
} as const;
