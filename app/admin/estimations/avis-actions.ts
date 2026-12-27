"use server";

// Avis de valeur d'une demande (A5, 27 dec. 2026). Chaque action verifie la
// session admin en premier, relit la demande et l'avis en base, puis applique
// les changements de l'ecran, bornes (lib/estimation/avis.ts). L'envoi au
// client part seulement du bouton « Valider et envoyer ».
import { revalidatePath } from "next/cache";
import type { EmailACopier, ReponseDepot } from "@/components/admin/BrouillonOutlook";
import { requireAdmin } from "@/lib/admin/require-admin";
import { deposerBrouillon } from "@/lib/email/outlook";
import { sendMail } from "@/lib/email/smtp";
import { brouillonAvis, chargerDossier, dossierModifie, mailAvis, pdfAvis, rangerAvis, rouvrirAvis, type DossierAvis } from "@/lib/estimation/avis-serveur";
import { calculerAvis } from "@/lib/estimation/avis-calcul";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type ReponseAvis = { ok: true } | { ok: false; erreur: string };
type Prepare = { ok: true; qui: string | undefined; d: DossierAvis } | { ok: false; erreur: string };

async function preparer(id: string, changements: unknown, besoinBase: boolean): Promise<Prepare> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const dossier = await chargerDossier(supabaseService(), id);
  if (!dossier?.avis) return { ok: false, erreur: "introuvable" };
  if (besoinBase && !dossier.disponible) return { ok: false, erreur: "sql70" };
  // Un avis envoye ne change plus : la base garde ce que le client a recu.
  if (besoinBase && dossier.statut === "envoye") return { ok: false, erreur: "deja_envoye" };
  const d = dossierModifie(dossier, changements);
  return d ? { ok: true, qui: admin.user.email, d } : { ok: false, erreur: "valeurs" };
}
/** Avant tout envoi ou brouillon : une adresse, un accord, une valeur. */
function pretAEnvoyer(d: DossierAvis): string | null {
  if (!d.demande.contact_email) return "sans_email";
  if (d.demande.consent === false) return "sans_accord";
  return calculerAvis(d.avis!).valeur > 0 ? null : "sans_valeur";
}
const rafraichir = (id: string) => {
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin");
};

export async function enregistrerAvisAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const p = await preparer(id, changements, true);
  if (!p.ok) return p;
  if (!(await rangerAvis(supabaseService(), p.d))) return { ok: false, erreur: "enregistrement" };
  rafraichir(id);
  return { ok: true };
}

export async function envoyerAvisAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const p = await preparer(id, changements, true);
  if (!p.ok) return p;
  const manque = pretAEnvoyer(p.d);
  if (manque) return { ok: false, erreur: manque };
  const sb = supabaseService();
  // Enregistre d'abord : ce qui part est toujours ce qui est garde.
  if (!(await rangerAvis(sb, p.d))) return { ok: false, erreur: "enregistrement" };
  const pdf = await pdfAvis(p.d).catch(() => null);
  if (!pdf) return { ok: false, erreur: "pdf" };
  // Note envoye AVANT l'envoi : un second onglet est refuse, jamais deux e-mails.
  if (!(await rangerAvis(sb, p.d, { statut: "envoye", valide: true }))) return { ok: false, erreur: "deja_envoye" };
  const envoi = await sendMail(mailAvis(p.d, pdf)).catch(() => ({ ok: false }));
  if (!envoi.ok) {
    const rouvert = await rouvrirAvis(sb, p.d);
    rafraichir(id);
    return { ok: false, erreur: rouvert ? "envoi" : "note_non_envoye" };
  }
  await logSensitive({ actor: p.qui, action: "email", detail: "avis_valeur", target: "estimation_requests", id });
  await sb.from("estimation_requests").update({ status: "avis_sent" }).eq("id", id);
  rafraichir(id);
  return { ok: true };
}

export async function brouillonAvisAction(id: string, changements: unknown): Promise<ReponseDepot> {
  const p = await preparer(id, changements, true);
  if (!p.ok) return p;
  const manque = pretAEnvoyer(p.d);
  if (manque) return { ok: false, erreur: manque };
  const sb = supabaseService();
  if (!(await rangerAvis(sb, p.d))) return { ok: false, erreur: "enregistrement" };
  const pdf = await pdfAvis(p.d).catch(() => null);
  if (!pdf) return { ok: false, erreur: "pdf" };
  const r = await deposerBrouillon(brouillonAvis(p.d, pdf));
  if (!r.ok) return { ok: false, erreur: r.raison };
  await logSensitive({ actor: p.qui, action: "email", detail: "brouillon_outlook", target: "estimation_requests", id });
  await rangerAvis(sb, p.d, { statut: "brouillon_outlook", valide: true });
  rafraichir(id);
  return { ok: true };
}

/** E-mail mis en forme, a copier dans Outlook (le PDF se telecharge a part). */
export async function emailAvisAction(id: string, changements: unknown): Promise<EmailACopier> {
  const p = await preparer(id, changements, false);
  if (!p.ok) return p;
  const e = brouillonAvis(p.d);
  return { ok: true, to: e.to, objet: e.objet, html: e.html, text: e.text };
}

/** Avis envoye par Julien depuis Outlook : la demande n'attend plus. */
export async function marquerEnvoyeAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const p = await preparer(id, changements, true);
  if (!p.ok) return p;
  const sb = supabaseService();
  if (!(await rangerAvis(sb, p.d, { statut: "envoye", valide: true }))) return { ok: false, erreur: "enregistrement" };
  await sb.from("estimation_requests").update({ status: "avis_sent" }).eq("id", id);
  rafraichir(id);
  return { ok: true };
}
