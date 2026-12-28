// Audit du 28 dec. 2026, lot 7 : mesure d'audience et accord (J1, B14, F16).
// Navigateur simule, aucun reseau, aucun fichier de cles, donnees inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-consentement.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 600) : e}`);
  }
};

const stockage = new Map<string, string>();
const localStorage = { getItem: (k: string) => stockage.get(k) ?? null, setItem: (k: string, v: string) => void stockage.set(k, v) };
Object.assign(globalThis, {
  document: { cookie: "", referrer: "", documentElement: { lang: "fr" } },
  window: { localStorage, dispatchEvent: () => true, location: { hostname: "mapaproperty.lu", pathname: "/fr", search: "" } },
});

const store = await import("../lib/consent/store");
const charger = async () => ({ ...(await import("../lib/consent/mesure")), ...(await import("../lib/consent/avant-envoi")) });
const BIENS = "https://mapaproperty.lu/fr/biens";

await test("J1 : accord puis retrait, plus aucun envoi vers Vercel", async () => {
  const { avantEnvoi } = await charger();
  const page = { type: "pageview" as const, url: BIENS };
  store.acceptAll();
  assert.deepEqual(avantEnvoi(page), page);
  store.rejectAll();
  assert.equal(avantEnvoi(page), null);
  stockage.clear();
  assert.equal(avantEnvoi(page), null, "sans decision");
});
await test("J1 : page a jeton personnel, jamais d'envoi, meme avec l'accord", async () => {
  const { avantEnvoi } = await charger();
  store.acceptAll();
  for (const p of ["preferences-email/exemple", "garder-contact/exemple", "espace-vendeur/exemple"]) assert.equal(avantEnvoi({ type: "vital" as const, url: `https://mapaproperty.lu/fr/${p}` }), null, p);
});
await test("B14 : le texte libre et la ville saisis ne sortent jamais, les filtres connus restent", async () => {
  const { avantEnvoi, rechercheMesuree, adresseMesuree } = await charger();
  store.acceptAll();
  assert.equal(rechercheMesuree("?q=Client+Exemple+621+000+000&city=rue+Fictive"), "");
  assert.equal(rechercheMesuree("transaction=sale&types=apartment,house&budget_max=900000&city=Test&equip=jardin"), "?transaction=sale&types=apartment%2Chouse&budget_max=900000&equip=jardin");
  // Une valeur libre glissee dans un filtre connu est refusee aussi.
  assert.equal(rechercheMesuree("budget_max=exemple%40domaine-test.lu&types=Client+Exemple&transaction=exemple&country=exemple"), "");
  assert.equal(rechercheMesuree("utm_source=newsletter&utm_campaign=exemple%40domaine-test.lu"), "?utm_source=newsletter");
  assert.equal(adresseMesuree(`${BIENS}?q=Client+Exemple&near=1#bloc`), `${BIENS}?near=1`);
  assert.equal(adresseMesuree(""), "");
  assert.equal(avantEnvoi({ type: "pageview" as const, url: `${BIENS}?q=Client+Exemple` })?.url, BIENS);
});
await test("J1, B14 : les mesures passent toutes par ces deux regles", () => {
  const s = lire("components/consent/ConsentGatedAnalytics.tsx");
  assert.match(s, /<Analytics beforeSend=\{avantEnvoi\} \/>/);
  assert.match(s, /<SpeedInsights beforeSend=\{avantEnvoi\} \/>/);
  assert.match(s, /window\.location\.reload\(\)/);
  assert.ok(!/page_location: window\.location\.href|page_path = qs/.test(s));
  assert.match(lire("components/tracking/TrackPageView.tsx"), /search: rechercheMesuree\(/);
});
await test("le module lu par /api/track ne charge rien du navigateur", () => {
  assert.ok(!/^import /m.test(lire("lib/consent/mesure.ts")), "mesure.ts importe un module");
  assert.ok(!/["']use client["']/.test(lire("lib/consent/mesure.ts") + lire("lib/consent/pages-a-jeton.ts")));
  assert.ok(!/consent\/(?:store|avant-envoi)|tracking\/track"/.test(lire("app/api/track/route.ts") + lire("lib/tracking/nettoyer.ts") + lire("lib/tracking/vue-bien.ts")));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
