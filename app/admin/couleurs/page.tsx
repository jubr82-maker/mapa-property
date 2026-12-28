// Chantier 2B (dec. 2026) : onglet « Mes couleurs » (groupe Compte du
// menu). Garde admin en tete ; le choix est enregistre par saveFondAction
// (app/admin/nav-actions.ts, requireAdmin() en tete).
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { AidePage } from "@/components/admin/aide/AidePage";
import { CouleursView } from "./_components/CouleursView";
import "./_components/couleurs.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_couleurs" });
  return { title: t("titre"), robots: { index: false, follow: false } };
}

export default async function CouleursPage() {
  await requireAdminPage();
  return (
    <>
      <AidePage route="/admin/couleurs" />
      <CouleursView />
    </>
  );
}
