// Audit du 28 dec. 2026, lot 7 : simulateurs (J22, J23, J24, J30, J36, J46, J68).
// Rendu serveur des composants, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-simulateurs.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./test-helpers/fake-next";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
type Textes = { [cle: string]: string | Textes };
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Textes>>;
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const rendre = (n: ReactNode, l: Langue) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: msgs[l] as never, timeZone: "Europe/Luxembourg" } as never, n));
const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
const etatDeReact = react.useState;
const avecEtat = (remplacer: (x: unknown) => unknown, fn: () => string) => {
  react.useState = (x) => etatDeReact(remplacer(x));
  try {
    return fn();
  } finally {
    react.useState = etatDeReact;
  }
};
const { AcquisitionSimulator } = await import("../components/property/AcquisitionSimulator");
const { computeAcquisitionCost } = await import("../lib/acquisition/country-rules");
const FRANCAIS = /Frais |Droits? d|Note importante|Crédit |acquéreur|Barème|Apport |Résidence|Non-résident|honoraires|Minimum\s[\d ]+€\./;
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

/** Toutes les lignes et toutes les alertes affichees : neuf, non-resident, apport faible, en famille. */
const complet = (l: Langue) =>
  avecEtat(
    (x) => (x === "old" ? "new" : x === true ? false : x === 20 ? 10 : x),
    () => rendre(createElement(AcquisitionSimulator, { price: 500_000, country: "LU" }), l),
  );

await test("J22 : la page Financement lit ses textes dans la langue de la page", () => {
  const s = lire("app/[locale]/services/simulateurs/financement/page.tsx");
  for (const cle of ["eyebrow", "title", "intro"]) {
    assert.match(s, new RegExp(`t\\("${cle}"\\)`), cle);
    const v = LANGUES.map((l) => msgs[l].financing_simulator[cle] as string);
    assert.ok(v.every((x) => typeof x === "string" && x.length > 5) && new Set(v).size === 3, cle);
  }
  assert.ok(!/Votre acquisition|Simulateur de financement|selon le pays/.test(s));
});
await test("J23 : lignes, notes et alertes du plan de financement dans la langue de la page", () => {
  for (const l of ["en", "de"] as const) {
    const h = complet(l);
    const p = msgs[l].acquisition_simulator.postes as Textes;
    assert.ok(p, `${l} : textes des postes absents`);
    assert.ok(!FRANCAIS.test(h), `${l} : ${FRANCAIS.exec(h)?.[0]}`);
    assert.ok(h.includes((p.note_importante as Textes).label as string), l);
  }
  assert.ok(complet("fr").includes("Note importante"));
});
await test("J23 : chaque ligne porte un code connu des trois langues, les montants ne changent pas", () => {
  const r = computeAcquisitionCost({
    countryCode: "LU", city: "", price: 500_000, propertyType: "new", usage: "primary",
    buyerProfile: { isResident: false, isFirstTimeBuyer: false }, downPaymentPercent: 10,
  });
  assert.deepEqual(r.lineItems.map((x) => x.amount), [0, 30_000, 5_000, -35_000, 5_000, 0]);
  assert.equal(r.totalCost, 5_000);
  for (const x of r.lineItems) {
    assert.ok(x.code, x.label);
    for (const l of LANGUES) assert.ok((msgs[l].acquisition_simulator.postes as Textes)[x.code!], `${l} ${x.code}`);
  }
  assert.deepEqual(r.warningCodes, ["non_resident", "apport_faible"]);
  for (const c of r.warningCodes!) for (const l of LANGUES) assert.ok((msgs[l].acquisition_simulator.alertes as Textes)[c], `${l} ${c}`);
});
await test("J24 : aucun texte en cuivre clair fixe (illisible le jour)", () => {
  assert.ok(!/style="color:#e0af6e/i.test(complet("fr")));
  assert.ok(!/style=\{\{ color:/.test(lire("components/property/AcquisitionSimulator.tsx")));
});
await test("J36 : aucun emoji dans les simulateurs", () => {
  for (const l of LANGUES) assert.ok(!EMOJI.test(complet(l)), l);
  for (const f of ["components/property/AcquisitionSimulator.tsx", "components/simulators/SimulatorTabs.tsx"]) assert.ok(!EMOJI.test(lire(f)), f);
});
await test("J30 : le simulateur d'emprunt n'envoie ni revenus, ni charges, ni apport, ni capacite", () => {
  const appel = /track\("emprunt_simulate"[\s\S]*?\);/.exec(lire("components/simulators/BorrowingCapacitySimulator.tsx"))?.[0];
  assert.ok(appel, "la mesure existe toujours");
  assert.ok(!/income|charges|down_payment|capacity|debt_ratio|rate_pct/.test(appel), appel);
});
await test("J17, J46, J67, J68 : une seule source par chiffre, textes affiches d'accord avec elle", async () => {
  const c = await import("../lib/chiffres-simulateurs").catch(() => null);
  assert.ok(c, "lib/chiffres-simulateurs.ts absent");
  const pct = (x: number) => String(Math.round(x * 100));
  for (const f of ["components/property/AcquisitionSimulator.tsx", "components/simulators/SimulatorTabs.tsx", "components/simulators/BorrowingCapacitySimulator.tsx", "components/simulators/FinancingSimulator.tsx"])
    assert.ok(!/\b0\.35\b|\b0\.4\b|\b0\.33\b|\b1\.07\b|> 35\b/.test(lire(f)), f);
  for (const l of LANGUES) {
    const m = msgs[l];
    for (const [t, attendu] of [
      [m.simulators.monthly_max, c.ENDETTEMENT_USUEL],
      [m.simulators.limit_35pct, c.ENDETTEMENT_USUEL],
      [m.estimate_form.monthly_max, c.ENDETTEMENT_USUEL],
      [m.acquisition_simulator.income_required, c.ENDETTEMENT_USUEL],
      [m.borrowing_capacity.intro, c.ENDETTEMENT_LIMITE_HAUTE],
      [m.borrowing_capacity.debt_high, c.ENDETTEMENT_LIMITE_HAUTE],
      [m.estimate_form.notary_fees, c.FRAIS_ACQUISITION_CAPACITE],
    ] as const) assert.match(String(t), new RegExp(`(?<!\\d)${pct(attendu)}\\s?%`), `${l} : ${t}`);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
