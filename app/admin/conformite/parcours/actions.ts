"use server";

// Refonte KYC, etape 2 (23 dec. 2026) : actions du parcours en questions.
// Chaque action verifie l'admin en premier (liste autorisee + session aal2),
// puis passe la main a lib/conformite/parcours/serveur.ts : listes fermees,
// journal ecrit avant chaque ecriture, regles de la base jamais contournees.
// Codes d'erreur fermes, traduits a l'ecran (admin_parcours.erreurs).
import { requireAdmin } from "@/lib/admin/require-admin";
import { enregistrerDetailsAffaireAction } from "@/app/admin/affaires/actions";
import { enregistrerControlePpeAction } from "@/app/admin/conformite/actions";
import { deposerRbeAction } from "@/app/admin/contacts/controles-actions";
import { deposerPiece, TAILLE_MAX_PIECE } from "@/lib/conformite/ecrans/dossier";
import { BUCKET_CONFORMITE } from "@/lib/conformite/fichiers";
import { estQuestion } from "@/lib/conformite/parcours/questions";
import {
  apresReponse, enregistrerDecisionParcours, enregistrerRisqueManuel, enregistrerSignaux, enregistrerVigilanceAutres, enregistrerVigilanceParcours, lancerFiltrageParcours,
  mettreEnAttente, repondre, tracerReponse, type RetourParcours,
} from "@/lib/conformite/parcours/serveur";
import { supabaseService } from "@/lib/supabase-service";

const refus: RetourParcours = { ok: false, erreur: "interdit" };
const qui = (email: string | undefined) => email ?? "inconnu";

/** « Je n'ai pas encore l'info » : la question passe « en attente ». */
export async function mettreEnAttenteAction(input: { dossierId: string; question: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return mettreEnAttente(supabaseService(), qui(admin.user.email), input);
}

/** Reponse a une question a choix ou a une date (piece : avec son numero ; compte : titulaire et raison si Non). */
export async function repondreAction(input: { dossierId: string; question: string; valeur: string; numero?: string; titulaire?: string; raison?: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return repondre(supabaseService(), qui(admin.user.email), input);
}

/** Prix (ou loyer mensuel) : trace du parcours d'abord, puis l'enregistrement existant de la fiche de l'affaire. */
export async function enregistrerPrixAction(input: { dossierId: string; prix: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  const svc = supabaseService();
  const t = await tracerReponse(svc, qui(admin.user.email), { dossierId: input?.dossierId, question: "prix", code: "renseigne" });
  if (!t.ok) return t;
  // L'affaire est celle de la partie du dossier, lue en base, jamais celle du navigateur.
  if (!t.cible?.affaireId) return { ok: false, erreur: "introuvable" };
  const r = await enregistrerDetailsAffaireAction({ affaireId: t.cible.affaireId, prix: input.prix });
  if (!r.ok) return { ok: false, erreur: r.raison === "prix" ? "prix" : r.raison === "journal" ? "journal" : "ecriture" };
  await apresReponse(svc, t.cible!.id, "prix");
  return { ok: true };
}

/**
 * « Oui, depose » : le fichier passe par le circuit de pieces existant
 * (chiffre, espace prive « conformite », statut recue). La reponse ne compte
 * comme faite qu'une fois le fichier bien enregistre.
 */
export async function deposerDocumentAction(form: FormData): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  const question = form.get("question");
  const typePiece = form.get("typePiece");
  const fichier = form.get("fichier");
  if (!estQuestion(question) || typeof typePiece !== "string") return { ok: false, erreur: "saisie" };
  if (!(fichier instanceof Blob) || fichier.size === 0) return { ok: false, erreur: "fichier" };
  if (fichier.size > TAILLE_MAX_PIECE) return { ok: false, erreur: "fichier_trop_gros" };
  const svc = supabaseService();
  const q = qui(admin.user.email);
  const t = await tracerReponse(svc, q, { dossierId: form.get("dossierId"), question, code: "oui_depose", typePiece });
  if (!t.ok) return t;
  const d = t.cible!;
  // Extrait RBE : il fait foi sur la fiche de la societe (circuit de la fiche contact).
  if (question === "rbe") {
    let ref: string | null = d.societeId === d.contactId ? d.contactRef : null;
    if (!ref && d.societeId) {
      const { data: s, error: eS } = await svc.from("crm_contacts").select("reference").eq("id", d.societeId).maybeSingle();
      if (eS) return { ok: false, erreur: "lecture" };
      ref = s ? String((s as { reference: string }).reference) : null;
    }
    if (!ref) return { ok: false, erreur: "introuvable" };
    const f = new FormData();
    f.set("reference", ref);
    f.set("fichier", fichier);
    const r = await deposerRbeAction(f);
    if (!r.ok) return { ok: false, erreur: r.erreur };
    await apresReponse(svc, d.id, "rbe");
    return { ok: true };
  }
  const depot = async (chemin: string, chiffre: Buffer) =>
    !(await svc.storage.from(BUCKET_CONFORMITE).upload(chemin, chiffre, { contentType: "application/octet-stream", upsert: false })).error;
  const r = await deposerPiece(svc, q, { dossierId: d.id, typePiece, contenu: new Uint8Array(await fichier.arrayBuffer()) }, depot);
  if (r.ok) await apresReponse(svc, d.id, question);
  return r;
}

/** F : reponse a un ou plusieurs signaux ; le niveau calcule s'ecrit dans la meme mise a jour. */
export async function enregistrerSignauxAction(input: { dossierId: string; signaux: Record<string, boolean> }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerSignaux(supabaseService(), qui(admin.user.email), input);
}

/** F : niveau choisi a la main, avec une justification. */
export async function enregistrerRisqueManuelAction(input: { dossierId: string; niveau: string; justification: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerRisqueManuel(supabaseService(), qui(admin.user.email), input);
}

/** G : les 4 choix de la vigilance renforcee. */
export async function enregistrerVigilanceAction(input: { dossierId: string; choix: string[] }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerVigilanceParcours(supabaseService(), qui(admin.user.email), input);
}

/** Autres informations : les 3 cases de la vigilance renforcee hors maquette. */
export async function enregistrerVigilanceAutresAction(input: { dossierId: string; champ: string; valeur: boolean }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerVigilanceAutres(supabaseService(), qui(admin.user.email), input);
}

/** D : filtrage sanctions UE et ONU (moteur existant). */
export async function lancerFiltrageAction(input: { dossierId: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return lancerFiltrageParcours(supabaseService(), qui(admin.user.email), input);
}

/** D : controle PPE a la main avec sa preuve PDF (circuit existant, journal avant l'ecriture). */
export async function enregistrerPpeAction(form: FormData): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  const r = await enregistrerControlePpeAction(form);
  if (!r.ok) return { ok: false, erreur: r.raison.split(":")[0] };
  await apresReponse(supabaseService(), String(form.get("dossierId")), "filtrage");
  return { ok: true };
}

/** H : decision, bloquee tant qu'une question applicable n'est pas faite. */
export async function enregistrerDecisionAction(input: { reference: string; decision: string; validePar: string; conditions: string; motif: string; par: string }): Promise<RetourParcours> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerDecisionParcours(supabaseService(), qui(admin.user.email), input);
}
