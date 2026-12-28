"use server";

// Ordre d'affichage des biens (21 dec. 2026) : enregistrement automatique
// apres chaque deplacement, et retour a l'ordre automatique. Garde admin en
// tete, entrees controlees, ecriture avec la session de l'administrateur
// (RLS is_mapa_admin, 20261221_ordre_affichage.sql), journal, puis
// regeneration des seules pages concernees.
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { ActionFailure, dbFailure, runAction, sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import { lireBiensDeListe } from "@/lib/admin/ordre-affichage";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { cleOrdre, estListe, lignesValides, tableOrdreAbsente, type LigneOrdre } from "@/lib/ordre-affichage";
import { logAdminAction } from "@/lib/pilotage/audit";
import { revalidateDisplayOrder } from "@/lib/revalidate-property";
import { safeError } from "@/lib/security/safe-log";

const TABLE = "ordre_affichage";
type Erreur = { code?: string | null; message?: string | null };

const refus = async (cle: "err_entree" | "err_inconnu" | "inactif") => new ActionFailure((await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ordre" }))(cle));
const echecBase = async (e: Erreur, ou: string) => (tableOrdreAbsente(e) ? refus("inactif") : dbFailure(e, `ordre:${ou}`));

/** Remplace l'ordre d'une liste. Un bien absent de `lignes` redevient « Nouveau ». */
export async function enregistrerOrdre(liste: unknown, lignes: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const { supabase, user } = admin;
  return runAction(async () => {
    const valides = estListe(liste) ? lignesValides(liste, lignes) : null;
    if (!estListe(liste) || !valides) throw await refus("err_entree");

    const { biens, erreur } = await lireBiensDeListe(supabase, liste);
    if (erreur) throw await echecBase(erreur, "biens");
    const publies = new Set(biens.map((b) => cleOrdre(b.source, b.id)));
    if (valides.some((l) => !publies.has(cleOrdre(l.source, l.item_id)))) throw await refus("err_inconnu");

    const { data: avant, error: lecture } = await supabase.from(TABLE).select("source,item_id,position,updated_at").eq("liste", liste);
    if (lecture) throw await echecBase(lecture, "lecture");

    // Lignes qui ne font plus partie de l'ordre (bien depublie, annulation).
    // Retirees avant l'ecriture : si le retrait echoue, le nouvel ordre n'est pas ecrit.
    // Si l'ecriture echoue, elles reviennent a leur place (IA77).
    const gardes = new Set(valides.map((l) => cleOrdre(l.source, l.item_id)));
    const enTrop = ((avant ?? []) as (LigneOrdre & { updated_at?: string | null })[]).filter((l) => !gardes.has(cleOrdre(l.source, l.item_id)));
    const remettre = async () => {
      if (!enTrop.length) return;
      const { error } = await supabase.from(TABLE).upsert(enTrop.map((l) => ({ liste, ...l })), { onConflict: "liste,source,item_id" });
      if (error) console.error("[admin/ordre] anciennes positions non remises", safeError(error));
    };
    for (const source of ["bien", "offmarket"] as const) {
      const ids = enTrop.filter((l) => l.source === source).map((l) => l.item_id);
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from(TABLE).delete().eq("liste", liste).eq("source", source).in("item_id", ids.slice(i, i + 100));
        if (error) {
          await remettre();
          throw await echecBase(error, "retrait");
        }
      }
    }

    const maintenant = new Date().toISOString();
    const { error: ecriture } = await supabase.from(TABLE).upsert(valides.map((l) => ({ liste, ...l, updated_at: maintenant })), { onConflict: "liste,source,item_id" });
    if (ecriture) {
      await remettre();
      throw await echecBase(ecriture, "ecriture");
    }

    await logAdminAction({ actorEmail: user.email, action: "display_order_changed", targetTable: TABLE, targetId: liste, diff: { liste, biens: valides.length } });
    revalidateDisplayOrder(liste);
    revalidatePath("/admin/properties/ordre");
  });
}

/** Efface les positions d'une liste : retour a l'ordre automatique. */
export async function reinitialiserOrdre(liste: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const { supabase, user } = admin;
  return runAction(async () => {
    if (!estListe(liste)) throw await refus("err_entree");
    const { error } = await supabase.from(TABLE).delete().eq("liste", liste);
    if (error) throw await echecBase(error, "effacement");
    await logAdminAction({ actorEmail: user.email, action: "display_order_deleted", targetTable: TABLE, targetId: liste, diff: { liste } });
    revalidateDisplayOrder(liste);
    revalidatePath("/admin/properties/ordre");
  });
}
