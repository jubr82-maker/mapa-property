import type {
  AcquisitionInput,
  AcquisitionLineItem,
  AcquisitionResult,
  AcquisitionSource,
} from '../types';
import { DEFAULT_LEGAL_NOTICE } from '../legal-notice';
import { formatPrice } from '../../format/numbers';

const SOURCES: AcquisitionSource[] = [
  {
    label: 'Portail Logement Luxembourg',
    url: 'https://logement.public.lu/',
    verifiedDate: '2026-05-12',
  },
  {
    label: "Guichet Public : Bëllegen Akt",
    url: 'https://guichet.public.lu/fr/citoyens/logement/achat-vente-location/achat-bien-immobilier.html',
    verifiedDate: '2026-05-12',
  },
  {
    label: "Administration de l'Enregistrement et des Domaines (AED)",
    url: 'https://pfi.public.lu/',
    verifiedDate: '2026-05-12',
  },
];

const MIN_REGISTRATION_FEE = 100;
const REGISTRATION_RATE = 0.06; // 6%
const TRANSCRIPTION_RATE = 0.01; // 1%
const VAT_NEW_PRIMARY_RATE = 0.03; // TVA super-réduite logement RP neuf
const VAT_NEW_PRIMARY_CAP = 50_000; // plafond crédit TVA
const NOTARY_AVG_RATE = 0.01; // 0,8% à 1,2% — moyenne 1%
const BELLEGEN_AKT_PER_BUYER = 45_000; // crédit d'impôt droits, depuis le 16 juillet 2026

export function computeLuxembourg(input: AcquisitionInput): AcquisitionResult {
  const { price, propertyType, usage, buyerProfile } = input;
  const isPrimary = usage === 'primary';
  const lineItems: AcquisitionLineItem[] = [];
  const warnings: string[] = [];

  // ── Droits enregistrement (6%) + transcription (1%) = 7%
  // ── Pour le neuf RP : TVA 3% jusqu'à plafond 50K€ remplace les droits sur la part construction.
  //    Simplification : on applique 7% sur tout, puis on mentionne TVA 3% en note pour neuf RP.
  const registrationTax = Math.max(
    price * REGISTRATION_RATE,
    MIN_REGISTRATION_FEE,
  );
  const transcriptionTax = price * TRANSCRIPTION_RATE;

  if (propertyType === 'new' && isPrimary) {
    // TVA super-réduite 3% sur logement neuf RP (plafond crédit TVA 50 000 €)
    lineItems.push({
      code: 'tva_neuf',
      values: { plafond: VAT_NEW_PRIMARY_CAP },
      label: 'TVA logement neuf RP (3 % super-réduite)',
      amount: 0,
      rate: VAT_NEW_PRIMARY_RATE,
      isPercentage: true,
      notes: `Taux 3 % appliqué par le promoteur. Crédit d'impôt TVA plafonné à ${formatPrice(VAT_NEW_PRIMARY_CAP, 'fr')} par logement. À confirmer avec le promoteur et le notaire.`,
    });
  }

  lineItems.push({
    label: "Droits d'enregistrement (6 %)",
    code: 'enregistrement',
    values: { minimum: MIN_REGISTRATION_FEE },
    amount: Math.round(registrationTax),
    rate: REGISTRATION_RATE,
    isPercentage: true,
    notes: `Minimum ${formatPrice(MIN_REGISTRATION_FEE, 'fr')}.`,
  });
  lineItems.push({
    label: 'Droit de transcription (1 %)',
    code: 'transcription',
    amount: Math.round(transcriptionTax),
    rate: TRANSCRIPTION_RATE,
    isPercentage: true,
  });

  // ── Bëllegen Akt : credit d'impot 45 000 € / acquereur (depuis le 16 juillet 2026), sans condition
  //    primo-accession ni d'age (cadre legal en vigueur).
  //    Multiplicateur 2 si famille / couple.
  let bellegenAkt = 0;
  if (isPrimary) {
    const multiplier = buyerProfile.isFamily ? 2 : 1;
    bellegenAkt = BELLEGEN_AKT_PER_BUYER * multiplier;
    // Le crédit ne peut excéder les droits dus.
    const dueDuties = registrationTax + transcriptionTax;
    bellegenAkt = Math.min(bellegenAkt, dueDuties);

    lineItems.push({
      code: multiplier === 2 ? 'bellegen_famille' : 'bellegen_seul',
      values: { credit: BELLEGEN_AKT_PER_BUYER },
      label: `Bëllegen Akt (crédit d'impôt sur les droits, ${multiplier === 2 ? 'couple/famille' : 'acquéreur seul'})`,
      amount: -Math.round(bellegenAkt),
      isPercentage: false,
      notes: `Crédit ${formatPrice(BELLEGEN_AKT_PER_BUYER, 'fr')}/acquéreur, sans condition primo-accédant ni d'âge. Résidence principale uniquement. Crédit plafonné aux droits dus. Sous réserve de la publication de la loi.`,
    });
  }

  // ── Frais notaire (0,8% à 1,2%, moyenne 1%)
  const notaryFees = price * NOTARY_AVG_RATE;
  lineItems.push({
    label: 'Frais de notaire (≈ 1 %)',
    code: 'notaire',
    amount: Math.round(notaryFees),
    rate: NOTARY_AVG_RATE,
    isPercentage: true,
    notes: 'Barème dégressif de 0,8 % à 1,2 % selon le montant (moyenne indicative : 1 %). À confirmer auprès du notaire.',
  });

  // ── Warning si non résident
  const warningCodes: string[] = [];
  if (!buyerProfile.isResident) {
    warningCodes.push('non_resident');
    warnings.push(
      "Non-résident : conditions de financement plus strictes au Luxembourg (LTV plafonné, taux majoré). Bëllegen Akt accessible uniquement si la résidence principale est établie au Luxembourg, sous réserve de la publication de la loi.",
    );
  }

  // ── Totaux
  const totalCost = lineItems.reduce((acc, li) => acc + li.amount, 0);
  const totalCostPercent = price > 0 ? (totalCost / price) * 100 : 0;

  return {
    countryCode: 'LU',
    countryName: 'Luxembourg',
    region: 'Luxembourg',
    totalCost: Math.round(totalCost),
    totalCostPercent: Math.round(totalCostPercent * 100) / 100,
    lineItems,
    warnings,
    warningCodes,
    sources: SOURCES,
    legalNotice: { ...DEFAULT_LEGAL_NOTICE },
  };
}
