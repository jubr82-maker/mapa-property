"use server";

// Avis de valeur d'une demande (A5, 27 dec. 2026). Chaque action verifie la
// session admin en premier, relit la demande et l'avis en base, puis applique
// les changements de l'ecran, bornes (lib/estimation/avis.ts). L'envoi au
// client part seulement du bouton « Valider et envoyer », et une seule fois :
// l'envoi est reserve en base avant l'e-mail (lib/estimation/envoi-unique.ts).
// Demande sans raison (« A qualifier ») : rien ne part, rien n'est prepare.
import { revalidatePath } from "next/cache";
import { requireAdmin, type RequireAdminResult } from "@/lib/admin/require-admin";
import { siDefinitif } from "@/lib/documents/texte-provisoire";
import { accordDemande } from "@/lib/email/accord-demande";
import { deposerBrouillon } from "@/lib/email/outlook";
import { sendMail, type SendMailResult } from "@/lib/email/smtp";
import { attendTarifs, brouillonAvis, chargerDossier, dossierModifie, mailAvis, noterAvisParti, pdfAvis, rangerAvis, type DossierAvis } from "@/lib/estimation/avis-serveur";
import { calculerAvis } from "@/lib/estimation/avis-calcul";
import { conclureEnvoi, envoiDeAvis, envoiInterrompu, lireEnvoi, noterEnvoye, passerEnvoi, quandEnvoye, refusEnvoi, reserverEnvoi, trancherEnvoi, type Envoi, type Refus } from "@/lib/estimation/envoi-unique";
import { parcoursDe } from "@/lib/estimation/tarifs-visite";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { isRowId } from "@/lib/validators/input";

export type ReponseAvis = { ok: true } | Refus;
type Admin = Extract<RequireAdminResult, { ok: true }>;
type Prepare ={ ok: true; qui: string | undefined; d: DossierAvis; envoi: Envoi } | Refus;

/** `admin` : session deja verifiee par l'action qui appelle. */
async function preparer(admin: Admin, id: string, changements: unknown): Promise<Prepare> {
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const sb = supabaseService();
  const [dossier, lu] = await Promise.all([chargerDossier(sb, id), lireEnvoi(sb, id, "avis")]);
  if (!dossier?.avis) return { ok: false, erreur: "introuvable" };
  const envoi = envoiDeAvis(lu, dossier.statut, dossier.valideLe);
  // Un avis envoye ne change plus et ne repart pas : la base garde ce que le client a recu.
  if (dossier.statut === "envoye") return { ok: false, erreur: "deja_envoye", quand: quandEnvoye(envoi.le ?? dossier.valideLe) };
  if (envoi.etat === "envoye") return refusEnvoi(envoi)!;
  const d = dossierModifie(dossier, changements);
  return d ? { ok: true, qui: admin.user.email, d, envoi } : { ok: false, erreur: "valeurs" };
}
/** Avant tout envoi ou brouillon : base prete, une raison, une adresse, un accord, une valeur. */
function manqueA(d: DossierAvis): Refus | null {
  const manque = !d.disponible ? "sql70"
    : !parcoursDe(d.demande.inputs?.delaiVente) ? "raison"
    : !d.demande.contact_email ? "sans_email"
    : !accordDemande(d.demande) ?"sans_accord"
    : !(calculerAvis(d.avis!).valeur > 0) ? "sans_valeur"
    // Tarifs illisibles : un e-mail qui contient un prix attend, l'avis reste dans Aujourd'hui.
    : attendTarifs(d) ? "tarifs"
    : null;
  return manque ? { ok: false, erreur: manque } : null;
}
/** PDF de l'avis, ou la raison : texte a valider (cite), sinon PDF impossible. */
async function creerPdf(d: DossierAvis): Promise<{ ok: true; valeur: Buffer } | Refus> {
  return siDefinitif(() => pdfAvis(d)).catch(() => ({ ok: false as const, erreur: "pdf" }));
}
const rafraichir = (id: string) => {
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin");
};

export async function enregistrerAvisAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, changements);
  if (!p.ok) return p;
  if (!p.d.disponible) return { ok: false, erreur: "sql70" };
  // Brouillon depose ou envoi non confirme : le contenu garde est celui que le client a, ou aura.
  if (p.envoi.disponible && p.envoi.etat !== "pret") return refusEnvoi(p.envoi)!;
  if (!(await rangerAvis(supabaseService(), p.d))) return { ok: false, erreur: "enregistrement" };
  rafraichir(id);
  return { ok: true };
}

export async function envoyerAvisAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, changements);
  if (!p.ok) return p;
  // « En cours » n'est pas un refus ici : reserverEnvoi attend la fin de l'autre envoi et donne sa date.
  const refus = manqueA(p.d) ?? (p.envoi.etat === "en_cours" ? null : refusEnvoi(p.envoi));
  if (refus) return refus;
  const sb = supabaseService();
  const cree = await creerPdf(p.d);
  if (!cree.ok) return cree;
  const pdf = cree.valeur;
  const place = await reserverEnvoi(sb, id, "avis");
  if (!place.ok) return place;
  // Enregistre d'abord : ce qui part est toujours ce qui est garde.
  if (!(await rangerAvis(sb, p.d))) {
    await passerEnvoi(sb, id, "avis", ["en_cours"], "pret");
    return { ok: false, erreur: "enregistrement" };
  }
  const envoi: SendMailResult = await sendMail({ ...mailAvis(p.d, pdf), unique: true }).catch(() => ({ ok: false, incertain: true }));
  const fin = await conclureEnvoi(sb, id, "avis", envoi);
  if (!envoi.ok) {
    rafraichir(id);
    return fin;
  }
  await logSensitive({ actor: p.qui, action: "email", detail: "avis_valeur", target: "estimation_requests", id });
  const note = await noterAvisParti(p.d);
  rafraichir(id);
  return fin.ok && !note ? { ok: false, erreur: "parti_non_note" } : fin;
}

export async function brouillonAvisAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, changements);
  if (!p.ok) return p;
  const refus = manqueA(p.d) ?? refusEnvoi(p.envoi);
  if (refus) return refus;
  const sb = supabaseService();
  const cree = await creerPdf(p.d);
  if (!cree.ok) return cree;
  const pdf = cree.valeur;
  // Meme reservation que l'envoi : jamais deux brouillons, jamais un brouillon et un envoi.
  const place = await reserverEnvoi(sb, id, "avis");
  if (!place.ok) return place;
  const garde = await rangerAvis(sb, p.d);
  const r = garde ? await deposerBrouillon(brouillonAvis(p.d, pdf)).catch(() => ({ ok: false as const, raison: "incertain" as const })) : null;
  if (!r || (!r.ok && r.raison !== "incertain")) {
    await passerEnvoi(sb, id, "avis", ["en_cours"], "pret");
    return { ok: false, erreur: r ? r.raison : "enregistrement" };
  }
  // Depot peut-etre abouti : traite comme un brouillon, le site n'envoie plus rien de lui-meme.
  await passerEnvoi(sb, id, "avis", ["en_cours"], "brouillon");
  await rangerAvis(sb, p.d, { statut: "brouillon_outlook", valide: true });
  await logSensitive({ actor: p.qui, action: "email", detail: "brouillon_outlook", target: "estimation_requests", id });
  rafraichir(id);
  return r.ok ? { ok: true } : { ok: false, erreur: "incertain" };
}

/**
 * Julien a supprime le brouillon dans Outlook sans l'envoyer : l'avis redevient
 * a faire, une seule fois, comme les autres reouvertures. La base change
 * l'envoi, le statut de l'avis et le journal ensemble (envoi_trancher, SQL 74).
 */
export async function abandonnerBrouillonAction(id: string): Promise<ReponseAvis> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const r = await trancherEnvoi(supabaseService(), id, "avis", "brouillon_abandonne");
  if (r.ok) await logSensitive({ actor: admin.user.email, action: "settings", detail: "brouillon_abandonne", target: "estimation_requests", id });
  rafraichir(id);
  return r;
}

/** E-mail mis en forme, a copier dans Outlook (le PDF se telecharge a part). Refuse si un brouillon attend deja. */
export async function emailAvisAction(id: string, changements: unknown): Promise<{ ok: true; to: string; objet: string; html: string; text: string } | Refus> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, changements);
  if (!p.ok) return p;
  if (!parcoursDe(p.d.demande.inputs?.delaiVente)) return { ok: false, erreur: "raison" };
  // Envoi non confirme, interrompu, ou brouillon : la copie sert seulement quand le site ne peut plus le rouvrir.
  const dernierRecours = envoiInterrompu(p.envoi) || ((p.envoi.etat === "non_confirme" || p.envoi.etat === "brouillon") && p.envoi.rouvertLe !== null);
  if (p.envoi.etat !== "pret" && !dernierRecours) return refusEnvoi(p.envoi)!;
  if (attendTarifs(p.d)) return { ok: false, erreur: "tarifs" };
  const e = brouillonAvis(p.d);
  return { ok: true, to: e.to, objet: e.objet, html: e.html, text: e.text };
}

/** Avis envoye par Julien depuis Outlook : la demande n'attend plus. Envoi non confirme : envoi-actions.ts. */
export async function marquerEnvoyeAction(id: string, changements: unknown): Promise<ReponseAvis> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const p = await preparer(admin, id, changements);
  if (!p.ok) return p;
  if (!p.d.disponible) return { ok: false, erreur: "sql70" };
  if (!p.envoi.disponible) return { ok: false, erreur: "sql74" };
  if (!parcoursDe(p.d.demande.inputs?.delaiVente)) return { ok: false, erreur: "raison" };
  if (p.envoi.etat === "en_cours" || p.envoi.etat === "non_confirme") return refusEnvoi(p.envoi)!;
  const sb = supabaseService();
  // Brouillon : le contenu deja garde reste celui de reference.
  const garde = p.envoi.etat === "pret" ? p.d : await chargerDossier(sb, id);
  if (!garde || !(await noterEnvoye(sb, id, "avis"))) return { ok: false, erreur: "enregistrement" };
  const note = await noterAvisParti(garde);
  await logSensitive({ actor: p.qui, action: "settings", detail: "avis_note_envoye", target: "estimation_requests", id });
  rafraichir(id);
  return note ? { ok: true } : { ok: false, erreur: "enregistrement" };
}
