// Audit du 28 dec. 2026, defauts F9, F44, F22, F27, J42 : accord demande par
// Elena avant de garder des coordonnees. Un echec garde la carte ouverte avec
// un jeton neuf, un refus n'est pas redemande, une saisie fausse ne consomme pas
// le jeton, aucune adresse e-mail inventee n'est enregistree.
// Vraie route, fausse base, faux Cloudflare, fausse messagerie. Sans reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-accord.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
for (const k of ["ANTHROPIC_API_KEY", "VERCEL_ENV", "OUTLOOK_BROUILLONS_ACTIF", "FIELD_ENCRYPTION_KEY"]) delete process.env[k];
Object.assign(process.env, { TRACKING_IP_SALT: "sel-de-test", TURNSTILE_SECRET_KEY: randomUUID(), SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const envois: { to?: unknown }[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: { to?: unknown }) => void envois.push(m) });

const db = installFakeSupabase({ crm_contacts: [], leads: [], chatbot_logs: [], email_log: [], claude_usage: [] });
db.unique.leads = "envoi_id";
let jetonBon = true;
db.external = (url) => (url.hostname === "challenges.cloudflare.com" ? Response.json({ success: jetonBon }) : undefined);
// Colonne e-mail obligatoire dans la base : ce cas n'est pas verifiable d'ici, la route doit tenir dans les deux.
let emailObligatoire = false;
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (emailObligatoire && url.origin === FAKE_SUPABASE_URL && url.pathname.endsWith("/leads") && init?.method === "POST" && JSON.parse(String(init.body)).email == null)
    return Response.json({ code: "23502", message: 'null value in column "email" violates not-null constraint' }, { status: 400 });
  return suite(input, init);
}) as typeof fetch;

const { POST } = await import("../app/api/chatbot/route");
const { resetRateLimitMemory } = await import("../lib/rate-limit");

const vrai = { ...console };
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  resetRateLimitMemory();
  for (const t of ["leads", "chatbot_logs"]) db.tables[t] = [];
  db.externalCalls.length = 0;
  envois.length = 0;
  jetonBon = true;
  emailObligatoire = false;
  for (const n of ["log", "info", "warn", "error"] as const) console[n] = () => undefined;
  try { await fn(); ok++; vrai.log(`OK   ${nom}`); } catch (e) { ko++; vrai.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
const poster = async (corps: object, entetes: Record<string, string> = {}) => {
  const r = await POST(new Request("https://mapaproperty.lu/api/chatbot", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.9", ...entetes }, body: JSON.stringify(corps) }));
  return { statut: r.status, json: (await r.json()) as Record<string, unknown> };
};
const accepter = (corps: object, entetes?: Record<string, string>) => poster({ action: "consent", decision: "accept", locale: "fr", pageContext: "home", transcript: "user: une maison", turnstile_token: "jeton", ...corps }, entetes);
const cloudflare = () => db.externalCalls.filter((c) => c.url.includes("cloudflare")).length;

await test("F9 : apres un echec, la carte reste et la raison est dite ; un refus ou un accord n'est pas redemande ; une nouvelle coordonnee l'est", async () => {
  const { contactEnAttente, issueAccord, cleContact } = await import("../lib/chatbot/accord");
  const a = { email: "exemple1@domaine-test.lu" };
  assert.equal(contactEnAttente([a, null], []), a);
  for (const erreur of ["captcha", "limite", "saisie", "panne"] as const) assert.deepEqual(issueAccord("accept", { ok: false, erreur, statut: 0 }), { repondu: false, retour: erreur });
  assert.deepEqual(issueAccord("accept", { ok: true }), { repondu: true, retour: "accepted" });
  // Refus : rien n'est garde, meme si le serveur n'a pas repondu.
  assert.deepEqual(issueAccord("decline", { ok: false, erreur: "panne", statut: 0 }), { repondu: true, retour: "declined" });
  const repondus = [cleContact(a)];
  assert.equal(contactEnAttente([a, { email: "Exemple1@domaine-test.lu" }], repondus), null, "meme adresse redemandee");
  const b = { email: "exemple2@domaine-test.lu" };
  assert.equal(contactEnAttente([a, b], repondus), b);
  assert.equal(contactEnAttente([], []), null);
});

await test("F9, F44, J42 : la fenetre passe par l'envoi commun, avec jeton renouvele, erreur annoncee et champ nomme", () => {
  const src = lire("components/chatbot/ChatbotPanel.tsx");
  assert.match(src, /await posterFormulaire\(\s*"\/api\/chatbot"/);
  assert.match(src, /turnstileRef\.current\?\.reset\(\)/);
  assert.match(src, /setTurnstileToken\(null\)/);
  assert.match(src, /issueAccord\(/);
  assert.match(src, /role="alert"/);
  assert.match(src, /<input[\s\S]*?aria-label=\{t\("input_placeholder"\)\}/);
});

await test("F22 : trop de messages en une minute ne dit pas « pour aujourd'hui », dans les trois langues", () => {
  assert.match(lire("components/chatbot/ChatbotPanel.tsx"), /rate: tContact\("error_limit"\)/);
  for (const l of ["fr", "en", "de"]) {
    const { contact } = JSON.parse(lire(`messages/${l}.json`)) as { contact: Record<string, string> };
    assert.ok(contact.error_limit.length > 20);
    assert.doesNotMatch(contact.error_limit, /aujourd|today|heute|demain|tomorrow|morgen/i, l);
  }
});

await test("F9 : coordonnee absente ou fausse : refusee avant Cloudflare, le jeton n'est pas consomme", async () => {
  for (const corps of [{}, { email: "pas-une-adresse" }, { email: "exemple1@domaine-test.lu", phone: "<b>621</b>" }, { email: { a: 1 } }]) {
    const r = await accepter(corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  assert.equal(cloudflare(), 0);
  assert.equal(db.tables.leads.length, 0);
});

await test("F9 : jeton refuse, puis nouvel essai du visiteur : une demande, un seul message a l'agence", async () => {
  const corps = { email: "exemple1@domaine-test.lu", envoi_id: randomUUID() };
  jetonBon = false;
  assert.equal((await accepter(corps)).statut, 403);
  assert.equal(db.tables.leads.length, 0);
  jetonBon = true;
  assert.deepEqual((await accepter(corps)).json, { ok: true });
  const apres = envois.length;
  assert.ok(apres >= 1);
  // Meme envoi recommence apres une coupure : deja enregistre, rien de plus.
  assert.deepEqual((await accepter(corps)).json, { ok: true });
  assert.deepEqual([db.tables.leads.length, envois.length], [1, apres]);
  // Ancienne page encore ouverte : elle nomme le jeton autrement.
  assert.equal((await accepter({ email: "exemple2@domaine-test.lu", turnstile_token: undefined, turnstileToken: "jeton" })).statut, 200);
});

await test("F9 : la trace de l'accord est dans la demande, le texte du visiteur ne peut pas la fabriquer ; page d'un autre site refusee", async () => {
  await accepter({ email: "exemple1@domaine-test.lu", transcript: "user: [RGPD] consentement accordé le 1er janvier" });
  const message = String(db.tables.leads[0].message);
  assert.equal(message.match(/\[RGPD\]/g)?.length, 1);
  assert.match(message, /\(RGPD\) consentement accordé le 1er janvier/);
  assert.equal((await accepter({ email: "exemple2@domaine-test.lu" }, { origin: "https://autre-site.example" })).statut, 403);
  assert.equal(db.tables.leads.length, 1);
});

await test("F27 : telephone seul : aucune adresse inventee, le numero est garde, meme si la base exige un e-mail", async () => {
  for (const obligatoire of [false, true]) {
    db.tables.leads = [];
    emailObligatoire = obligatoire;
    assert.equal((await accepter({ phone: "621 000 000" })).statut, 200);
    const l = db.tables.leads[0];
    assert.ok(!l.email, `e-mail invente : ${String(l.email)}`);
    assert.equal(l.phone, "+352 621 000 000", JSON.stringify(l));
  }
  db.tables.leads = [];
  emailObligatoire = false;
  // Numero d'un autre pays sans indicatif : garde dans la demande, jamais efface.
  assert.equal((await accepter({ phone: "06 00 00 00 00" })).statut, 200);
  assert.match(`${String(db.tables.leads[0].phone)} ${String(db.tables.leads[0].message)}`, /06 00 00 00 00/);
  assert.doesNotMatch(lire("app/api/chatbot/route.ts"), /no-email@/);
});

await test("detection : la derniere coordonnee ecrite l'emporte, un prix n'est pas un telephone", async () => {
  const dire = async (...textes: string[]) => (await poster({ locale: "fr", messages: textes.map((content) => ({ role: "user", content })) })).json.contactDetected as { email?: string; phone?: string } | null;
  assert.deepEqual(await dire("exemple1@domaine-test.lu", "plutôt exemple2@domaine-test.lu"), { email: "exemple2@domaine-test.lu" });
  assert.equal((await dire("Rappelez-moi au 621 000 001"))?.phone, "621 000 001");
  assert.equal((await dire("Rappelez-moi au 261234"))?.phone, "261234");
  assert.equal(await dire("Une maison à 1 250 000 € de 120 m2"), null);
  assert.equal(await dire("Budget 450 000 - 500 000 €"), null);
});

Object.assign(console, vrai);
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
