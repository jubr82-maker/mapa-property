// Ecarts a la politique de securite du contenu (etape 1, dec. 2026), table
// public.csp_reports (SQL 45) : une ligne par regle et par site, avec un
// compteur. Aucune donnee de visiteur. Table absente : rien n'est garde.
import { supabaseService } from "@/lib/supabase-service";

export type CspGap = { directive: string; source: string; hits: number; first_seen: string; last_seen: string };
export const CSP_WATCH_DAYS = 7;

export async function addCspReport(r: { directive: string; source: string }): Promise<void> {
  try {
    const { error } = await supabaseService().rpc("csp_report_add", { p_directive: r.directive, p_source: r.source });
    if (error && error.code !== "PGRST202" && error.code !== "42883") console.warn("[csp] rapport non garde", { code: error.code });
  } catch {
    console.warn("[csp] base injoignable");
  }
}

/**
 * Ecarts vus pendant les 7 derniers jours, les plus frequents d'abord (F36 :
 * des noms inventes une seule fois ne cachent pas les vrais) ; available
 * false avant le SQL 45.
 */
export async function loadCspGaps(): Promise<{ available: boolean; gaps: CspGap[] }> {
  try {
    const since = new Date(Date.now() - CSP_WATCH_DAYS * 86_400_000).toISOString();
    const { data, error } = await supabaseService().from("csp_reports").select("directive,source,hits,first_seen,last_seen").gte("last_seen", since).order("hits", { ascending: false }).order("last_seen", { ascending: false }).limit(50);
    if (error) return { available: false, gaps: [] };
    return { available: true, gaps: (data ?? []) as CspGap[] };
  } catch {
    return { available: false, gaps: [] };
  }
}
