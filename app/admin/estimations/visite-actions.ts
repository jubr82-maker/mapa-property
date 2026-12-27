"use server";

// Visite d'estimation et rapport ecrit (27 dec. 2026). Chaque action verifie
// la session admin en premier et relit la demande en base : le blocage du
// rapport non paye est controle ici, pas seulement a l'ecran. Aucune facture
// n'est creee par l'admin : elle vient de la comptabilite.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { emailClient } from "@/lib/email/layout";
import { sendMail } from "@/lib/email/smtp";
import { chargerDossier, type DossierAvis } from "@/lib/estimation/avis-serveur";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { lireVisite, type VisiteDemandee } from "@/lib/estimation/tarifs-visite";
import { lireSuivi, noterVisite, rapportBloque, type EvenementVisite, type SuiviVisite } from "@/lib/estimation/visite-suivi";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type ReponseVisite = { ok: true } | { ok: false; erreur: string };
/** Limite de Vercel : 4,5 Mo par requete, donc 4 Mo pour le fichier. */
const POIDS_MAX = 4 * 1024 * 1024;

type Prete = { ok: true; qui: string | undefined; d: DossierAvis; visite: VisiteDemandee; suivi: SuiviVisite } | { ok: false; erreur: string };
async function preparer(id: string, besoinBase: boolean): Promise<Prete> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const sb = supabaseService();
  const [d, suivi] = await Promise.all([chargerDossier(sb, id), lireSuivi(sb, id)]);
  if (!d) return { ok: false, erreur: "introuvable" };
  if (besoinBase && !suivi.disponible) return { ok: false, erreur: "sql74" };
  return { ok: true, qui: admin.user.email, d, visite: lireVisite(d.demande.inputs), suivi };
}

async function noter(id: string, evenement: EvenementVisite, permis: (p: Extract<Prete, { ok: true }>) => boolean): Promise<ReponseVisite> {
  const p = await preparer(id, true);
  if (!p.ok) return p;
  if (!permis(p)) return { ok: false, erreur: "valeurs" };
  if (!(await noterVisite(supabaseService(), id, evenement))) return { ok: false, erreur: "enregistrement" };
  await logSensitive({ actor: p.qui, action: "settings", detail: `visite_${evenement}`, target: "estimation_requests", id });
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin");
  return { ok: true };
}

/** Paiement note a la main par Julien, date par la base. */
export async function changerPaiementAction(id: string, paye: boolean): Promise<ReponseVisite> {
  return noter(id, paye === true ? "paye" : "non_paye", (p) => p.visite.parcours === "convenance" && p.suivi.paye !== (paye === true));
}
export async function devisEnvoyeAction(id: string): Promise<ReponseVisite> {
  return noter(id, "devis_envoye", (p) => p.visite.surDevis);
}

/** Envoie au client le rapport ecrit prepare par Julien (PDF), signe, apres paiement s'il est du. */
export async function envoyerRapportAction(id: string, f: FormData): Promise<ReponseVisite> {
  // Base du suivi illisible : une demande payante est consideree non payee, donc bloquee.
  const p = await preparer(id, false);
  if (!p.ok) return p;
  if (rapportBloque(p.visite.parcours, p.suivi)) return { ok: false, erreur: "non_paye" };
  if (!p.d.demande.contact_email) return { ok: false, erreur: "sans_email" };
  if (p.d.demande.consent === false) return { ok: false, erreur: "sans_accord" };
  const fichier = f.get("rapport");
  if (!(fichier instanceof File) || !fichier.size) return { ok: false, erreur: "fichier" };
  if (fichier.size > POIDS_MAX) return { ok: false, erreur: "poids" };
  const pdf = Buffer.from(await fichier.arrayBuffer());
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, erreur: "fichier" };
  const m = textesEstimation(p.d.langue);
  const envoi = await sendMail({
    to: p.d.demande.contact_email,
    subject: m.rapport_email.subject,
    text: emailClient({ lang: p.d.langue, corps: m.rapport_email.body, fin: m.email.signature }).text,
    corpsClient: m.rapport_email.body,
    finClient: m.email.signature,
    kind: "estimation_client",
    locale: p.d.langue,
    // Nom du fichier fixe : celui choisi par Julien pourrait citer le client.
    attachments: [{ filename: `mapa-${m.rapport_email.fichier}.pdf`, content: pdf, contentType: "application/pdf" }],
  }).catch(() => ({ ok: false }));
  if (!envoi.ok) return { ok: false, erreur: "envoi" };
  await logSensitive({ actor: p.qui, action: "email", detail: "rapport_visite", target: "estimation_requests", id });
  const note = await noterVisite(supabaseService(), id, "rapport_envoye");
  revalidatePath(`/admin/estimations/${id}`);
  return note ? { ok: true } : { ok: false, erreur: "parti_non_note" };
}
