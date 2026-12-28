// Etape 0, phase 1 (dec. 2026) : les e-mails en panne ne passent plus
// inapercus. Sans reseau exterieur : faux serveur SMTP local qui repond
// EAUTH, fausse base en memoire.
// Lancement : node --import tsx scripts/test-etape0-emails.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { startFakeSmtp } from "./test-helpers/fake-smtp";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const { detectEmailOutage, outageWindows, outageReasonKey, lastBackupSuccess, backupTooOld } = await import("../lib/email/outage");
const H = 3_600_000;
const now = new Date("2026-12-06T12:00:00Z");
const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * H).toISOString();

await test("2 echecs consecutifs : panne", () => {
  const o = detectEmailOutage([{ created_at: at(1), success: false, failure_reason: "EAUTH" }, { created_at: at(2), success: false, failure_reason: "EAUTH" }, { created_at: at(3), success: true, failure_reason: null }], now);
  assert.equal(o.active, true);
  assert.equal(o.since, at(2));
  assert.equal(o.failures, 2);
  assert.equal(o.reason, "EAUTH");
});
await test("1 echec recent : pas encore de panne", () => {
  const o = detectEmailOutage([{ created_at: at(1), success: false, failure_reason: "EAUTH" }, { created_at: at(5), success: true, failure_reason: null }], now);
  assert.equal(o.active, false);
});
await test("1 echec depuis plus de 24 h sans succes : panne", () => {
  const o = detectEmailOutage([{ created_at: at(25), success: false, failure_reason: "ETIMEDOUT" }], now);
  assert.equal(o.active, true);
});
await test("un envoi reussi met fin a la panne", () => {
  const o = detectEmailOutage([{ created_at: at(0.5), success: true, failure_reason: null, source: "production" }, { created_at: at(1), success: false, failure_reason: "EAUTH" }, { created_at: at(2), success: false, failure_reason: "EAUTH" }], now);
  assert.equal(o.active, false);
});
await test("periodes de panne : fermee par le premier succes", () => {
  const w = outageWindows([
    { created_at: at(300), success: false, failure_reason: "EAUTH" },
    { created_at: at(299), success: false, failure_reason: "EAUTH" },
    { created_at: at(200), success: true, failure_reason: null },
    { created_at: at(10), success: false, failure_reason: "EAUTH" },
    { created_at: at(9), success: false, failure_reason: "EAUTH" },
  ], now);
  assert.deepEqual(w, [{ from: at(300), to: at(200) }, { from: at(10), to: null }]);
});
await test("EAUTH traduit en phrase claire (FR)", () => {
  assert.equal(outageReasonKey("EAUTH"), "reason_eauth");
  const fr = JSON.parse(read("messages/fr.json")).admin_email_outage;
  assert.equal(fr.reason_eauth, "le serveur mail refuse le mot de passe de la boîte d'envoi, il faut le mettre à jour dans IONOS puis dans Vercel.");
  assert.match(fr.banner, /^Les e-mails du site ne partent plus depuis le \{date\}\. Motif : \{reason\}/);
  for (const code of ["ETIMEDOUT", "ECONNECTION", "EDNS", "ETLS", "EENVELOPE", "EMESSAGE", "smtp_not_configured", "rate_limit_exceeded", "smtp_421", "xyz"]) {
    assert.ok(fr[outageReasonKey(code)], `explication manquante pour ${code}`);
  }
});
await test("sauvegarde : la derniere de la nuit, pas les manuelles ; alerte au-dela de 36 h", () => {
  const last = lastBackupSuccess([{ created_at: at(2), ok: true, detail: "manuelle : ok" }, { created_at: at(20), ok: true, detail: "ok taille=1" }, { created_at: at(1), ok: false, detail: "echec" }]);
  assert.equal(last, at(20));
  assert.equal(backupTooOld(at(20), now), false);
  assert.equal(backupTooOld(at(37), now), true);
  assert.equal(backupTooOld(null, now), true);
});

// ------------------------------------------- integration : faux SMTP EAUTH
const smtp = await startFakeSmtp("eauth");
process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = String(smtp.port);
process.env.SMTP_USER = "faux-compte";
process.env.SMTP_PASSWORD = "faux-mot-de-passe";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"; // certificat jetable du faux serveur
delete process.env.TURNSTILE_SECRET_KEY;
process.env.VERCEL_ENV = "production"; // envois notes comme ceux du site en ligne
const db = installFakeSupabase({ email_log: [], leads: [], form_events: [] });

const { POST } = await import("../app/api/contact/route");
const { loadEmailOutage } = await import("../lib/email/outage-store");
const { supabaseService } = await import("../lib/supabase-service");

const submit = async (i: number) =>
  POST(new Request("http://localhost/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${i}` },
    body: JSON.stringify({ name: `Testeur Fictif${i}`, email: `faux.${i}@test.invalid`, message: "Message de test invente", lang: "fr", rgpd_consent: true }),
  }));

await test("faux SMTP EAUTH : le lead est enregistre et la reponse reste 200", async () => {
  const res = await submit(1);
  assert.equal(res.status, 200);
  assert.equal(db.tables.leads.length, 1);
  assert.ok(smtp.authAttempts >= 2, "le faux serveur a bien ete sollicite");
});
await test("faux SMTP EAUTH : chaque echec est note EAUTH dans le journal, sans adresse en clair", () => {
  const rows = db.tables.email_log;
  assert.ok(rows.length >= 2);
  assert.ok(rows.every((r) => r.success === false && r.failure_reason === "EAUTH"));
  assert.ok(rows.every((r) => !String(r.recipient_masked).includes("faux.1@")));
});
await test("le bandeau apparait (panne detectee) et le compteur se remplit", async () => {
  await submit(2);
  const state = await loadEmailOutage(new Date(Date.now() + 1000), supabaseService());
  assert.equal(state.outage.active, true);
  assert.equal(state.outage.reason, "EAUTH");
  assert.equal(state.requests.length, 2);
  assert.ok(state.requests.every((r) => r.kind === "lead" && r.href.startsWith("/admin/leads/")));
});
await test("apres 'j'ai traite', le compteur repart de zero", async () => {
  db.tables.admin_alerts = [{ key: "email_outage", acknowledged_at: new Date(Date.now() + 500).toISOString() }];
  const state = await loadEmailOutage(new Date(Date.now() + 1000), supabaseService());
  assert.equal(state.outage.active, true, "le bandeau reste tant que les e-mails ne partent pas");
  assert.equal(state.requests.length, 0);
});
await test("aucun appel reseau exterieur", () => {
  assert.deepEqual(db.blocked, []);
});
await test("admin : bandeau et compteur en tete de l'accueil, bouton de test sur l'accueil et Sante", () => {
  const home = read("app/admin/page.tsx");
  assert.ok(home.indexOf("<EmailOutageBanner") < home.indexOf("<ClaudeAlerts"));
  assert.ok(home.includes("<OutageRequestsCounter") && home.includes("<TestEmailButton"));
  const sante = read("app/admin/sante/page.tsx");
  assert.ok(sante.includes("<EmailOutageBanner") && sante.includes("<BackupFreshness") && sante.includes("<TestEmailButton"));
  const actions = read("app/admin/email-actions.ts");
  assert.ok(actions.includes("assertAdminAction()"));
});
await smtp.close();

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
