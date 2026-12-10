// Finitions (dec. 2026) : ecran « E-mails envoyés par le site » (page Santé)
// pour les captures et le controle visuel hors ligne. Donnees de
// demonstration FICTIVES : aucune ligne du vrai journal, adresses masquees
// inventees. Montre les trois origines (en ligne, preversion, Mac), les
// types en clair et des echecs en couleur vive.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import { EmailJournalTable } from "@/components/admin/email/EmailJournalTable";
import type { EmailLogRow } from "@/lib/pilotage/health";

const fr = JSON.parse(readFileSync(path.join(process.cwd(), "messages/fr.json"), "utf8")) as { admin_pilotage: Record<string, string> };
const t = createTranslator({ locale: "fr", messages: { p: fr.admin_pilotage } as never, namespace: "p" as never }) as unknown as (k: string, v?: Record<string, string>) => string;

const lignes: EmailLogRow[] = [
  { created_at: "2026-12-10T06:00:00Z", recipient_masked: "j***@exemple.lu", kind: "backup_report", success: true, failure_reason: null, source: "production" },
  { created_at: "2026-12-10T05:30:00Z", recipient_masked: "j***@exemple.lu", kind: "controle_report", success: true, failure_reason: null, source: "production" },
  { created_at: "2026-12-09T17:12:00Z", recipient_masked: "c***@exemple.com", kind: "lead_client", success: false, failure_reason: "ETIMEDOUT", source: "production" },
  { created_at: "2026-12-09T15:40:00Z", recipient_masked: "j***@exemple.lu", kind: "test", success: false, failure_reason: "smtp_not_configured", source: "local" },
  { created_at: "2026-12-09T11:05:00Z", recipient_masked: "j***@exemple.lu", kind: "documents_client", success: true, failure_reason: null, source: "preview" },
  { created_at: "2026-12-08T09:20:00Z", recipient_masked: "a***@exemple.de", kind: "estimation_client", success: false, failure_reason: "smtp_550", source: "production" },
  { created_at: "2026-12-07T08:00:00Z", recipient_masked: "j***@exemple.lu", kind: "claude_reminder", success: true, failure_reason: null, source: null },
  { created_at: "2026-12-06T22:45:00Z", recipient_masked: "j***@exemple.lu", kind: "security_alert", success: false, failure_reason: "EAUTH", source: "production" },
];

export const ecrans = [{ nom: "sante-emails", chemin: "/admin/sante", rendu: () => <EmailJournalTable rows={lignes} t={t} /> }];
