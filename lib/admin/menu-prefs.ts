// Disposition du menu de chaque administrateur (27 dec. 2026), table
// public.admin_menu_preferences (SQL 69) : une ligne par utilisateur
// (user_id = auth.uid()), lue et ecrite avec la SESSION de l'administrateur,
// jamais avec la cle de service : la RLS limite chacun a sa propre ligne.
//
// Table absente (SQL 69 pas encore lance) : menu d'origine, `disponible`
// faux, et le mode personnalisation affiche « Enregistrement pas encore
// disponible ». Aucune erreur a l'ecran.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { lireDisposition, pourEnregistrer, validerDisposition, type Disposition } from "@/lib/admin/menu-disposition";
import type { RequireAdminResult } from "@/lib/admin/require-admin";

export const MENU_PREFS_TABLE = "admin_menu_preferences";

/** illisible : la lecture a echoue, la vraie disposition existe peut-etre. */
export type MenuLu = { disponible: boolean; disposition: Disposition | null; illisible?: true };

/**
 * Lecture en panne (audit du 28 dec. 2026, I204) : menu d'origine a l'ecran,
 * mais rien ne s'enregistre. Avant, « Terminer » ecrivait ce menu d'origine
 * par-dessus la disposition de l'administrateur.
 */
export const MENU_ILLISIBLE: MenuLu = { disponible: false, disposition: null, illisible: true };

/** Disposition enregistree de l'utilisateur (completee), ou null pour l'origine. */
export async function chargerMenu(supabase: SupabaseClient, userId: string | null | undefined): Promise<MenuLu> {
  if (!userId) return { disponible: false, disposition: null };
  try {
    const { data, error } = await supabase.from(MENU_PREFS_TABLE).select("layout").eq("user_id", userId).maybeSingle();
    if (error) {
      if (isMissingRelation(error.code)) return { disponible: false, disposition: null };
      console.error("[admin_menu_preferences] lecture", { code: error.code });
      return MENU_ILLISIBLE;
    }
    return { disponible: true, disposition: lireDisposition((data as { layout?: unknown } | null)?.layout) };
  } catch {
    return MENU_ILLISIBLE;
  }
}

export type ResultatEnregistrement = { ok: true } | { ok: false; raison: "session" | "invalide" | "indisponible" | "echec" };

/**
 * Enregistrement (appele par l'action serveur app/admin/menu-actions.ts, apres
 * requireAdmin) : sans session admin, rien n'est lu ni ecrit ; disposition
 * validee cote serveur ; seule la ligne de l'utilisateur connecte est ecrite.
 */
export async function enregistrerMenu(admin: RequireAdminResult, raw: unknown, now: Date = new Date()): Promise<ResultatEnregistrement> {
  if (!admin.ok) return { ok: false, raison: "session" };
  const v = validerDisposition(raw);
  if (!v.ok) return { ok: false, raison: "invalide" };
  try {
    const { error } = await admin.supabase
      .from(MENU_PREFS_TABLE)
      .upsert({ user_id: admin.user.id, layout: pourEnregistrer(v.disposition), updated_at: now.toISOString() }, { onConflict: "user_id" });
    if (error) {
      if (isMissingRelation(error.code)) return { ok: false, raison: "indisponible" };
      console.error("[admin_menu_preferences] ecriture", { code: error.code });
      return { ok: false, raison: "echec" };
    }
    return { ok: true };
  } catch {
    return { ok: false, raison: "echec" };
  }
}
