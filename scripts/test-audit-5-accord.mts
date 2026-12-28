// A38 : un accord inconnu n'est pas un accord. L'avis de valeur et le rapport
// de visite ne partent que si l'accord du client est garde (colonne, ou copie
// dans `inputs` quand la colonne manque).
// En memoire : fausse session, fausse base, faux SMTP. Personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-accord.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "IONOS_IMAP_HOST", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const ID = "00000000-0000-4000-8000-0000000000e1";
const db = installFakeSupabase({ estimation_requests: [], estimation_avis: [], estimation_envois: [], email_log: [], email_preferences: [], crm_contacts: [], crm_historique: [], reglages_prix: [], prix_officiels_imports: [], prix_officiels_lignes: [], properties: [] });
db.unique.estimation_avis = "estimation_id";
const envois: unknown[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: unknown) => void envois.push(m) });

const S = await import("../app/admin/estimations/avis-actions");
const V = await import("../app/admin/estimations/visite-actions");
const A = await import("../lib/estimation/avis");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr", delaiVente: "3_mois" };
const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const change = { prix: avis.prix, ajustement: 0, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 1), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr" };
const depart = (consent: boolean | null, plus: Record<string, unknown> = {}) => {
  as("admin");
  envois.length = 0;
  db.tables.estimation_avis = [];
  db.tables.estimation_envois = [];
  db.tables.estimation_requests = [{ id: ID, created_at: "2027-01-06T10:00:00Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent, locale: "fr", inputs: { ...bien, ...plus }, client_output: {}, internal_output: null, status: "new" }];
};
const erreur = (r: { ok: boolean; erreur?: string }) => r.erreur ?? "ok";
/** Sans fichier joint : « fichier » veut dire que le controle de l'accord est passe. */
const rapport = async () => erreur(await V.envoyerRapportAction(ID, new FormData()));

await test("accord inconnu : ni avis, ni brouillon, ni rapport", async () => {
  depart(null);
  assert.equal(erreur(await S.envoyerAvisAction(ID, change)), "sans_accord");
  assert.equal(erreur(await S.brouillonAvisAction(ID, change)), "sans_accord");
  assert.equal(await rapport(), "sans_accord");
  assert.equal(envois.length, 0);
});
await test("refus ecrit : la copie dans inputs ne le contredit jamais", async () => {
  depart(false, { rgpdConsent: true, manual_admin: true });
  assert.equal(erreur(await S.envoyerAvisAction(ID, change)), "sans_accord");
  assert.equal(await rapport(), "sans_accord");
  assert.equal(envois.length, 0);
});
await test("accord garde dans inputs (colonne absente) : l'avis part", async () => {
  depart(null, { rgpdConsent: true });
  assert.equal(await rapport(), "fichier");
  assert.equal(erreur(await S.envoyerAvisAction(ID, change)), "ok");
  assert.equal(envois.length, 1);
});
await test("demande saisie par Julien dans l'admin : comme avant, l'avis part", async () => {
  depart(null, { manual_admin: true });
  assert.equal(await rapport(), "fichier");
  assert.equal(erreur(await S.envoyerAvisAction(ID, change)), "ok");
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
