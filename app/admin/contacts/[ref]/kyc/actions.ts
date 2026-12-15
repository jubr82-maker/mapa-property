"use server";

// Fiche client KYC en 4 etapes (15 dec. 2026) : actions de l'ecran. Garde
// administrateur EN PREMIER, entrees verifiees (reference C-, action de la
// liste fermee, motif et validateur des listes fermees), puis le code
// existant (lib/crm/kyc4-serveur.ts). Codes d'erreur seulement.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { accepter, lancerTout, refuser, reponseManuelle } from "@/lib/crm/kyc4-serveur";
import { estActionKyc } from "@/lib/crm/kyc4-listes";
import { supabaseService } from "@/lib/supabase-service";

export async function kycAction(input: { reference: unknown; code: unknown; par?: unknown; validateur?: unknown; motif?: unknown }): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || !estActionKyc(input.code)) return { ok: false, erreur: "saisie" };
  const ref = input.reference;
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();
  const code = input.code;
  const r =
    code === "lancer_controles"
      ? await lancerTout(svc, qui, ref)
      : code === "accepter"
        ? await accepter(svc, qui, ref, input.par, input.validateur)
        : code === "refuser"
          ? await refuser(svc, qui, ref, input.motif, input.validateur)
          : await reponseManuelle(svc, qui, ref, code);
  revalidatePath(`/admin/contacts/${ref}/kyc`, "layout");
  revalidatePath(`/admin/contacts/${ref}`);
  return r.ok ? { ok: true } : { ok: false, erreur: r.erreur };
}
