"use server";

// Menu de l'admin (etape 1C, dec. 2026) : ordre choisi par l'administrateur
// et pastilles « en attente » rafraichies a chaque changement de page.
// Aucune erreur n'est montree a l'ecran : en cas d'echec, le menu garde
// l'ordre affiche et les pastilles leur derniere valeur.
import { requireAdmin } from "@/lib/admin/require-admin";
import { saveFond, saveNavOrder } from "@/lib/admin/nav-prefs";
import { loadPendingCounts, sansAlertesPour, type PendingCounts } from "@/lib/admin/pending-counts";
import { chargerReglagesAcces, estResponsableConformite } from "@/lib/conformite/acces";

export async function saveNavOrderAction(order: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  return { ok: await saveNavOrder(admin.supabase, admin.user.email, order) };
}

export async function refreshPendingCountsAction(): Promise<{ ok: true; counts: PendingCounts } | { ok: false }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  // Pastille des alertes internes : responsable et suppleant seulement.
  const reglages = await chargerReglagesAcces(admin.supabase).catch(() => null);
  return { ok: true, counts: sansAlertesPour(await loadPendingCounts(), estResponsableConformite(admin.user.email, reglages)) };
}

/** Chantier 2B : fond de l'ecran (6 teintes, SQL 50). */
export async function saveFondAction(fond: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  return { ok: await saveFond(admin.supabase, admin.user.email, fond) };
}
