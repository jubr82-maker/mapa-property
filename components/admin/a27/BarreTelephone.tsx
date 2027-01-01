"use client";

// Telephone et tablette, sous 1024 px : barre flottante en bas (Briefing,
// Agenda, « Rechercher ou agir » au centre, Messages, Tout).
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, LayoutGrid, Mail, Search, Sun } from "lucide-react";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import type { MenuIcone } from "@/components/admin/admin-menu";
import { actives, ENTREE_PAR_ID, pastilleDe } from "@/lib/admin2027/menu";
import { useA27 } from "./contexte";

export function BarreTelephone() {
  const t = useTranslations("admin_2027");
  const pathname = usePathname();
  const vueJournee = useSearchParams()?.get("vue") === "journee";
  const { counts } = useAdminNav();
  const coque = useA27()!;
  const active = actives(pathname, vueJournee).entree;

  const item = (id: string, Icone: MenuIcone) => {
    const x = ENTREE_PAR_ID.get(id)!;
    const p = pastilleDe(x.pastilles, counts);
    return (
      <Link href={x.href} className="a27-pouce-item" aria-current={active === id ? "page" : undefined}>
        <Icone className="a27-icone" aria-hidden />
        {p ? <span className="a27-pastille" data-urgent={p.urgent ? "" : undefined}>{p.nombre > 99 ? "99+" : p.nombre}</span> : null}
        <span>{t(`entree_${id}`)}</span>
      </Link>
    );
  };
  return (
    <nav className="a27-pouce" aria-label={t("barre_telephone")} data-admin-bottom-nav>
      {item("briefing", Sun)}
      {item("agenda", CalendarDays)}
      <button type="button" className="a27-central" onClick={coque.ouvrirRecherche} aria-label={t("chercher")}>
        <Search aria-hidden size={26} />
      </button>
      {item("messages", Mail)}
      <button type="button" className="a27-pouce-item" onClick={coque.ouvrirTout} aria-haspopup="dialog">
        <LayoutGrid className="a27-icone" aria-hidden />
        <span>{t("tout")}</span>
      </button>
    </nav>
  );
}
