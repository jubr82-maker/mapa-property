"use server";

// Actions du briefing (janv. 2027). Session admin verifiee en premier. Rien
// n'est envoye a personne : « Plus tard » note une cle sans nom pour la
// journee, et le nombre de jours avant une relance est un simple reglage.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { CLE_RELANCE, cleCarte, cleRemise, seuilRelance, seuilValable } from "@/lib/admin2027/briefing";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { luxembourgIsoDate } from "@/lib/datetime";
import { chargerReglages, ecrireReglage } from "@/lib/estimation/avis-donnees";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type RetourBriefing = { ok: true } | { ok: false; erreur: "session" | "valeur" | "sql70" | "sql71" | "enregistrement" };

/** Remet une carte a demain, ou annule ce choix. */
export async function plusTardAction(cle: string, demain: boolean): Promise<RetourBriefing> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!cleCarte(cle)) return { ok: false, erreur: "valeur" };
  const sb = supabaseService();
  const maintenant = new Date();
  const ligne = { cle: cleRemise(cle), jour: luxembourgIsoDate(maintenant) };
  const { error } =
    demain === true
      ? await sb.from("admin_taches_cochees").upsert({ ...ligne, coche_le: maintenant.toISOString() }, { onConflict: "cle,jour" })
      : await sb.from("admin_taches_cochees").delete().eq("cle", ligne.cle).eq("jour", ligne.jour);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql71" : "enregistrement" };
  revalidatePath("/admin");
  return { ok: true };
}

/** Nombre de jours sans reponse avant de proposer une relance de vendeur. */
export async function changerSeuilRelanceAction(jours: number): Promise<RetourBriefing> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!seuilValable(jours)) return { ok: false, erreur: "valeur" };
  const sb = supabaseService();
  const { reglages, disponible, panne } = await chargerReglages(sb);
  if (!disponible) return { ok: false, erreur: "sql70" };
  if (panne) return { ok: false, erreur: "enregistrement" };
  const ancienne = seuilRelance(reglages.divers[CLE_RELANCE]);
  if (ancienne !== jours) {
    const r = await ecrireReglage(sb, "divers", CLE_RELANCE, jours, null, ancienne);
    if (!r.ok) return { ok: false, erreur: "enregistrement" };
    await logSensitive({ actor: admin.user.email, action: "settings", detail: "reglages_prix", target: "reglages_prix", count: 1 });
  }
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  return { ok: true };
}
