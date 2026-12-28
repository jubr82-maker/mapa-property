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
// Etape 1D (dec. 2026) :
//   properties       biens publies (is_published) avec au moins un manque :
//                    aucune photo, aucun prix sans « prix sur demande »,
//                    type hors de la liste (lib/admin/property-gaps.ts ;
//                    memes biens que le filtre « A completer » de la page)
//   reviews          reviews : reviewed_at vide (avis jamais relu)
//   waitlist         leads : type = 'waitlist' et seen_at vide
//                    (inscription jamais vue)
//   arcova           arcova_waitlist : seen_at vide
// Colonnes reviewed_at et seen_at : SQL 48 ; avant lui, pas de pastille.
//
// Chantier 2B (dec. 2026, SQL 49 et 50) :
//   contacts         crm_contacts : prochaine action dont la date est passee
//                    (fiches fusionnees exclues)
//   kyc_files        kyc_dossiers : decision pas encore prise
//   internal_alerts  kyc_alertes : statut « ouverte » (pastille montree au
//                    responsable et au suppleant seulement, voir
//                    sansAlertesPour)
//   affaires         crm_affaires : statut « en cours » (ni signee ni
//                    abandonnee) et date prevue du compromis ou du bail
//                    depassee ou dans les 7 jours (jour de Luxembourg).
//                    Une seule lecture, pas de calcul de blocage.
//   compliance_space pas de pastille : ses points (9 points de l'AED,
//                    echeances, veille) demandent plusieurs lectures et un
//                    calcul complet (page Espace conformite).
//
// Sans notion fiable en base : pas de pastille (Sante, Tableau de bord ;
// detail au bilan de l'etape 1C).
// Table ou colonne absente, ou erreur : 0, aucun message a l'ecran.
import type { SupabaseClient } from "@supabase/supabase-js";
import { luxembourgIsoDate } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { isFilteredListOfMain, isMissingRelation } from "@/lib/pilotage/controle-core";
import { loadConnectionAlerts } from "@/lib/admin/connections";
import { isMissingColumn } from "@/lib/admin/seen-marks";
import { toutesPages } from "@/lib/crm/pages";
import { isPropertyToComplete, PROPERTY_GAP_COLUMNS, type PropertyGapInput } from "@/lib/admin/property-gaps";

export type PendingCounts = Record<string, number>;

/** Cles du menu (admin-nav.ts) qui peuvent porter une pastille. */
export const PENDING_KEYS = [
  "properties",
  "leads",
  "estimations",
  "offmarket",
  "mandats",
  "waitlist",
  "arcova",
  "reviews",
  "elena_questions",
  "google_control",
  "connections",
  "security_journal",
  "contacts",
  "kyc_files",
  "internal_alerts",
  "affaires",
] as const;

/** Jour de Luxembourg dans `n` jours, AAAA-MM-JJ. */
export function jourLuxDans(n: number, maintenant: Date = new Date()): string {
  const d = new Date(`${luxembourgIsoDate(maintenant)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Pastille des alertes internes retiree pour qui n'est ni responsable ni suppleant. */
export function sansAlertesPour(counts: PendingCounts, responsable: boolean): PendingCounts {
  if (responsable) return counts;
  const { internal_alerts: _retire, ...reste } = counts;
  void _retire;
  return reste;
}

type Count = { count: number | null; error: { code?: string } | null };

function settle(name: string, r: Count): number {
  if (r.error) {
    if (!isMissingRelation(r.error.code) && !isMissingColumn(r.error.code)) console.error("[pending-counts]", name, { code: r.error.code });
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
    // Page par page : la base rend 1 000 lignes au plus par lecture.
    toutesPages((de, a) =>
      svc.from("controle_results").select("url,check_key,gc:details->>googleCanonical").in("run_id", ids).eq("category", "a_corriger").eq("check_key", "g_canonical_other").order("id").range(de, a),
    ),
  ]);
  if (all.error || canon.error) return settle("controle_results", { count: 0, error: all.error ?? canon.error });
  const rows = (canon.data ?? []) as unknown as { url: string; check_key: string; gc: string | null }[];
  const filtered = rows.filter((r) => r.check_key === "g_canonical_other" && isFilteredListOfMain(r.url, r.gc ?? undefined)).length;
  return Math.max(0, (all.count ?? 0) - filtered);
}

/** Biens publies a completer (meme calcul que le filtre « A completer » de la page Biens). */
export async function propertiesToComplete(svc: SupabaseClient): Promise<number> {
  // Biens non archives, comme l'onglet Actifs de la page ; sans la colonne
  // archived_at (SQL d'archivage pas execute), meme repli que la page.
  // Lecture page par page, comme la page : la base rend 1 000 lignes au plus.
  const query = (withArchive: boolean) =>
    toutesPages((de, a) => {
      const q = svc.from("properties").select(`id,${PROPERTY_GAP_COLUMNS}`).eq("is_published", true);
      return (withArchive ? q.is("archived_at", null) : q).order("id").range(de, a);
    });
  let { data, error } = await query(true);
  if (error && (isMissingColumn(error.code) || /archived_at/.test((error as { message?: string }).message ?? ""))) ({ data, error } = await query(false));
  if (error) return settle("properties", { count: 0, error });
  return ((data ?? []) as unknown as PropertyGapInput[]).filter((r) => isPropertyToComplete({ ...r, is_published: true })).length;
}

export async function loadPendingCounts(svc: SupabaseClient = supabaseService()): Promise<PendingCounts> {
  const head = (table: string) => svc.from(table).select("*", { count: "exact", head: true });
  const [properties, leads, estimations, offmarket, mandats, waitlist, arcova, reviews, elena, google, connections, journal, contacts, kyc, alertes, affaires] = await Promise.all([
    safe("properties", () => propertiesToComplete(svc)),
    safe("leads", async () => settle("leads", await head("leads").or(NEW_OR_EMPTY))),
    safe("estimations", async () => settle("estimation_requests", await head("estimation_requests").eq("status", "new"))),
    safe("offmarket", async () => settle("offmarket_requests", await head("offmarket_requests").eq("status", "pending"))),
    safe("mandats", async () => settle("mandats", await head("mandats").or(NEW_OR_EMPTY))),
    safe("waitlist", async () => settle("leads.waitlist", await head("leads").eq("type", "waitlist").is("seen_at", null))),
    safe("arcova", async () => settle("arcova_waitlist", await head("arcova_waitlist").is("seen_at", null))),
    safe("reviews", async () => settle("reviews", await head("reviews").is("reviewed_at", null))),
    safe("elena", async () => settle("elena_unanswered", await head("elena_unanswered").is("handled_at", null))),
    safe("google", () => googleToFix(svc)),
    safe("connections", async () => (await loadConnectionAlerts()).length),
    safe("journal", async () => settle("admin_alerts", await head("admin_alerts").like("key", "consultation:%").is("acknowledged_at", null))),
    safe("contacts", async () => settle("crm_contacts", await head("crm_contacts").lt("prochaine_action_le", new Date().toISOString()).is("fusionne_dans", null))),
    safe("kyc_dossiers", async () => settle("kyc_dossiers", await head("kyc_dossiers").is("decision", null))),
    safe("internal_alerts", async () => settle("kyc_alertes", await head("kyc_alertes").eq("statut", "ouverte"))),
    safe("affaires", async () => settle("crm_affaires", await head("crm_affaires").eq("statut", "en_cours").lte("date_compromis_prevue", jourLuxDans(7)))),
  ]);
  return {
    properties,
    leads,
    estimations,
    offmarket,
    mandats,
    waitlist,
    arcova,
    reviews,
    elena_questions: elena,
    google_control: google,
    connections,
    security_journal: journal,
    contacts,
    kyc_files: kyc,
    internal_alerts: alertes,
    affaires,
  };
}
