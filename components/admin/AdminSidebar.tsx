"use client";

// Barre laterale de l'admin sur ordinateur (27 dec. 2026) : menu en six
// espaces, recherche, personnalisation et bloc fixe Compte et securite
// (components/admin/menu/AdminMenu.tsx). Calee a gauche, hauteur de
// l'ecran, defile seule. Remplace « Ranger le menu » (etape 1C).
import { useTranslations } from "next-intl";
import { AdminMenu } from "@/components/admin/menu/AdminMenu";

export function AdminSidebar() {
  const t = useTranslations("admin_nav");
  return (
    <aside data-admin-sidebar data-admin-menu className="km-barre">
      <div className="km-entete">
        <p className="km-marque-petit">{t("brand")}</p>
        <p className="km-marque-grand">{t("console")}</p>
      </div>
      <AdminMenu />
    </aside>
  );
}
