"use server";

// Envoi « non confirme » d'un e-mail valide par Julien (27 dec. 2026) : avis,
// rapport, affinage, relances des vendeurs et du CRM. Julien regarde dans
// Outlook, puis choisit « Il est bien parti » ou « Rien n'est parti, autoriser
// un nouvel envoi » (une seule fois). La base ecrit le choix et sa ligne de
// journal ensemble (lib/estimation/envoi-unique.ts, trancherEnvoi).
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { chargerDossier, noterAvisParti } from "@/lib/estimation/avis-serveur";
import { estGenreEnvoi, trancherEnvoi, type EvenementEnvoi, type GenreEnvoi, type Refus } from "@/lib/estimation/envoi-unique";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

/** `id` : la demande d'estimation, ou le contact pour une relance du CRM (« crm_... »). */
export async function trancherEnvoiAction(id: string, genre: GenreEnvoi, choix: EvenementEnvoi): Promise<{ ok: true } | Refus> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  if (!estGenreEnvoi(genre) || (choix !== "confirme_parti" && choix !== "rouvert")) return { ok: false, erreur: "valeurs" };
  const sb = supabaseService();
  let r = await trancherEnvoi(sb, id, genre, choix);
  if (r.ok) {
    const famille = genre.startsWith("relance_") || genre.startsWith("crm_") ? "relance" : genre;
    await logSensitive({ actor: admin.user.email, action: "settings", detail: `${famille}_${choix}`, target: genre.startsWith("crm_") ? "crm_contacts" : "estimation_requests", id });
    // Avis bien parti : le contenu deja garde est celui que le client a recu, la demande n'attend plus.
    if (genre === "avis" && choix === "confirme_parti") {
      const d = await chargerDossier(sb, id);
      if (!(d?.avis && (await noterAvisParti(sb, d)))) r = { ok: false, erreur: "statut" };
    }
  }
  if (!genre.startsWith("crm_")) revalidatePath(`/admin/estimations/${id}`);
  for (const page of ["/admin/estimations", "/admin/vendeurs", "/admin/contacts", "/admin"]) revalidatePath(page);
  return r;
}
