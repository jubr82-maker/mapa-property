"use client";

// Pastille « en attente » d'un module du menu (etape 1C, dec. 2026) : rond
// rouge vif, chiffre blanc (contraste 4,8:1), « 99+ » au-dela de 99, rien a
// 0. Jamais coupee : largeur minimale, jamais retrecie, une seule ligne.
import { useTranslations } from "next-intl";
import { badgeText } from "@/lib/admin/pending-format";

export function NavBadge({ count, className = "" }: { count: number | undefined; className?: string }) {
  const t = useTranslations("admin_nav");
  const text = badgeText(count);
  if (!text) return null;
  return (
    <span
      data-nav-badge={count}
      className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-red-600 px-1.5 font-sans text-[11px] font-bold leading-none tabular-nums text-white ${className}`}
    >
      <span aria-hidden>{text}</span>
      <span className="sr-only">{t("pending_sr", { count: count ?? 0 })}</span>
    </span>
  );
}
