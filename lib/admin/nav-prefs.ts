// Ordre du menu de chaque administrateur (etape 1C, dec. 2026), table
// public.admin_nav_prefs (SQL 47) : une ligne par adresse e-mail de
// connexion, lue et ecrite avec la session de l'administrateur (RLS :
// is_mapa_admin() ET sa propre ligne). Table absente ou erreur : ordre
// d'origine, aucun message a l'ecran.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { isDefaultOrder, sanitizeNavOrder, type NavOrder } from "@/lib/admin/nav-order";
import { estFond, FOND_PAR_DEFAUT, type Fond } from "@/lib/admin/fonds";

export const NAV_PREFS_TABLE = "admin_nav_prefs";

const emailKey = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

/** Ordre enregistre (brut, verifie a l'affichage), ou null. */
export async function loadNavOrder(supabase: SupabaseClient, email: string | null | undefined): Promise<NavOrder | null> {
  const key = emailKey(email);
  if (!key) return null;
  try {
    const { data, error } = await supabase.from(NAV_PREFS_TABLE).select("nav_order").eq("admin_email", key).maybeSingle();
    if (error) {
      if (!isMissingRelation(error.code)) console.error("[admin_nav_prefs] lecture", { code: error.code });
      return null;
    }
    return sanitizeNavOrder((data as { nav_order?: unknown } | null)?.nav_order);
  } catch {
    return null;
  }
}

/** Enregistre l'ordre ; l'ordre d'origine est enregistre vide (null). */
export async function saveNavOrder(supabase: SupabaseClient, email: string | null | undefined, raw: unknown, now: Date = new Date()): Promise<boolean> {
  const key = emailKey(email);
  if (!key) return false;
  const order = raw === null ? null : sanitizeNavOrder(raw);
  if (raw !== null && !order) return false;
  try {
    const { error } = await supabase
      .from(NAV_PREFS_TABLE)
      .upsert({ admin_email: key, nav_order: order && !isDefaultOrder(order) ? order : null, updated_at: now.toISOString() }, { onConflict: "admin_email" });
    if (error) {
      if (!isMissingRelation(error.code)) console.error("[admin_nav_prefs] ecriture", { code: error.code });
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Chantier 2B (dec. 2026) : fond de l'ecran choisi par l'administrateur,
// colonne admin_nav_prefs.fond (SQL 50). Lu et ecrit a part de l'ordre du
// menu : sans le SQL 50 (colonne absente), fond par defaut et aucun message,
// l'ordre du menu continue de fonctionner. « creme » demande le SQL 51 :
// avant, la base le refuse et saveFond rend false sans rien casser.
// ---------------------------------------------------------------------------

export { FONDS, FOND_PAR_DEFAUT, estFond, type Fond } from "@/lib/admin/fonds";

/** Fond enregistre, ou le fond par defaut. */
export async function loadFond(supabase: SupabaseClient, email: string | null | undefined): Promise<Fond> {
  const key = emailKey(email);
  if (!key) return FOND_PAR_DEFAUT;
  try {
    const { data, error } = await supabase.from(NAV_PREFS_TABLE).select("fond").eq("admin_email", key).maybeSingle();
    if (error) return FOND_PAR_DEFAUT;
    const v = (data as { fond?: unknown } | null)?.fond;
    return estFond(v) ? v : FOND_PAR_DEFAUT;
  } catch {
    return FOND_PAR_DEFAUT;
  }
}

/** Enregistre le fond ; refuse toute valeur hors de la liste. */
export async function saveFond(supabase: SupabaseClient, email: string | null | undefined, fond: unknown, now: Date = new Date()): Promise<boolean> {
  const key = emailKey(email);
  if (!key || !estFond(fond)) return false;
  try {
    const { error } = await supabase.from(NAV_PREFS_TABLE).upsert({ admin_email: key, fond, updated_at: now.toISOString() }, { onConflict: "admin_email" });
    if (error) {
      if (!isMissingRelation(error.code) && error.code !== "42703" && error.code !== "PGRST204") console.error("[admin_nav_prefs] fond", { code: error.code });
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
