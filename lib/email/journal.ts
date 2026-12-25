// Finitions (dec. 2026) : page « E-mails envoyés par le site » (admin,
// Santé). Traduction des valeurs techniques du journal public.email_log en
// cles de libelles clairs (namespace admin_pilotage, fr, en, de) :
//  - origine : colonne source (SQL 46), ecrite par lib/email/smtp.ts avec
//    VERCEL_ENV (production, preview, development) ou « local » ;
//  - type : EmailKind de lib/email/smtp.ts ;
//  - motif d'echec : code ecrit par lib/email/smtp.ts (smtp_not_configured,
//    rate_limit_exceeded, unknown_error, smtp_<code de reponse>) ou code
//    d'erreur de nodemailer (EAUTH, ECONNECTION...).
// Fonctions pures, sans base.
import type { EmailKind } from "@/lib/email/smtp";

export type OrigineEnvoi = "production" | "preview" | "local" | "unknown";

/** Origine d'un envoi : en ligne, preversion, Mac (local) ; avant le SQL 46 : non notee. */
export function origineEnvoi(source: string | null | undefined): OrigineEnvoi {
  if (source === "production") return "production";
  if (source === "preview") return "preview";
  if (source === "local" || source === "development") return "local";
  return "unknown";
}

/** Types connus : chacun a son libelle email_<type> (test : scripts/test-confort-visuel.mts). */
export const TYPES_EMAIL: readonly EmailKind[] = [
  "lead_client",
  "lead_internal",
  "estimation_client",
  "estimation_internal",
  "estimation_refinement",
  "security_alert",
  "weekly_summary",
  "backup_report",
  "controle_report",
  "claude_reminder",
  "claude_overuse",
  "test",
  "documents_client",
  "espace_vendeur",
  "other",
];

/** Cle du libelle d'un type ; type inconnu : « Autre ». */
export function cleTypeEmail(kind: string | null | undefined): string {
  return TYPES_EMAIL.includes(kind as EmailKind) ? `email_${kind}` : "email_other";
}

/** Codes d'erreur avec une phrase dediee (cle email_reason_<code en minuscules>). */
export const MOTIFS_EMAIL = [
  "smtp_not_configured",
  "rate_limit_exceeded",
  "unknown_error",
  "EAUTH",
  "ENOAUTH",
  "ECONNECTION",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ESOCKET",
  "ETLS",
  "EREQUIRETLS",
  "EENVELOPE",
  "EMESSAGE",
  "EPROTOCOL",
  "EDNS",
  "ECONFIG",
  "EMAXLIMIT",
  "ESTREAM",
] as const;

/**
 * Cle (et valeurs) de la phrase qui explique un echec. Refus du serveur
 * d'envoi avec un code (smtp_550) : phrase avec le code. Code inconnu :
 * « Autre erreur » avec le code, pour le support.
 */
export function cleMotifEmail(code: string | null | undefined): { cle: string; valeurs?: Record<string, string> } | null {
  if (!code) return null;
  if ((MOTIFS_EMAIL as readonly string[]).includes(code)) return { cle: `email_reason_${code.toLowerCase()}` };
  const smtp = /^smtp_(\d{3})$/.exec(code);
  if (smtp) return { cle: "email_reason_smtp_code", valeurs: { code: smtp[1] } };
  return { cle: "email_reason_other", valeurs: { code: code.slice(0, 40) } };
}
