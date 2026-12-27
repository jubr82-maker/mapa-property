"use server";

// Calendrier de la semaine (D3, 27 dec. 2026). Chaque action verifie la session
// admin en premier. Rien n'est envoye a un reseau social.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ajouterPublication, cocherEtape, noterResultat, retirerPublication, type Etape, type ResultatSemaine } from "@/lib/reseaux/semaine";
import { supabaseService } from "@/lib/supabase-service";

export type RetourSemaine = ResultatSemaine | { ok: false; erreur: "session" };
export type SaisiePublication = { titre: string; quiz_id: string | null; format: string; langue: string; mode: string; jour: string; heure: string };

/** Pages a relire apres un changement reussi. */
function rafraichir(r: ResultatSemaine): ResultatSemaine {
  if (r.ok) {
    revalidatePath("/admin/reseaux/semaine");
    revalidatePath("/admin/reseaux-leads");
    revalidatePath("/admin");
  }
  return r;
}

export async function ajouterPublicationAction(saisie: SaisiePublication): Promise<RetourSemaine> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  return rafraichir(await ajouterPublication(supabaseService(), saisie));
}
export async function etapeAction(id: string, etape: Etape, faite: boolean): Promise<RetourSemaine> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  return rafraichir(await cocherEtape(supabaseService(), id, etape, faite === true));
}
export async function resultatAction(id: string, pcts: number[]): Promise<RetourSemaine> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  return rafraichir(await noterResultat(supabaseService(), id, pcts));
}
export async function retirerPublicationAction(id: string): Promise<RetourSemaine> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  return rafraichir(await retirerPublication(supabaseService(), id));
}
