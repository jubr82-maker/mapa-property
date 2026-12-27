"use server";

// Vendeurs de l'estimateur (25 dec. 2026) : statut, relance validee ou
// ecartee. Chaque action verifie l'admin EN PREMIER.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estUuid } from "@/lib/crm/contacts-outils";
import { changerStatut, ecarterRelance, envoyerRelance, estStatutVendeur, PALIERS, type Palier } from "@/lib/crm/vendeurs";
import { ecarterRelanceCrm, envoyerRelanceCrm, estPalierCrm, marquerPartiAilleurs } from "@/lib/crm/vendeurs-crm";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type Retour = { ok: true } | { ok: false; erreur: string };
const estPalier = (v: unknown): v is Palier => (PALIERS as readonly unknown[]).includes(v);
const PEUT_ETRE_PARTIE: ReadonlySet<string> = new Set(["ok", "non_confirme", "parti_non_note"]);
const qui = (e: string | null | undefined) => e ?? "inconnu";

export async function statutAction(id: string, statut: string): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id) || !estStatutVendeur(statut)) return { ok: false, erreur: "invalide" };
  const r = await changerStatut(supabaseService(), id, statut, qui(admin.user.email));
  revalidatePath("/admin/vendeurs");
  revalidatePath("/admin/contacts");
  return r === "ok" ? { ok: true } : { ok: false, erreur: r };
}

export async function envoyerRelanceAction(a: { id: string; palier: string; objet: string; corps: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!a || !estUuid(a.id) || !estPalier(a.palier) || typeof a.objet !== "string" || typeof a.corps !== "string") return { ok: false, erreur: "invalide" };
  const r = await envoyerRelance(supabaseService(), { id: a.id, palier: a.palier, objet: a.objet, corps: a.corps, qui: qui(admin.user.email) });
  // Non confirme : l'e-mail est peut-etre parti, donc note au journal. La relance
  // passe dans « Relances a verifier », avec les deux boutons.
  if (PEUT_ETRE_PARTIE.has(r)) await logSensitive({ actor: admin.user.email, action: "email", target: "estimation_requests", count: 1 });
  revalidatePath("/admin/vendeurs");
  return r === "ok" ? { ok: true } : { ok: false, erreur: r };
}

export async function ecarterRelanceAction(id: string, palier: string): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id) || !estPalier(palier)) return { ok: false, erreur: "invalide" };
  const ok = await ecarterRelance(supabaseService(), id, palier, qui(admin.user.email));
  revalidatePath("/admin/vendeurs");
  return ok ? { ok: true } : { ok: false, erreur: "echec" };
}

// ------------------------------------------------ vendeurs du CRM (D3)

/** « Parti ailleurs » sur une fiche contact vendeur ou bailleur. */
export async function partiAilleursAction(contactId: string, parti: boolean): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(contactId)) return { ok: false, erreur: "invalide" };
  const r = await marquerPartiAilleurs(supabaseService(), contactId, parti === true, qui(admin.user.email));
  revalidatePath("/admin/vendeurs");
  revalidatePath("/admin/contacts");
  return r === "ok" ? { ok: true } : { ok: false, erreur: r };
}

export async function envoyerRelanceCrmAction(a: { id: string; palier: string; objet: string; corps: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!a || !estUuid(a.id) || !estPalierCrm(a.palier) || typeof a.objet !== "string" || typeof a.corps !== "string") return { ok: false, erreur: "invalide" };
  const r = await envoyerRelanceCrm(supabaseService(), { contactId: a.id, palier: a.palier, objet: a.objet, corps: a.corps, qui: qui(admin.user.email) });
  if (PEUT_ETRE_PARTIE.has(r)) await logSensitive({ actor: admin.user.email, action: "email", target: "crm_contacts", count: 1 });
  revalidatePath("/admin/vendeurs");
  return r === "ok" ? { ok: true } : { ok: false, erreur: r };
}

export async function ecarterRelanceCrmAction(id: string, palier: string): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(id) || !estPalierCrm(palier)) return { ok: false, erreur: "invalide" };
  const ok = await ecarterRelanceCrm(supabaseService(), id, palier, qui(admin.user.email));
  revalidatePath("/admin/vendeurs");
  return ok ? { ok: true } : { ok: false, erreur: "echec" };
}
