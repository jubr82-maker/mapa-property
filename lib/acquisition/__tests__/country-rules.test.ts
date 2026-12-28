// Contrôle du moteur de coûts d'acquisition (sans outil de test à installer).
// Lancement : pnpm test:acquisition
//   (node --import tsx lib/acquisition/__tests__/country-rules.test.ts)
//
// Les neuf pays doivent être vraiment calculés : aucun « non couvert » n'est
// toléré. Le seul refus permis est la Suisse pour un non-résident.

import assert from 'node:assert/strict';
import { computeAcquisitionCost } from '../country-rules';
import type { AcquisitionInput } from '../types';

const PAYS = ['LU', 'FR', 'BE', 'DE', 'MC', 'CH', 'IT', 'ES', 'PT'] as const;

const base: Omit<AcquisitionInput, 'countryCode'> = {
  city: 'Luxembourg',
  price: 500_000,
  propertyType: 'old',
  usage: 'primary',
  buyerProfile: { isResident: true, isFirstTimeBuyer: true, isEUCitizen: true },
  downPaymentPercent: 20,
};

let reussis = 0;
let echecs = 0;
function essai(nom: string, corps: () => void) {
  try {
    corps();
    reussis++;
    console.log(`PASS  ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL  ${nom}\n      ${(e as Error).message}`);
  }
}

// Aucun numéro ni adresse, quels qu'ils soient, dans le message public.
function sansCoordonnees(message: string) {
  assert.doesNotMatch(message, /@/);
  assert.doesNotMatch(message, /\+?\d(?:[\s./-]?\d){5,}/);
}

for (const pays of PAYS) {
  essai(`${pays} : un vrai résultat, complet et cohérent`, () => {
    const r = computeAcquisitionCost({ ...base, countryCode: pays });
    assert.notEqual(r.notCovered, true);
    assert.equal(r.countryCode, pays);
    assert.ok(r.countryName.length > 2);
    assert.match(r.legalNotice.shortDisclaimer, /indicative/);
    assert.match(r.legalNotice.shortDisclaimer, /non contractuelle/);
    assert.ok(Number.isFinite(r.totalCost) && r.totalCost > 0);
    assert.ok(r.totalCost < base.price / 2, 'moins de la moitié du prix');
    const somme = r.lineItems.reduce((t, l) => t + l.amount, 0);
    assert.ok(Math.abs(somme - r.totalCost) <= r.lineItems.length, `lignes ${somme}, total ${r.totalCost}`);
    assert.ok(Math.abs(r.totalCostPercent - (r.totalCost / base.price) * 100) < 0.02);
  });

  essai(`${pays} : note importante, une seule fois, à zéro euro`, () => {
    const r = computeAcquisitionCost({ ...base, countryCode: pays });
    const notes = r.lineItems.filter((l) => l.label === 'Note importante');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].amount, 0);
    assert.equal(notes[0].code, 'note_importante');
  });

  essai(`${pays} : au moins une source, en https et datée`, () => {
    const r = computeAcquisitionCost({ ...base, countryCode: pays });
    assert.ok(r.sources.length > 0);
    for (const s of r.sources) {
      assert.match(s.url, /^https:\/\//);
      assert.match(s.verifiedDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(!Number.isNaN(Date.parse(s.verifiedDate)));
    }
  });
}

essai('pays non couvert : refus, message public sans coordonnée', () => {
  const r = computeAcquisitionCost({ ...base, countryCode: 'US' });
  assert.equal(r.notCovered, true);
  assert.equal(r.totalCost, 0);
  assert.match(r.contactMessage ?? '', /MAPA Property/);
  assert.match(r.contactMessage ?? '', /partenaires locaux/);
  sansCoordonnees(r.contactMessage ?? '');
});

essai('apport : avertissement sous 20 %, pas à 20 %', () => {
  const avec = (downPaymentPercent: number) =>
    computeAcquisitionCost({ ...base, countryCode: 'LU', downPaymentPercent });
  for (const bas of [0, 19]) {
    assert.ok(avec(bas).warnings.some((w) => w.includes('Apport inférieur à 20')));
    assert.ok(avec(bas).warningCodes?.includes('apport_faible'));
  }
  assert.ok(!avec(20).warnings.some((w) => w.includes('Apport inférieur à 20')));
  assert.ok(!avec(20).warningCodes?.includes('apport_faible'));
});

essai('Luxembourg : 6 %, 1 %, crédit limité aux droits, notaire 1 %', () => {
  const r = computeAcquisitionCost({ ...base, countryCode: 'LU' });
  const montant = (code: string) => r.lineItems.find((l) => l.code === code)?.amount;
  assert.equal(montant('enregistrement'), 30_000);
  assert.equal(montant('transcription'), 5_000);
  assert.equal(montant('bellegen_seul'), -35_000);
  assert.equal(montant('notaire'), 5_000);
  assert.equal(r.totalCost, 5_000);
});

essai('Suisse, non-résident : refus, avec la raison (Lex Koller)', () => {
  const r = computeAcquisitionCost({
    ...base,
    countryCode: 'CH',
    buyerProfile: { isResident: false, isFirstTimeBuyer: false, isEUCitizen: true },
  });
  assert.equal(r.notCovered, true);
  assert.match(r.contactMessage ?? '', /Lex Koller/);
  sansCoordonnees(r.contactMessage ?? '');
});

essai('Munich : taux de la Bavière, 3,5 %', () => {
  const r = computeAcquisitionCost({ ...base, countryCode: 'DE', city: 'München' });
  assert.equal(r.region, 'Bayern');
  const impot = r.lineItems.find((l) => l.label.toLowerCase().includes('grunderwerb'));
  assert.equal(impot?.amount, 17_500);
});

essai('Barcelone, 1 000 000 euros : tranches de la Catalogne au centime', () => {
  const r = computeAcquisitionCost({ ...base, countryCode: 'ES', city: 'Barcelona', price: 1_000_000 });
  assert.equal(r.region, 'Cataluña');
  // 600 000 à 10 %, 300 000 à 11 %, 100 000 à 12 %, puis 1 % de frais.
  assert.equal(r.totalCost, 60_000 + 33_000 + 12_000 + 10_000);
});

essai('mention légale : adresse de la page', () => {
  const r = computeAcquisitionCost({ ...base, countryCode: 'LU' });
  assert.equal(r.legalNotice.fullLegalUrl, '/mentions-acquisition');
});

console.log(`\n${reussis} réussis, ${echecs} échoués`);
if (echecs > 0) process.exit(1);
