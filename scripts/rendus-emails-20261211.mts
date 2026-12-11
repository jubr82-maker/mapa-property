// Etape 11 (dec. 2026) : rendus fictifs des e-mails clients, produits par le
// vrai code avec des donnees inventees seulement. Aucun reseau, aucun SMTP
// (fausse base en memoire pour le lien de preferences).
// Lancement : node --import tsx scripts/rendus-emails-20261211.mts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "NEXT_PUBLIC_SITE_URL"]) delete process.env[k];
const db = installFakeSupabase({ email_preferences: [], email_log: [] });
db.unique.email_preferences = "email";

const { withLayout } = await import("../lib/email/smtp");
const { mailClientEstimation } = await import("../lib/email/estimation-emails");
const { mailDocuments } = await import("../lib/conformite/mail");

const dossier = join(import.meta.dirname, "..", "docs", "documents-20261211");
mkdirSync(dossier, { recursive: true });

const documents = mailDocuments({
  typeAffaire: "vente",
  role: "acquereur",
  dateSignature: "2027-01-20",
  fichiers: ["MAPA-Questionnaire-client-A-2026-0099.pdf", "MAPA-Questionnaire-client-A-2026-0099.docx", "MAPA-Pieces-a-fournir-Acquereur.pdf", "MAPA-Notice-donnees-personnelles.pdf"],
});
writeFileSync(join(dossier, "email-envoi-documents-fr.html"), documents.html);

const estimation = await withLayout(mailClientEstimation({ contactEmail: "client.fictif@test.invalid", commune: "Bertrange", range: { low: 612000, mid: 645000, high: 678000 }, locale: "en" }));
writeFileSync(join(dossier, "email-estimation-en.html"), estimation.html ?? "");

console.log("rendus ecrits : docs/documents-20261211/email-envoi-documents-fr.html, docs/documents-20261211/email-estimation-en.html");
if (db.blocked.length) process.exitCode = 1;
