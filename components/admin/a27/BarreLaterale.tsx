"use client";

// Barre laterale du nouvel admin : 264 px, repliable a 76 px. De 1024 a
// 1279 px elle est repliee d'office, et sous 1024 px elle disparait au profit
// de la barre du telephone (app/admin/admin-2027.css).
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useA27 } from "./contexte";
import { MenuA27 } from "./MenuA27";

const rien = () => () => undefined;
const estMac = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const pasDeMac = () => false;

export function BarreLaterale() {
  const t = useTranslations("admin_2027");
  const coque = useA27()!;
  const mac = useSyncExternalStore(rien, estMac, pasDeMac);
  const Repli = coque.repliee ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside className="a27-barre" data-admin-sidebar aria-label={t("barre")}>
      <div className="a27-marque">
        <Link href="/admin" aria-label={t("entree_briefing")}>
          <Logo fond="sapin" height={44} />
        </Link>
        <button type="button" className="a27-rond a27-repli" onClick={coque.basculerRepli} aria-expanded={!coque.repliee} aria-label={t(coque.repliee ? "deplier" : "replier")} title={t(coque.repliee ? "deplier" : "replier")}>
          <Repli className="a27-icone" aria-hidden />
        </button>
      </div>
      <button type="button" className="a27-chercher" onClick={coque.ouvrirRecherche} aria-label={t("chercher")} title={t("chercher")}>
        <Search className="a27-icone" aria-hidden />
        <span>{t("chercher")}</span>
        <kbd className="a27-touche" aria-hidden>{t(mac ? "touche_mac" : "touche_autre")}</kbd>
      </button>
      <MenuA27 />
    </aside>
  );
}
