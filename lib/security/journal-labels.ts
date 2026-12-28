// Libelles du journal de securite, communs a la page et aux exports Excel et
// PDF (etape 1, dec. 2026). Namespace admin_security_journal.
import type { JournalRow } from "@/lib/security/journal";

type T = ((key: string, values?: Record<string, string | number>) => string) & { has: (key: string) => boolean };

/** Elements proposes dans le filtre. */
export const JOURNAL_TARGETS = [
  "leads", "waitlist", "arcova_waitlist", "mandats", "estimation_requests", "offmarket_requests", "property_searches",
  "properties", "properties_offmarket", "documents", "blog_posts", "reviews", "faqs", "mapa_historical_sales",
  "crm_contacts", "imports_contacts", "videos",
  "account", "settings", "security_journal",
] as const;

/** Reference courte, celle affichee dans l'adresse de la fiche. */
export const journalTarget = (t: T, r: Pick<JournalRow, "target_type">) => (r.target_type ? (t.has(`target_${r.target_type}`) ? t(`target_${r.target_type}`) : r.target_type) : "");

export function journalAction(t: T, r: Pick<JournalRow, "action" | "detail">): string {
  const base = t(`action_${r.action}`);
  return r.detail && t.has(`detail_${r.detail}`) ? `${base} : ${t(`detail_${r.detail}`)}` : base;
}
