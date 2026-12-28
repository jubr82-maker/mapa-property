export type CountryCode = 'LU' | 'FR' | 'BE' | 'DE' | 'MC' | 'CH' | 'IT' | 'ES' | 'PT';

export type AcquisitionInput = {
  countryCode: CountryCode | string;
  city: string;
  price: number;
  propertyType: 'new' | 'old';
  usage: 'primary' | 'secondary' | 'investment';
  buyerProfile: {
    isResident: boolean;
    isFirstTimeBuyer: boolean;
    age?: number;
    isFamily?: boolean;
    isEUCitizen?: boolean;
    nationality?: string;
  };
  downPaymentPercent: number;
};

/** Valeurs inserees dans le texte traduit : montants en euros, ou texte. */
export type AcquisitionValues = Record<string, number | string>;

export type AcquisitionLineItem = {
  /**
   * Cle de `acquisition_simulator.postes` (messages) : l'affichage traduit la
   * ligne par ce code, jamais par son libelle. `label` et `notes` restent le
   * texte francais du calcul (pays sans code : non proposes sur le site).
   */
  code?: string;
  values?: AcquisitionValues;
  label: string;
  amount: number;
  rate?: number;
  isPercentage: boolean;
  notes?: string;
};

export type AcquisitionSource = {
  label: string;
  url: string;
  verifiedDate: string; // YYYY-MM-DD
};

export type LegalNotice = {
  shortDisclaimer: string;
  fullLegalUrl: string;
  sourcesVerifiedDate: string;
  lastReviewDate: string;
};

export type AcquisitionResult = {
  countryCode: string;
  countryName: string;
  region?: string;
  totalCost: number;
  totalCostPercent: number;
  lineItems: AcquisitionLineItem[];
  warnings: string[];
  /** Cles de `acquisition_simulator.alertes`, dans l'ordre de `warnings`. */
  warningCodes?: string[];
  sources: AcquisitionSource[];
  legalNotice: LegalNotice;
  notCovered?: boolean;
  contactMessage?: string;
};
