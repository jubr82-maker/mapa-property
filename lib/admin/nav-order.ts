// Ordre du menu de l'admin choisi par chaque administrateur (etape 1C, dec.
// 2026). Module pur, partage par le serveur (lecture, enregistrement) et les
// composants du menu (glisser-deposer, fleches). Enregistre en JSON dans
// public.admin_nav_prefs (SQL 47), une ligne par adresse e-mail de connexion.
//
// Regles : un module ajoute plus tard dans le code et absent de l'ordre
// enregistre apparait a la fin de son groupe d'origine ; un module ou un
// groupe disparu est ignore ; un ordre illisible donne l'ordre d'origine.
import { ADMIN_NAV_GROUPS, type AdminNavGroup, type AdminNavItem } from "@/components/admin/admin-nav";

export type NavOrder = { groups: { key: string; items: string[] }[] };

/** Ordre d'origine (celui du code). */
export function defaultNavOrder(): NavOrder {
  return { groups: ADMIN_NAV_GROUPS.map((g) => ({ key: g.key, items: g.items.map((i) => i.key) })) };
}

/** Garde seulement des cles connues, une seule fois chacune ; null si rien d'utilisable. */
export function sanitizeNavOrder(raw: unknown): NavOrder | null {
  if (!raw || typeof raw !== "object") return null;
  const groups = (raw as { groups?: unknown }).groups;
  if (!Array.isArray(groups)) return null;
  const knownGroups = new Set(ADMIN_NAV_GROUPS.map((g) => g.key));
  const knownItems = new Set(ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.key)));
  const seenGroups = new Set<string>();
  const seenItems = new Set<string>();
  const out: NavOrder = { groups: [] };
  for (const g of groups.slice(0, 20)) {
    const key = (g as { key?: unknown })?.key;
    const items = (g as { items?: unknown })?.items;
    if (typeof key !== "string" || !knownGroups.has(key) || seenGroups.has(key) || !Array.isArray(items)) continue;
    seenGroups.add(key);
    const list: string[] = [];
    for (const i of items.slice(0, 100)) {
      if (typeof i !== "string" || !knownItems.has(i) || seenItems.has(i)) continue;
      seenItems.add(i);
      list.push(i);
    }
    out.groups.push({ key, items: list });
  }
  return out.groups.length ? out : null;
}

/** Menu dans l'ordre enregistre, complete par les groupes et modules absents. */
export function applyNavOrder(raw: unknown): AdminNavGroup[] {
  const order = sanitizeNavOrder(raw);
  if (!order) return ADMIN_NAV_GROUPS;
  const itemByKey = new Map<string, AdminNavItem>(ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i] as const)));
  const placed = new Set(order.groups.flatMap((g) => g.items));
  const groups: AdminNavGroup[] = order.groups.map((g) => ({ key: g.key, items: g.items.map((k) => itemByKey.get(k)!).filter(Boolean) }));
  // Groupes absents de l'ordre enregistre : a la fin, dans l'ordre d'origine.
  for (const g of ADMIN_NAV_GROUPS) if (!groups.some((x) => x.key === g.key)) groups.push({ key: g.key, items: [] });
  // Modules absents : a la fin de leur groupe d'origine.
  for (const g of ADMIN_NAV_GROUPS) {
    const target = groups.find((x) => x.key === g.key)!;
    for (const i of g.items) if (!placed.has(i.key)) target.items.push(i);
  }
  return groups;
}

/** Ordre (cles seulement) d'un menu affiche. */
export function orderOf(groups: AdminNavGroup[]): NavOrder {
  return { groups: groups.map((g) => ({ key: g.key, items: g.items.map((i) => i.key) })) };
}

/** Meme ordre que celui du code ? */
export function isDefaultOrder(order: NavOrder): boolean {
  return JSON.stringify(order) === JSON.stringify(defaultNavOrder());
}

/**
 * Fleche monter (-1) ou descendre (+1) d'un module. En haut de son groupe, il
 * passe a la fin du groupe precedent ; en bas, au debut du groupe suivant.
 */
export function moveItem(groups: AdminNavGroup[], itemKey: string, dir: -1 | 1): AdminNavGroup[] {
  const gi = groups.findIndex((g) => g.items.some((i) => i.key === itemKey));
  if (gi < 0) return groups;
  const next = groups.map((g) => ({ ...g, items: [...g.items] }));
  const list = next[gi].items;
  const ii = list.findIndex((i) => i.key === itemKey);
  const target = ii + dir;
  if (target >= 0 && target < list.length) {
    [list[ii], list[target]] = [list[target], list[ii]];
    return next;
  }
  const ng = gi + dir;
  if (ng < 0 || ng >= next.length) return groups;
  const [item] = list.splice(ii, 1);
  if (dir < 0) next[ng].items.push(item);
  else next[ng].items.unshift(item);
  return next;
}

/** Fleche monter (-1) ou descendre (+1) d'un groupe entier. */
export function moveGroup(groups: AdminNavGroup[], groupKey: string, dir: -1 | 1): AdminNavGroup[] {
  const gi = groups.findIndex((g) => g.key === groupKey);
  const target = gi + dir;
  if (gi < 0 || target < 0 || target >= groups.length) return groups;
  const next = [...groups];
  [next[gi], next[target]] = [next[target], next[gi]];
  return next;
}

/** Glisser-deposer d'un module vers un autre groupe, a une position donnee. */
export function moveItemTo(groups: AdminNavGroup[], itemKey: string, groupKey: string, index: number): AdminNavGroup[] {
  const from = groups.findIndex((g) => g.items.some((i) => i.key === itemKey));
  const to = groups.findIndex((g) => g.key === groupKey);
  if (from < 0 || to < 0) return groups;
  const next = groups.map((g) => ({ ...g, items: [...g.items] }));
  const fi = next[from].items.findIndex((i) => i.key === itemKey);
  const [item] = next[from].items.splice(fi, 1);
  const list = next[to].items;
  list.splice(Math.max(0, Math.min(index, list.length)), 0, item);
  return next;
}

/** Remplace la liste des modules d'un groupe (glisser-deposer dans le groupe). */
export function setGroupItems(groups: AdminNavGroup[], groupKey: string, items: AdminNavItem[]): AdminNavGroup[] {
  return groups.map((g) => (g.key === groupKey ? { ...g, items } : g));
}
