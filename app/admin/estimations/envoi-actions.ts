"use server";

// Envoi « non confirme » de l'avis ou du rapport (27 dec. 2026) : Julien
// regarde dans Outlook, puis choisit « Il est bien parti » ou « Rien n'est
// parti, autoriser un nouvel envoi » (une seule fois). Chaque choix est date
// dans le journal des envois (lib/estimation/envoi-unique.ts, trancherEnvoi).
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { chargerDossier, noterAvisParti } from "@/lib/estimation/avis-serveur";
import { trancherEnvoi, type EvenementEnvoi, type GenreEnvoi, type Refus } from "@/lib/estimation/envoi-unique";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export async function trancherEnvoiAction(id: string, genre: GenreEnvoi, choix: EvenementEnvoi): Promise<{ ok: true } | Refus> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  if ((genre !== "avis" && genre !== "rapport") || (choix !== "confirme_parti" && choix !== "rouvert")) return { ok: false, erreur: "valeurs" };
  const sb = supabaseService();
  let r = await trancherEnvoi(sb, id, genre, choix);
  const applique = r.ok || r.erreur === "journal";
  if (applique) await logSensitive({ actor: admin.user.email, action: "settings", detail: `${genre}_${choix}`, target: "estimation_requests", id });
  // Avis bien parti : le contenu deja garde est celui que le client a recu, la demande n'attend plus.
  if (applique && genre === "avis" && choix === "confirme_parti") {
    const d = await chargerDossier(sb, id);
    if (!(d?.avis && (await noterAvisParti(sb, d))) && r.ok) r = { ok: false, erreur: "statut" };
  }
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin/estimations");
  revalidatePath("/admin");
  return r;
}
