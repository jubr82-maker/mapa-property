"use server";

// Raison, visite d'estimation et rapport ecrit (27 dec. 2026). Chaque action
// verifie la session admin en premier et relit la demande en base : le blocage
// du rapport (raison absente, demande non payee) est controle ici, pas
// seulement a l'ecran, et l'envoi est reserve en base avant l'e-mail
// (lib/estimation/envoi-unique.ts). Aucune facture n'est creee par l'admin :
// elle vient de la comptabilite.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { emailClient } from "@/lib/email/layout";
import { sendMail, type SendMailResult } from "@/lib/email/smtp";
import { chargerDossier, type DossierAvis } from "@/lib/estimation/avis-serveur";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { conclureEnvoi, lireEnvoi, noterEnvoye, refusEnvoi, reserverEnvoi, type Refus } from "@/lib/estimation/envoi-unique";
import { lireVisite, parcoursDe, RAISONS, type VisiteDemandee } from "@/lib/estimation/tarifs-visite";
import { lireSuivi, noterVisite, rapportBloque, type EtatVisite, type EvenementVisite, type SuiviVisite } from "@/lib/estimation/visite-suivi";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type ReponseVisite = { ok: true } | Refus;
/** Limite de Vercel : 4,5 Mo par requete, donc 4 Mo pour le fichier. */
const POIDS_MAX = 4 * 1024 * 1024;

type Prete = { ok: true; qui: string | undefined; d: DossierAvis; visite: VisiteDemandee; suivi: SuiviVisite } | Refus;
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
const rafraichir = (id: string) => {
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin/estimations");
  revalidatePath("/admin");
};

async function noter(id: string, evenement: EvenementVisite, permis: (p: Extract<Prete, { ok: true }>) => boolean): Promise<ReponseVisite> {
  const p = await preparer(id, true);
  if (!p.ok) return p;
  if (!permis(p)) return { ok: false, erreur: "valeurs" };
  if (!(await noterVisite(supabaseService(), id, evenement))) return { ok: false, erreur: "enregistrement" };
  await logSensitive({ actor: p.qui, action: "settings", detail: `visite_${evenement}`, target: "estimation_requests", id });
  rafraichir(id);
  return { ok: true };
}

/** Demande « A qualifier » : Julien choisit la raison dans la liste. Une raison deja connue ne change pas ici. */
export async function choisirRaisonAction(id: string, raison: string): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  if (!(RAISONS as readonly string[]).includes(raison)) return { ok: false, erreur: "valeurs" };
  const sb = supabaseService();
  // Champs lus et reecrits tels quels : ceux qui sont chiffres le restent.
  const { data } = await sb.from("estimation_requests").select("inputs").eq("id", id).maybeSingle();
  if (!data) return { ok: false, erreur: "introuvable" };
  const inputs = ((data as { inputs: Record<string, unknown> | null }).inputs ?? {}) as Record<string, unknown>;
  if (parcoursDe(inputs.delaiVente)) return { ok: false, erreur: "valeurs" };
  const { error } = await sb.from("estimation_requests").update({ inputs: { ...inputs, delaiVente: raison } }).eq("id", id);
  if (error) return { ok: false, erreur: "enregistrement" };
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "raison_choisie", target: "estimation_requests", id });
  rafraichir(id);
  return { ok: true };
}

/** Paiement note a la main par Julien, date par la base. */
export async function changerPaiementAction(id: string, paye: boolean): Promise<ReponseVisite> {
  return noter(id, paye === true ? "paye" : "non_paye", (p) => p.visite.parcours === "convenance" && p.suivi.paye !== (paye === true));
}
export async function devisEnvoyeAction(id: string): Promise<ReponseVisite> {
  return noter(id, "devis_envoye", (p) => p.visite.surDevis);
}
const EVENEMENT_VISITE = new Map<EtatVisite, EvenementVisite>([["planifiee", "visite_planifiee"], ["refusee", "visite_refusee"], ["a_planifier", "visite_a_planifier"]]);
/** Visite demandee : planifiee, refusee, ou de nouveau a planifier. Elle quitte Aujourd'hui seulement par ce choix. */
export async function changerVisiteAction(id: string, etat: EtatVisite): Promise<ReponseVisite> {
  const evenement = EVENEMENT_VISITE.get(etat);
  if (!evenement) return { ok: false, erreur: "valeurs" };
  return noter(id, evenement, (p) => p.visite.demandee && p.suivi.visite !== etat);
}

/** Envoie au client le rapport ecrit prepare par Julien (PDF), signe, apres paiement s'il est du. Une seule fois. */
export async function envoyerRapportAction(id: string, f: FormData): Promise<ReponseVisite> {
  // Base du suivi illisible : une demande payante est consideree non payee, donc bloquee.
  const p = await preparer(id, false);
  if (!p.ok) return p;
  const bloque = rapportBloque(p.visite.parcours, p.suivi);
  if (bloque) return { ok: false, erreur: bloque };
  if (!p.d.demande.contact_email) return { ok: false, erreur: "sans_email" };
  if (p.d.demande.consent === false) return { ok: false, erreur: "sans_accord" };
  const fichier = f.get("rapport");
  if (!(fichier instanceof File) || !fichier.size) return { ok: false, erreur: "fichier" };
  if (fichier.size > POIDS_MAX) return { ok: false, erreur: "poids" };
  const pdf = Buffer.from(await fichier.arrayBuffer());
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, erreur: "fichier" };
  const m = textesEstimation(p.d.langue);
  const sb = supabaseService();
  const place = await reserverEnvoi(sb, id, "rapport");
  if (!place.ok) return place;
  const envoi: SendMailResult = await sendMail({
    to: p.d.demande.contact_email,
    subject: m.rapport_email.subject,
    text: emailClient({ lang: p.d.langue, corps: m.rapport_email.body, fin: m.email.signature }).text,
    corpsClient: m.rapport_email.body,
    finClient: m.email.signature,
    kind: "estimation_client",
    locale: p.d.langue,
    // Nom du fichier fixe : celui choisi par Julien pourrait citer le client.
    attachments: [{ filename: `mapa-${m.rapport_email.fichier}.pdf`, content: pdf, contentType: "application/pdf" }],
    unique: true,
  }).catch(() => ({ ok: false, incertain: true }));
  const fin = await conclureEnvoi(sb, id, "rapport", envoi);
  if (envoi.ok) await logSensitive({ actor: p.qui, action: "email", detail: "rapport_visite", target: "estimation_requests", id });
  rafraichir(id);
  return fin;
}

/** Envoi du rapport non confirme : Julien a verifie que le client l'a, ou l'a envoye lui-meme. */
export async function marquerRapportEnvoyeAction(id: string): Promise<ReponseVisite> {
  const p = await preparer(id, true);
  if (!p.ok) return p;
  const bloque = rapportBloque(p.visite.parcours, p.suivi);
  if (bloque) return { ok: false, erreur: bloque };
  const sb = supabaseService();
  const e = await lireEnvoi(sb, id, "rapport");
  if (e.etat !== "en_cours") return refusEnvoi(e) ?? { ok: false, erreur: "valeurs" };
  if (!(await noterEnvoye(sb, id, "rapport"))) return { ok: false, erreur: "enregistrement" };
  await logSensitive({ actor: p.qui, action: "settings", detail: "rapport_note_envoye", target: "estimation_requests", id });
  rafraichir(id);
  return { ok: true };
}
