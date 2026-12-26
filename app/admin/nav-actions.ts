"use server";

// Menu de l'admin : pastilles « en attente » et voyant de securite
// rafraichis a chaque changement de page (27 dec. 2026 : le voyant suit les
// memes tables que /admin/alertes-securite et /admin/connexions ; connexion
// precedente du compte connecte, avant le debut de sa session). Aucune
// erreur n'est montree a l'ecran : en cas d'echec, le menu garde les
// dernieres valeurs. L'ordre du menu n'est plus enregistre ici : voir
// app/admin/menu-actions.ts (disposition personnalisee, SQL 69).
import { requireAdmin } from "@/lib/admin/require-admin";
import { saveFond } from "@/lib/admin/nav-prefs";
import { loadPendingCounts, sansAlertesPour, type PendingCounts } from "@/lib/admin/pending-counts";
import { chargerEtatSecurite, debutDeSession, type EtatSecurite } from "@/lib/admin/menu-securite";
import { chargerReglagesAcces, estResponsableConformite } from "@/lib/conformite/acces";

export async function refreshPendingCountsAction(): Promise<{ ok: true; counts: PendingCounts; securite: EtatSecurite } | { ok: false }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  // Pastille des alertes internes : responsable et suppleant seulement.
  const [reglages, counts, securite] = await Promise.all([
    chargerReglagesAcces(admin.supabase).catch(() => null),
    loadPendingCounts(),
    admin.supabase.auth.mfa
      .getAuthenticatorAssuranceLevel()
      .then(({ data }) => debutDeSession(data?.currentAuthenticationMethods))
      .catch(() => null)
      .then((debutMs) => chargerEtatSecurite({ email: admin.user.email, debutMs })),
  ]);
  return { ok: true, counts: sansAlertesPour(counts, estResponsableConformite(admin.user.email, reglages)), securite };
}

/** Chantier 2B : theme de couleurs de l'administrateur (onglet « Mes couleurs », SQL 50 et 51). */
export async function saveFondAction(fond: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false };
  return { ok: await saveFond(admin.supabase, admin.user.email, fond) };
}
