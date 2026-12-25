"use server";

// Alertes de securite (25 dec. 2026) : « Vu », « Resolu », alerte d'essai et
// appareils inscrits. Chaque action verifie l'admin EN PREMIER.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estUuid } from "@/lib/crm/contacts-outils";
import { inscrireAppareil, retirerAppareil } from "@/lib/push/envoi";
import { marquerResolu, marquerVu, ouvrirAlerte, PAGE_ALERTES } from "@/lib/security/alertes-suivi";

export type Resultat = { ok: true } | { ok: false; erreur: "interdit" | "invalide" | "note" | "echec" };
const qui = (email: string | null | undefined) => email ?? "inconnu";
const fin = (ok: boolean): Resultat => {
  revalidatePath(PAGE_ALERTES, "layout");
  return ok ? { ok: true } : { ok: false, erreur: "echec" };
};

export async function vuAction(id: string): Promise<Resultat> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id)) return { ok: false, erreur: "invalide" };
  return fin(await marquerVu(id, qui(admin.user.email)));
}

export async function resoluAction(id: string, note: string): Promise<Resultat> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id) || typeof note !== "string") return { ok: false, erreur: "invalide" };
  const r = await marquerResolu(id, qui(admin.user.email), note);
  return r === "note" ? { ok: false, erreur: "note" } : fin(r === "ok");
}

export async function essaiAction(): Promise<Resultat> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  return fin((await ouvrirAlerte("essai")) !== null);
}

export async function inscrireAppareilAction(a: { endpoint: string; p256dh: string; auth: string; nom: string }): Promise<Resultat> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!a || !admin.user.email) return { ok: false, erreur: "invalide" };
  return fin(await inscrireAppareil(admin.user.email, a));
}

export async function retirerAppareilAction(id: string): Promise<Resultat> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id)) return { ok: false, erreur: "invalide" };
  return fin(await retirerAppareil(id));
}
