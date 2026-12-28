"use server";

// Raison, visite d'estimation et rapport ecrit (27 dec. 2026). Chaque action
// verifie la session admin en premier et relit la demande en base : le blocage
// du rapport (raison absente, demande non payee) est controle ici, pas
// seulement a l'ecran, et l'envoi est reserve en base avant l'e-mail
// (lib/estimation/envoi-unique.ts). Aucune facture n'est creee par l'admin :
// elle vient de la comptabilite.
import { revalidatePath } from "next/cache";
import { requireAdmin, type RequireAdminResult } from "@/lib/admin/require-admin";
import { accordDemande } from "@/lib/email/accord-demande";
import { emailClient } from "@/lib/email/layout";
import { sendMail, type SendMailResult } from "@/lib/email/smtp";
import { chargerDossier, type DossierAvis } from "@/lib/estimation/avis-serveur";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { conclureEnvoi, passerEnvoi, reserverEnvoi, type Refus } from "@/lib/estimation/envoi-unique";
import { nettoyerNumeroFacture } from "@/lib/estimation/facturation";
import { lireVisite, RAISONS, type VisiteDemandee } from "@/lib/estimation/tarifs-visite";
import { changerDemande, lireSuivi, rapportBloque, type EtatFacturation, type EtatVisite, type SuiviVisite } from "@/lib/estimation/visite-suivi";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type ReponseVisite = { ok: true } | Refus;
/** Limite de Vercel : 4,5 Mo par requete, donc 4 Mo pour le fichier. */
const POIDS_MAX = 4 * 1024 * 1024;

type Admin = Extract<RequireAdminResult, { ok: true }>;
type Prete ={ ok: true; qui: string | undefined; d: DossierAvis; visite: VisiteDemandee; suivi: SuiviVisite } | Refus;
/** `admin` : session deja verifiee par l'action qui appelle. */
async function preparer(admin: Admin, id: string, besoinBase: boolean): Promise<Prete> {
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

/**
 * Un choix de Julien, avec sa ligne de journal, par la fonction unique de la
 * base (changerDemande). `vu` : l'etat que l'ecran montrait. Si un autre onglet
 * a change la demande entre-temps, rien n'est ecrit et l'ecran le dit.
 * `admin` : session deja verifiee par l'action qui appelle.
 */
async function choisir(admin: Admin, id: string, quoi: Parameters<typeof changerDemande>[2], vu: string, nouveau: string, trace: string, numero: string | null = null): Promise<ReponseVisite> {
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const refus = await changerDemande(supabaseService(), id, quoi, String(vu), nouveau, numero);
  if (!refus) await logSensitive({ actor: admin.user.email, action: "settings", detail: trace, target: "estimation_requests", id });
  rafraichir(id);
  return refus ? { ok: false, erreur: refus } : { ok: true };
}

/**
 * Raison de la demande, choisie ou changee dans la liste tant que le rapport
 * ecrit n'est pas parti. Badge, taches et facturation se lisent dans la raison
 * et le journal : ils suivent tout de suite.
 */
export async function choisirRaisonAction(id: string, raison: string, vue: string): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!(RAISONS as readonly string[]).includes(raison)) return { ok: false, erreur: "valeurs" };
  return choisir(admin, id, "raison", vue, raison, "raison_choisie");
}

const TRACE_FACTURE = new Map<EtatFacturation, string>([["facturee", "visite_facturee"], ["payee", "visite_paye"], ["a_facturer", "visite_non_paye"]]);
/**
 * Facturation notee a la main par Julien, datee par la base : a facturer, puis
 * facturee avec son numero, puis payee ; retour d'un seul cran. L'ordre et le
 * numero sont controles par la base (SQL 74). Jamais pour une vente.
 */
export async function changerFacturationAction(id: string, etat: EtatFacturation, vu: EtatFacturation, numero: string | null = null): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const trace = vu === "payee" && etat === "facturee" ? "visite_paiement_retire" : TRACE_FACTURE.get(etat);
  return trace ? choisir(admin, id, "facturation", vu, etat, trace, typeof numero === "string" ? nettoyerNumeroFacture(numero.slice(0, 200)) : null) : { ok: false, erreur: "valeurs" };
}
export async function devisEnvoyeAction(id: string): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, true);
  if (!p.ok) return p;
  return p.visite.surDevis ? choisir(admin, id, "devis", "", "", "visite_devis_envoye") : { ok: false, erreur: "valeurs" };
}
const TRACE_VISITE = new Map<EtatVisite, string>([["planifiee", "visite_visite_planifiee"], ["refusee", "visite_visite_refusee"], ["a_planifier", "visite_visite_a_planifier"]]);
/** Visite demandee : planifiee, refusee, ou de nouveau a planifier. Elle quitte Aujourd'hui seulement par ce choix. */
export async function changerVisiteAction(id: string, etat: EtatVisite, vu: EtatVisite): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const trace = TRACE_VISITE.get(etat);
  return trace ? choisir(admin, id, "visite", vu, etat, trace) : { ok: false, erreur: "valeurs" };
}
/** « Confirmer le tarif accepte » : le montant que le client a accepte vaut pour cette demande, meme si le tarif du jour est autre. */
export async function confirmerTarifAction(id: string): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  return choisir(admin, id, "tarif", "", "", "visite_tarif_confirme");
}

/** Envoie au client le rapport ecrit prepare par Julien (PDF), signe, apres paiement s'il est du. Une seule fois. */
export async function envoyerRapportAction(id: string, f: FormData): Promise<ReponseVisite> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  // Base du suivi illisible : une demande payante est consideree non payee, donc bloquee.
  const p = await preparer(admin, id, false);
  if (!p.ok) return p;
  const bloque = rapportBloque(p.visite.parcours, p.suivi);
  if (bloque) return { ok: false, erreur: bloque };
  if (!p.d.demande.contact_email) return { ok: false, erreur: "sans_email" };
  if (!accordDemande(p.d.demande))return { ok: false, erreur: "sans_accord" };
  const fichier = f.get("rapport");
  if (!(fichier instanceof File) || !fichier.size) return { ok: false, erreur: "fichier" };
  if (fichier.size > POIDS_MAX) return { ok: false, erreur: "poids" };
  const pdf = Buffer.from(await fichier.arrayBuffer());
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, erreur: "fichier" };
  const m = textesEstimation(p.d.langue);
  const sb = supabaseService();
  const place = await reserverEnvoi(sb, id, "rapport");
  if (!place.ok) return place;
  // Relu une fois la place prise : la raison ou le paiement a pu changer dans un autre onglet.
  const relu = await preparer(admin, id, false);
  const change = relu.ok ? rapportBloque(relu.visite.parcours, relu.suivi) : relu.erreur;
  if (change) {
    await passerEnvoi(sb, id, "rapport", ["en_cours"], "pret");
    return { ok: false, erreur: change };
  }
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
