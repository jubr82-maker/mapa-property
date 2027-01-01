// Chantier 2B (dec. 2026) : onglet « Mes couleurs » (groupe Compte du
// menu). Garde admin en tete ; le choix est enregistre par saveFondAction
// (app/admin/nav-actions.ts, requireAdmin() en tete).
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { etatA27 } from "@/lib/admin2027/activation";
import { ADRESSE_THEME } from "@/lib/admin2027/menu";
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
  // Nouvel admin (janv. 2027) : ces couleurs n'y jouent pas ; la page mene au choix du theme.
  if ((await etatA27()).actif) {
    const t = await getTranslations("admin_couleurs");
    return (
      <>
        <AidePage route="/admin/couleurs" />
        <div className="k-page">
          <header className="k-head">
            <div>
              <h1 className="k-h1">{t("titre")}</h1>
              <p className="k-sub">{t("nouvel_admin")}</p>
            </div>
          </header>
          <p><Link href={ADRESSE_THEME} className="a27-btn">{t("nouvel_admin_lien")}</Link></p>
        </div>
      </>
    );
  }
  return (
    <>
      <AidePage route="/admin/couleurs" />
      <CouleursView />
    </>
  );
}
