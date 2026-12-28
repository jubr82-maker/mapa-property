// Audit du 28 dec. 2026, lot 7 : chaque appel a Google a un delai maximum (I106).
// Cle fabriquee ici, faux Google, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-google.mts
import { strict as assert } from "node:assert";
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
process.env.GOOGLE_SERVICE_ACCOUNT_KEY = JSON.stringify({ client_email: "exemple1@exemple.invalid", private_key: privateKey });
process.env.GA4_PROPERTY_ID = "123";

const appels: { hote: string; delai: boolean }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  appels.push({ hote: `${url.hostname}${url.pathname}`, delai: init?.signal instanceof AbortSignal });
  return new Response(JSON.stringify(url.hostname === "oauth2.googleapis.com" ? { access_token: "jeton-essai", expires_in: 3600 } : {}), { status: 200 });
}) as typeof fetch;

const { loadGa4Overview } = await import("../lib/google/ga4");
const { fetchQueries, fetchSitemaps, inspectUrl } = await import("../lib/google/search-console");

let ko = 0;
const test = async (nom: string, attendus: number, fn: () => Promise<unknown>) => {
  appels.length = 0;
  try {
    await fn();
    assert.equal(appels.length, attendus, `${appels.length} appels`);
    const sans = appels.filter((a) => !a.delai).map((a) => a.hote);
    assert.deepEqual(sans, [], `sans delai : ${[...new Set(sans)].join(", ")}`);
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : e}`);
  }
};

await test("mesure d'audience : jeton et sept rapports", 8, async () => assert.equal((await loadGa4Overview()).status, "ok"));
await test("requetes Search Console : jeton et liste", 2, () => fetchQueries("2026-12-01", "2026-12-02"));
await test("plans du site connus de Google", 1, fetchSitemaps);
await test("inspection d'une adresse", 1, () => inspectUrl("https://mapaproperty.lu/fr"));

process.exit(ko ? 1 : 0);
