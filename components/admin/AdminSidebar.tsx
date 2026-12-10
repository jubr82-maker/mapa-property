"use client";

// Menu de l'admin (oct. 2026) : trois groupes. Pilotage remplace les
// anciennes pages Dashboard, Analytics, Intelligence visiteurs et
// Performance (adresses conservees, redirigees vers les nouveaux espaces).
//
// Etape 1C (dec. 2026) : menu rangeable et pastilles « en attente ».
//  - Glisser-deposer (composant Reorder de framer-motion) par une poignee
//    discrete, visible au survol : un module se deplace dans son groupe ou
//    vers un autre groupe (lache au-dessus de ce groupe), un groupe se
//    deplace par la poignee de son titre. Le clic sur le lien n'est jamais
//    gene : la poignee est a cote du lien, pas dedans.
//  - Sans glisser (clavier) : « Ranger le menu » affiche des fleches monter
//    et descendre sur chaque module et chaque groupe, et « Remettre l'ordre
//    d'origine ».
//  - Ordre enregistre par administrateur (AdminNavProvider, admin_nav_prefs).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Reorder, useDragControls, type PanInfo } from "framer-motion";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { isNavItemActive, type AdminNavGroup, type AdminNavItem } from "@/components/admin/admin-nav";
import { moveGroup, moveItem, moveItemTo, setGroupItems } from "@/lib/admin/nav-order";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { NavBadge } from "@/components/admin/NavBadge";
import { FondSelector } from "@/components/admin/FondSelector";

const HANDLE =
  "inline-flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink/40 opacity-0 transition-opacity hover:text-ink group-hover:opacity-100 active:cursor-grabbing";
const ARROW =
  "inline-flex size-7 shrink-0 items-center justify-center rounded border border-ink/20 text-ink hover:border-gold disabled:cursor-not-allowed disabled:opacity-30";

/** Groupe sous le pointeur au lacher (position verticale), et place parmi ses modules. */
export function dropTarget(clientY: number, draggedKey: string): { group: string; index: number } | null {
  for (const el of document.querySelectorAll<HTMLElement>("[data-nav-group]")) {
    const r = el.getBoundingClientRect();
    if (clientY < r.top || clientY > r.bottom) continue;
    const items = [...el.querySelectorAll<HTMLElement>("[data-nav-item]")].filter((li) => li.getAttribute("data-nav-item") !== draggedKey);
    const index = items.filter((li) => {
      const b = li.getBoundingClientRect();
      return b.top + b.height / 2 < clientY;
    }).length;
    return { group: el.getAttribute("data-nav-group") ?? "", index };
  }
  return null;
}

function ItemRow({ item, group, groupIndex, itemIndex, lastGroup, lastItem }: { item: AdminNavItem; group: AdminNavGroup; groupIndex: number; itemIndex: number; lastGroup: boolean; lastItem: boolean }) {
  const t = useTranslations("admin_nav");
  const pathname = usePathname();
  const { groups, counts, setGroups, persist, arranging } = useAdminNav();
  const controls = useDragControls();
  const active = isNavItemActive(item, pathname);
  const Icon = item.icon;
  const name = t(item.key);

  const onDragEnd = (event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const clientY = "clientY" in event && typeof event.clientY === "number" ? event.clientY : info.point.y - window.scrollY;
    const target = dropTarget(clientY, item.key);
    if (target && target.group !== group.key) setGroups(moveItemTo(groups, item.key, target.group, target.index));
    else persist();
  };

  return (
    <Reorder.Item
      as="li"
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      whileDrag={{ zIndex: 50, boxShadow: "0 8px 24px -8px rgb(0 0 0 / 0.35)" }}
      data-nav-item={item.key}
      className="group relative flex items-center gap-1 rounded-lg bg-bg"
    >
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 font-sans text-sm transition-colors ${active ? "bg-ink text-bg" : "text-ink hover:bg-ink/10"}`}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 break-words">{name}</span>
        <NavBadge count={counts[item.key]} />
      </Link>
      {arranging ? (
        <span className="flex shrink-0 gap-1">
          <button type="button" className={ARROW} onClick={() => setGroups(moveItem(groups, item.key, -1))} disabled={groupIndex === 0 && itemIndex === 0} aria-label={t("arrange_item_up", { name })}>
            <ArrowUp className="size-4" aria-hidden />
          </button>
          <button type="button" className={ARROW} onClick={() => setGroups(moveItem(groups, item.key, 1))} disabled={lastGroup && lastItem} aria-label={t("arrange_item_down", { name })}>
            <ArrowDown className="size-4" aria-hidden />
          </button>
        </span>
      ) : (
        <span
          role="presentation"
          aria-hidden
          title={t("drag_handle")}
          data-nav-handle
          className={HANDLE}
          onPointerDown={(e) => {
            e.preventDefault();
            controls.start(e);
          }}
        >
          <GripVertical className="size-4" aria-hidden />
        </span>
      )}
    </Reorder.Item>
  );
}

function GroupBlock({ group, index, count }: { group: AdminNavGroup; index: number; count: number }) {
  const t = useTranslations("admin_nav");
  const { groups, setGroups, persist, arranging } = useAdminNav();
  const controls = useDragControls();
  const name = t(group.key);
  return (
    <Reorder.Item
      as="div"
      value={group}
      dragListener={false}
      dragControls={controls}
      onDragEnd={() => persist()}
      whileDrag={{ zIndex: 40 }}
      data-nav-group={group.key}
      className="relative rounded-lg bg-bg"
    >
      <div className="group flex items-center justify-between gap-2 px-3 pb-2">
        <p className="min-w-0 break-words font-mono text-[10px] uppercase tracking-[0.3em] text-ink/50">{name}</p>
        {arranging ? (
          <span className="flex shrink-0 gap-1">
            <button type="button" className={ARROW} onClick={() => setGroups(moveGroup(groups, group.key, -1))} disabled={index === 0} aria-label={t("arrange_group_up", { name })}>
              <ArrowUp className="size-4" aria-hidden />
            </button>
            <button type="button" className={ARROW} onClick={() => setGroups(moveGroup(groups, group.key, 1))} disabled={index === count - 1} aria-label={t("arrange_group_down", { name })}>
              <ArrowDown className="size-4" aria-hidden />
            </button>
          </span>
        ) : (
          <span
            role="presentation"
            aria-hidden
            title={t("drag_handle_group")}
            data-nav-group-handle
            className={HANDLE}
            onPointerDown={(e) => {
              e.preventDefault();
              controls.start(e);
            }}
          >
            <GripVertical className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <Reorder.Group
        as="ul"
        axis="y"
        values={group.items}
        onReorder={(items: AdminNavItem[]) => setGroups(setGroupItems(groups, group.key, items), false)}
        className="min-h-8 space-y-1"
      >
        {group.items.map((item, i) => (
          <ItemRow key={item.key} item={item} group={group} groupIndex={index} itemIndex={i} lastGroup={index === count - 1} lastItem={i === group.items.length - 1} />
        ))}
      </Reorder.Group>
    </Reorder.Item>
  );
}

export function ArrangeControls({ className = "" }: { className?: string }) {
  const t = useTranslations("admin_nav");
  const { arranging, setArranging, reset } = useAdminNav();
  return (
    <div className={`flex flex-wrap gap-2 ${className}`} data-nav-arrange>
      <button
        type="button"
        onClick={() => setArranging(!arranging)}
        aria-pressed={arranging}
        className="min-h-11 rounded-md border border-ink/20 px-3 py-2 text-left font-sans text-sm text-ink hover:border-gold"
      >
        {arranging ? t("arrange_done") : t("arrange_button")}
      </button>
      {arranging ? (
        <button type="button" onClick={reset} className="min-h-11 rounded-md border border-ink/20 px-3 py-2 text-left font-sans text-sm text-ink hover:border-gold">
          {t("arrange_reset")}
        </button>
      ) : null}
    </div>
  );
}

export function AdminSidebar() {
  const t = useTranslations("admin_nav");
  const { groups, setGroups } = useAdminNav();
  return (
    <aside data-admin-sidebar className="flex min-h-dvh flex-col py-6">
      <div className="px-6 pb-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold">{t("brand")}</p>
        <p className="font-display text-2xl font-bold text-ink">{t("console")}</p>
      </div>
      <nav className="flex-1 px-3" aria-label={t("mobile_nav")}>
        <Reorder.Group as="div" axis="y" values={groups} onReorder={(g: AdminNavGroup[]) => setGroups(g, false)} className="space-y-6">
          {groups.map((g, i) => (
            <GroupBlock key={g.key} group={g} index={i} count={groups.length} />
          ))}
        </Reorder.Group>
        <ArrangeControls className="mt-6 px-3" />
        <FondSelector />
      </nav>
      <div className="px-6 pt-4 text-[10px] font-mono uppercase tracking-[0.3em] text-ink/50">
        {t("version", { year: new Date().getFullYear() })}
      </div>
    </aside>
  );
}
