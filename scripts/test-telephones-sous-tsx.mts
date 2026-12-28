// Outil d'essai (28 dec. 2026) : un vrai numero de telephone, bien ecrit, doit
// etre accepte pendant les essais comme sur le site. Avant, tsx donnait a
// libphonenumber-js des donnees vides et TOUT numero etait refuse : aucun
// controle ne pouvait poster un telephone a travers une route.
// Cause et correction : scripts/test-helpers/json-exact.mjs.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-telephones-sous-tsx.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { lignesTarifs } from "./test-helpers/tarifs";

for (const k of ["TURNSTILE_SECRET_KEY", "SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ reglages_prix: lignesTarifs(), estimation_requests: [], estimation_avis: [], email_log: [], form_events: [], email_preferences: [] });
const { validatePhone } = await import("../lib/validators/contact");
const { POST } = await import("../app/api/estimate/route");
const { ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");

const vrai = { ...console };
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  for (const n of ["info", "warn", "error"] as const) console[n] = () => {};
  try { await fn(); ok++; vrai.log(`PASS ${nom}`); } catch (e) { ko++; vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`); }
  Object.assign(console, vrai);
};

// Numeros inventes, de la bonne longueur pour leur pays.
const BONS: [string, string][] = [["+352 621 000 001", "+352"], ["621 000 001", "LU"], ["+33 6 00 00 00 01", "FR"], ["+49 1512 0000001", "DE"], ["+32 470 00 00 01", "BE"]];
const MAUVAIS: [string, string, string][] = [["+352 1", "+352", "phone_invalid_country"], ["+33 6 00 00", "FR", "phone_invalid_country"], ["", "LU", "phone_required"], ["621 000 001", "", "phone_country_missing"]];

await test("un numero bien forme est accepte, un numero trop court est refuse pour cette raison", () => {
  for (const [n, pays] of BONS) assert.deepEqual(validatePhone(n, pays), { valid: true }, n);
  for (const [n, pays, erreur] of MAUVAIS) assert.deepEqual(validatePhone(n, pays), { valid: false, error: erreur }, n);
});

const poster = async (contactPhone: string) => {
  db.tables.estimation_requests = [];
  const r = await POST(new Request("http://local.test/api/estimate", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.9" },
    body: JSON.stringify({
      type: "appartement", state: "good", country: "LU", commune: "Steinfort", locality: "Steinfort", livingSurface: 85, condition: "good", energy: "D",
      bedrooms: 2, floorType: "middle", adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un",
      contactEmail: "exemple1@domaine-test.lu", contactPhone, contactPhoneCountry: "+352", rgpdConsent: true, locale: "fr", replyLang: "fr", delaiVente: "valeur_seule", visiteDemandee: false,
    }),
  }));
  return { statut: r.status, json: (await r.json()) as Record<string, unknown>, lignes: db.tables.estimation_requests };
};

await test("route d'estimation : le telephone du client est enregistre, chiffre, et se relit tel quel", async () => {
  const r = await poster("+352 621 000 001");
  assert.deepEqual([r.statut, r.lignes.length], [200, 1], JSON.stringify(r.json));
  assert.match(String(r.lignes[0].contact_phone), /^f1:/);
  assert.equal((ouvrirFormulaire("estimation_requests", r.lignes[0]) as Record<string, unknown>).contact_phone, "+352 621 000 001");
});

await test("route d'estimation : un numero impossible est refuse, rien n'est enregistre", async () => {
  const r = await poster("+352 1");
  assert.deepEqual([r.statut, r.json.field, r.json.reason, r.lignes.length], [400, "contactPhone", "phone_invalid_country", 0]);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
