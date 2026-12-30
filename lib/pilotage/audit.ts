// Journal des actions de l'admin (oct. 2026). Table EXISTANTE du depot :
// public.bo_audit_log (migration 20260510_night_run.sql) avec ses colonnes
// reelles : actor_email, action, target_table, target_id, diff, ip,
// user_agent. Ecriture service_role uniquement, apres la garde admin de
// l'appelant. Best effort : n'echoue jamais, ne bloque jamais l'action.
// Jamais de donnee de prospect dans diff : identifiants, valeurs metier
// (prix, statut) et noms de fichiers seulement.
import { headers } from "next/headers";
import { supabaseService } from "@/lib/supabase-service";
import { securityKey } from "@/lib/security/fingerprint";
import { logSensitive, type JournalAction } from "@/lib/security/journal";

export type AdminAuditAction =
  | "property_price_changed"
  | "property_published"
  | "property_published_forced"
  | "vendeur_acces_coupe_mandat"
  | "property_unpublished"
  | "property_archived"
  | "property_restored"
  | "property_deleted"
  | "property_created"
  | "property_video_changed"
  | "display_order_changed"
  | "display_order_deleted"
  | "document_added"
  | "document_deleted"
  | "settings_content_changed"
  | "settings_design_changed"
  | "site_refreshed"
  | "performance_measured"
  | "backup_run"
  | "controle_started"
  | "estimation_value_opinion"
  | "listing_template_changed"
  | "property_search_created"
  | "property_search_updated"
  | "property_search_status"
  | "property_search_deleted"
  | "faq_saved"
  | "faq_deleted"
  | "faq_reordered"
  | "email_test_sent"
  | "email_outage_acknowledged"
  | "elena_answer_validated"
  | "city_experience_saved"
  | "city_photo_added"
  | "city_photo_alt"
  | "city_photo_hidden"
  | "city_photo_shown";

/**
 * Actions recopiees dans le journal de securite non modifiable (etape 1, dec.
 * 2026), sans leur contenu (diff). Liste complete exigee par le type : une
 * nouvelle action oblige a choisir. null : sans effet sur des donnees.
 */
const SENSITIVE: Record<AdminAuditAction, JournalAction | null> = {
  property_price_changed: "property",
  property_published: "property",
  property_published_forced: "property",
  vendeur_acces_coupe_mandat: "property",
  property_unpublished: "property",
  property_archived: "property",
  property_restored: "property",
  property_deleted: "delete",
  property_created: "property",
  property_video_changed: "property",
  display_order_changed: "property",
  display_order_deleted: "delete",
  document_added: "settings",
  document_deleted: "delete",
  settings_content_changed: "settings",
  settings_design_changed: "settings",
  site_refreshed: "settings",
  performance_measured: null,
  backup_run: null,
  controle_started: null,
  estimation_value_opinion: "export",
  listing_template_changed: "settings",
  property_search_created: "property",
  property_search_updated: "property",
  property_search_status: "property",
  property_search_deleted: "delete",
  faq_saved: null,
  faq_deleted: "delete",
  faq_reordered: null,
  email_test_sent: "email",
  email_outage_acknowledged: null,
  elena_answer_validated: null,
  city_experience_saved: null,
  city_photo_added: null,
  city_photo_alt: null,
  city_photo_hidden: null,
  city_photo_shown: null,
};

export async function logAdminAction(entry: {
  actorEmail: string | null | undefined;
  action: AdminAuditAction;
  targetTable?: string | null;
  targetId?: string | null;
  diff?: Record<string, unknown> | null;
}): Promise<void> {
  const sensitive = SENSITIVE[entry.action];
  if (sensitive) {
    await logSensitive({ actor: entry.actorEmail, action: sensitive, detail: entry.action, target: entry.targetTable ?? (sensitive === "email" ? "email" : "settings"), id: entry.targetId });
  }
  try {
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const h = await headers();
      ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
      userAgent = h.get("user-agent")?.slice(0, 300) ?? null;
    } catch {
      // hors contexte de requete (tache planifiee)
    }
    const { error } = await supabaseService().from("bo_audit_log").insert({
      actor_email: (entry.actorEmail ?? "systeme").trim().toLowerCase().slice(0, 200),
      action: entry.action,
      target_table: entry.targetTable ?? null,
      target_id: entry.targetId ?? null,
      diff: entry.diff ?? null,
      // Empreinte avec sel, jamais l'adresse IP (etape 1, dec. 2026).
      ip: ip ? securityKey("network", ip) : null,
      user_agent: userAgent,
    });
    if (error) console.warn("[admin-audit] insertion impossible", { code: error.code });
  } catch {
    console.warn("[admin-audit] journal indisponible");
  }
}
