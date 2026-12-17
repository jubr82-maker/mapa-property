// Prix affiches au client (17 dec. 2026, decision de Julien) : le prix et les
// deux bornes de la fourchette sont arrondis aux 5 000 € les plus proches,
// a l'ecran du resultat et dans l'e-mail envoye au client. Le prix au m2
// affiche est calcule a partir du prix arrondi, arrondi a l'euro.
//
// Fonction unique, sans dependance : utilisee par le questionnaire
// (components/forms/EstimateQuestionnaire.tsx) et par l'e-mail client
// (lib/email/estimation-emails.ts). Les valeurs EXACTES restent enregistrees
// cote serveur et dans l'e-mail interne a l'agence.

export const DISPLAY_PRICE_STEP = 5000;

/** 1 341 915 -> 1 340 000 ; 1 174 176 -> 1 175 000 ; 1 509 654 -> 1 510 000. */
export function roundDisplayPrice(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value / DISPLAY_PRICE_STEP) * DISPLAY_PRICE_STEP;
}

export interface DisplayPrices {
  low: number;
  mid: number;
  high: number;
  /** Prix au m2 tire du prix arrondi, a l'euro ; 0 si la surface manque. */
  perSqm: number;
}

/** Fourchette affichee au client, a partir des valeurs exactes du calcul. */
export function displayPrices(range: { low: number; mid: number; high: number }, surface?: number): DisplayPrices {
  const mid = roundDisplayPrice(range.mid);
  const s = typeof surface === "number" && Number.isFinite(surface) && surface > 0 ? surface : 0;
  return {
    low: roundDisplayPrice(range.low),
    mid,
    high: roundDisplayPrice(range.high),
    perSqm: s > 0 && mid > 0 ? Math.round(mid / s) : 0,
  };
}
