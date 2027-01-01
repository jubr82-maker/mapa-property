"use server";

// Apparence du nouvel admin (janv. 2027) : theme et barre repliee, gardes dans
// deux cookies lus par le serveur au chargement. Le navigateur n'ecrit ni ne
// lit jamais de cookie (scripts/test-etape1-entetes.mts). Aucune donnee
// personnelle, aucun droit : les gardes de l'admin ne changent pas.
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/admin/require-admin";
import { COOKIE_ACTIF, COOKIE_REPLI, COOKIE_THEME, DUREE_COOKIE, estTheme } from "@/lib/admin2027/themes";

export type ReponseApparence = { ok: true } | { ok: false; erreur: "session" | "valeur" };

const OPTIONS = { path: "/admin", maxAge: DUREE_COOKIE, sameSite: "lax", secure: true, httpOnly: true } as const;

/** Nouvel ou ancien tableau de bord, sur cet appareil seulement. */
export async function activerA27Action(actif: boolean): Promise<ReponseApparence> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (typeof actif !== "boolean") return { ok: false, erreur: "valeur" };
  (await cookies()).set(COOKIE_ACTIF, actif ? "1" : "0", OPTIONS);
  return { ok: true };
}

export async function retenirThemeAction(theme: string): Promise<ReponseApparence> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!estTheme(theme)) return { ok: false, erreur: "valeur" };
  (await cookies()).set(COOKIE_THEME, theme, OPTIONS);
  return { ok: true };
}

export async function retenirRepliAction(repliee: boolean): Promise<ReponseApparence> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (typeof repliee !== "boolean") return { ok: false, erreur: "valeur" };
  (await cookies()).set(COOKIE_REPLI, repliee ? "1" : "0", OPTIONS);
  return { ok: true };
}
