"use server";

// Chantier 2B (dec. 2026) : actions du dossier de conformite (maquette 4).
// Chaque action verifie l'admin en premier (liste autorisee + session aal2),
// puis passe la main a lib/conformite/ecrans/dossier.ts : listes fermees,
// champs chiffres, journal ecrit avant l'ecriture. Codes d'erreur fermes,
// traduits a l'ecran (admin_dossier.erreurs).
import { requireAdmin } from "@/lib/admin/require-admin";
import {
  deposerPiece, effacerDossierEchu, enregistrerBeneficiaire, enregistrerDecision, enregistrerFiltrageManuel, enregistrerRisque, enregistrerVigilance, lancerFiltrage,
  modifierChoix, modifierCompte, modifierEtatPartie, modifierOuiNon, modifierPieceIdentite, modifierPieceVueOriginal, modifierStatutPiece, revoirFiltrage, TAILLE_MAX_PIECE,
  type Retour,
} from "@/lib/conformite/ecrans/dossier";
import { BUCKET_CONFORMITE } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { supabaseService } from "@/lib/supabase-service";

const refus: Retour = { ok: false, erreur: "interdit" };
const qui = (email: string | undefined) => email ?? "inconnu";

export async function changerEtatPartieAction(input: { dossierId: string; lettre: string; etat: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierEtatPartie(supabaseService(), qui(admin.user.email), input);
}

export async function changerChoixAction(input: { dossierId: string; champ: string; valeur: string | null }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierChoix(supabaseService(), qui(admin.user.email), input);
}

export async function changerOuiNonAction(input: { dossierId: string; champ: string; valeur: boolean | null }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierOuiNon(supabaseService(), qui(admin.user.email), input);
}

/** Documents exacts : compte au nom du client (vendeur : qui recoit le prix ; acquereur, locataire : qui paie). */
export async function enregistrerCompteAction(input: { dossierId: string; champ: string; valeur: boolean | null; titulaire: string; raison: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierCompte(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerPieceVueOriginalAction(input: { dossierId: string; date: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierPieceVueOriginal(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerPieceIdentiteAction(input: { dossierId: string; type: string; numero: string; expiration: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierPieceIdentite(supabaseService(), qui(admin.user.email), input);
}

export async function changerStatutPieceAction(input: { dossierId: string; typePiece: string; statut: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return modifierStatutPiece(supabaseService(), qui(admin.user.email), input);
}

export async function deposerPieceAction(form: FormData): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  const fichier = form.get("fichier");
  if (!(fichier instanceof Blob) || fichier.size === 0) return { ok: false, erreur: "fichier" };
  if (fichier.size > TAILLE_MAX_PIECE) return { ok: false, erreur: "fichier_trop_gros" };
  const svc = supabaseService();
  // Fichier chiffre AVANT le depot (lib/conformite/ecrans/dossier.ts), espace prive « conformite ».
  const depot = async (chemin: string, chiffre: Buffer) =>
    !(await svc.storage.from(BUCKET_CONFORMITE).upload(chemin, chiffre, { contentType: "application/octet-stream", upsert: false })).error;
  // Depot sans ligne en base : fichier retire, avec sa trace (le chemin ne porte aucun nom).
  const retirer = async (chemin: string) => {
    if ((await svc.storage.from(BUCKET_CONFORMITE).remove([chemin])).error) return false;
    await journaliser(svc, { qui: qui(admin.user.email), objet: "piece", action: "modification", cible_reference: chemin.split("/")[0], detail: `fichier_retire:${chemin}` });
    return true;
  };
  return deposerPiece(
    svc,
    qui(admin.user.email),
    { dossierId: form.get("dossierId"), typePiece: form.get("typePiece"), contenu: new Uint8Array(await fichier.arrayBuffer()) },
    depot,
    new Date(),
    retirer,
  );
}

/** Fin des 5 ans de conservation : effacement confirme (reference du dossier tapee). Jamais automatique. */
export async function effacerDossierEchuAction(input: { dossierId: string; confirmation: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return effacerDossierEchu(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerRisqueAction(input: { dossierId: string; niveau: string; justification: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerRisque(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerVigilanceAction(input: { dossierId: string; origine: boolean; justificatifs: boolean; raison: boolean; accord: boolean; accordLe: string; suivi: boolean }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerVigilance(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerDecisionAction(input: { dossierId: string; decision: string; validePar: string; conditions: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerDecision(supabaseService(), qui(admin.user.email), input);
}

export async function lancerFiltrageAction(input: { dossierId: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return lancerFiltrage(supabaseService(), qui(admin.user.email), input);
}

export async function revoirFiltrageAction(input: { filtrageId: string; revue: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return revoirFiltrage(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerFiltrageManuelAction(input: { dossierId: string; source: string; resultat: string; date: string }): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerFiltrageManuel(supabaseService(), qui(admin.user.email), input);
}

export async function enregistrerBeneficiaireAction(input: {
  dossierId: string;
  personneReference: string;
  pourcentage: string;
  typeControle: string;
  identiteVerifiee: boolean;
  conformeRbe: boolean | null;
  rbeDepose: boolean;
  rbeDate: string;
}): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return refus;
  return enregistrerBeneficiaire(supabaseService(), qui(admin.user.email), input);
}
