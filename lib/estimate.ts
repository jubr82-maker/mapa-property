// Demande et reponse de /api/estimate, lues par le questionnaire et par les
// e-mails. Le calcul est dans lib/estimation/engine.ts : l'ancien calcul de ce
// fichier (prix moyens par pays, aides et frais en dur), sans appelant, a ete
// retire le 28 decembre 2026.
export interface EstimateInput {
  country: string; // LU/FR/etc
  commune?: string;
  type: string; // appartement/maison/...
  state: string;
  energy?: string;
  livingSurface: number; // m²
  landSurface?: number;
  terraceSurface?: number;
  bedrooms?: number;
  year?: number;
  // Profil de l'acquereur
  buyersCount?: 1 | 2;
  primaryAgeMax?: number;
  isPrimoLu?: boolean;
  isPrimaryResidence?: boolean;
  monthlyIncome?: number; // net cumulés
  monthlyCharges?: number;
  downPayment?: number;
}

export interface EstimateResult {
  range: { low: number; mid: number; high: number };
  pricePerSqm: number;
  financing: {
    maxBorrowable: number;
    monthlyPaymentMax: number;
    suggestedDuration: number;
    rateUsed: number;
    notaryFees: number;
    /** Mois BCE du taux (AAAA-MM), renseigne par app/api/estimate. */
    rateMonth?: string;
  } | null;
  helps: { key: string; amount?: number; conditions: string[] }[];
}
