// Pastilles « en attente » du menu de l'admin (etape 1C, dec. 2026).
// Calcul cote serveur, en une seule serie de lectures groupees (comptes
// seulement, en parallele) au chargement de chaque page admin. Chaque
// definition repose UNIQUEMENT sur des colonnes qui existent deja en base,
// et reprend le filtre de la page du module :
//
//   leads            leads : workflow_status = 'new' ou vide (page Leads)
//   estimations      estimation_requests : status = 'new'
//   offmarket        offmarket_requests : status = 'pending' (statut
//                    « En attente » de la page Demandes d'acces)
//   mandats          mandats : workflow_status = 'new' ou vide
//   elena_questions  elena_unanswered : handled_at vide
//   google_control   controle_results : category = 'a_corriger' dans le
//                    dernier controle termine du site et de Google (memes
//                    lignes que la zone « A corriger » de la page, listes
//                    filtrees comprises comme normales)
//   connections      admin_connections (30 jours, appareil inconnu ou
//                    bloque) sans confirmation dans admin_alerts (meme
//                    calcul que la page Connexions)
//   security_journal admin_alerts : key 'consultation:%' et
//                    acknowledged_at vide
//
// Sans notion fiable en base : pas de pastille (Avis, Liste d'attente,
// ARCOVA, Sante, Tableau de bord, Biens ; detail au bilan de l'etape 1C).
// Table absente ou erreur : 0, aucun message a l'ecran.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase-service";
import { isFilteredListOfMain, isMissingRelation } from "@/lib/pilotage/controle-core";
import { loadConnectionAlerts } from "@/lib/admin/connections";

export type PendingCounts = Record<string, number>;

/** Cles du menu (admin-nav.ts) qui peuvent porter une pastille. */
export const PENDING_KEYS = ["leads", "estimations", "offmarket", "mandats", "elena_questions", "google_control", "connections", "security_journal"] as const;

type Count = { count: number | null; error: { code?: string } | null };

function settle(name: string, r: Count): number {
  if (r.error) {
    if (!isMissingRelation(r.error.code)) console.error("[pending-counts]", name, { code: r.error.code });
    return 0;
  }
  return Math.max(0, r.count ?? 0);
}

async function safe(name: string, fn: () => Promise<number>): Promise<number> {
  try {
    return await fn();
  } catch {
    console.error("[pending-counts]", name);
    return 0;
  }
}

const NEW_OR_EMPTY = "workflow_status.is.null,workflow_status.eq.new";

/** Points « A corriger » du Controle Google (dernier controle termine du site et de Google). */
export async function googleToFix(svc: SupabaseClient): Promise<number> {
  const last = (kind: string) => svc.from("controle_runs").select("id").eq("kind", kind).eq("state", "done").order("id", { ascending: false }).limit(1);
  const [site, google] = await Promise.all([last("site"), last("google")]);
  if (site.error || google.error) return settle("controle_runs", { count: 0, error: site.error ?? google.error });
  const ids = [...(site.data ?? []), ...(google.data ?? [])].map((r) => (r as { id: number }).id);
  if (ids.length === 0) return 0;
  // Compte seul des points « A corriger » ; seules les lignes « canonique
  // differente » sont lues (url et canonique) pour retirer les listes filtrees.
  const [all, canon] = await Promise.all([
    svc.from("controle_results").select("*", { count: "exact", head: true }).in("run_id", ids).eq("category", "a_corriger"),
    svc.from("controle_results").select("url,check_key,gc:details->>googleCanonical").in("run_id", ids).eq("category", "a_corriger").eq("check_key", "g_canonical_other").limit(5000),
  ]);
  if (all.error || canon.error) return settle("controle_results", { count: 0, error: all.error ?? canon.error });
  const rows = (canon.data ?? []) as unknown as { url: string; check_key: string; gc: string | null }[];
  const filtered = rows.filter((r) => r.check_key === "g_canonical_other" && isFilteredListOfMain(r.url, r.gc ?? undefined)).length;
  return Math.max(0, (all.count ?? 0) - filtered);
}

export async function loadPendingCounts(svc: SupabaseClient = supabaseService()): Promise<PendingCounts> {
  const head = (table: string) => svc.from(table).select("*", { count: "exact", head: true });
  const [leads, estimations, offmarket, mandats, elena, google, connections, journal] = await Promise.all([
    safe("leads", async () => settle("leads", await head("leads").or(NEW_OR_EMPTY))),
    safe("estimations", async () => settle("estimation_requests", await head("estimation_requests").eq("status", "new"))),
    safe("offmarket", async () => settle("offmarket_requests", await head("offmarket_requests").eq("status", "pending"))),
    safe("mandats", async () => settle("mandats", await head("mandats").or(NEW_OR_EMPTY))),
    safe("elena", async () => settle("elena_unanswered", await head("elena_unanswered").is("handled_at", null))),
    safe("google", () => googleToFix(svc)),
    safe("connections", async () => (await loadConnectionAlerts()).length),
    safe("journal", async () => settle("admin_alerts", await head("admin_alerts").like("key", "consultation:%").is("acknowledged_at", null))),
  ]);
  return {
    leads,
    estimations,
    offmarket,
    mandats,
    elena_questions: elena,
    google_control: google,
    connections,
    security_journal: journal,
  };
}
