"use server";

// Taches de la page Aujourd'hui (Phase B, 27 dec. 2026). Session admin
// verifiee en premier dans chaque action.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ajouterManuelle, cocherAutomatique, cocherManuelle, retirerManuelle, type ResultatTache } from "@/lib/pilotage/journee";
import { cocherEtape } from "@/lib/reseaux/semaine";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type RetourTache = ResultatTache | { ok: false; erreur: "session" };

export async function cocherTacheAction(cle: string, faite: boolean): Promise<RetourTache> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (typeof cle !== "string") return { ok: false, erreur: "introuvable" };
  const sb = supabaseService();
  const [genre, id] = [cle.slice(0, cle.indexOf(":")), cle.slice(cle.indexOf(":") + 1)];
  let r: ResultatTache;
  if (genre === "main") r = await cocherManuelle(sb, id, faite === true);
  // Publication du calendrier : la coche vaut l'etape « publier », une seule verite.
  else if (genre === "publi" && isRowId(id)) {
    const e = await cocherEtape(sb, id, "publier", faite === true);
    r = e.ok ? { ok: true } : { ok: false, erreur: e.erreur === "introuvable" ? "introuvable" : "enregistrement" };
  } else r = await cocherAutomatique(sb, cle, faite === true);
  if (r.ok) revalidatePath("/admin");
  return r;
}

export async function ajouterTacheAction(texte: string): Promise<RetourTache> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const r = await ajouterManuelle(supabaseService(), texte);
  if (r.ok) revalidatePath("/admin");
  return r;
}

export async function retirerTacheAction(id: string): Promise<RetourTache> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const r = await retirerManuelle(supabaseService(), id);
  if (r.ok) revalidatePath("/admin");
  return r;
}
