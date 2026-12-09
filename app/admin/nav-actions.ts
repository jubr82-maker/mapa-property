"use server";

// Menu de l'admin (etape 1C, dec. 2026) : ordre choisi par l'administrateur
// et pastilles « en attente » rafraichies a chaque changement de page.
// Aucune erreur n'est montree a l'ecran : en cas d'echec, le menu garde
// l'ordre affiche et les pastilles leur derniere valeur.
import { requireAdmin } from "@/lib/admin/require-admin";
import { saveNavOrder } from "@/lib/admin/nav-prefs";
import { loadPendingCounts, type PendingCounts } from "@/lib/admin/pending-counts";

export async function saveNavOrderAction(order: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  return { ok: await saveNavOrder(admin.supabase, admin.user.email, order) };
}

export async function refreshPendingCountsAction(): Promise<{ ok: true; counts: PendingCounts } | { ok: false }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  return { ok: true, counts: await loadPendingCounts() };
}
