"use server";

// Contact complet (dec. 2026) : actions serveur de la fiche contact pour les
// controles, la validation du client, le pack de documents, l'extrait RBE
// et la creation rapide d'une personne liee a une societe.
// Chaque action verifie l'admin EN PREMIER (liste autorisee + session aal2),
// valide toute entree (reference, codes de liste, longueurs), puis appelle
// lib/crm. Codes d'erreur fermes, traduits a l'ecran. Aucun nom de client
// dans un journal.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { typeFichier } from "@/lib/conformite/ecrans/dossier";
import { TAILLE_MAX_SIGNE } from "@/lib/conformite/ecrans/signatures";
import { BUCKET_CONFORMITE, chiffrerFichier } from "@/lib/conformite/fichiers";
import { journaliser } from "@/lib/conformite/journal";
import { enregistrerContact, lireContactOuPanne } from "@/lib/crm/contacts";
import { estRefContact, sqlAbsent } from "@/lib/crm/contacts-outils";
import { apresModification, enregistrerManuel, lancerControles, revoirSanction, validerClient, type ResultatControles } from "@/lib/crm/controles";
import { MOTIFS_PAS_LUI, type MotifPasLui } from "@/lib/crm/controles-regles";
import { creerEtEnvoyerPack } from "@/lib/crm/pack";
import { supabaseService } from "@/lib/supabase-service";
import { randomUUID } from "node:crypto";

export type Echec = { ok: false; erreur: string };
const qui = (email: string | null | undefined) => email ?? "inconnu";
const chemin = (ref: string) => `/admin/contacts/${ref}`;

function apres(ref: string, r: { ok: true; valeur: ResultatControles } | { ok: false; erreur: string }) {
  if (!r.ok) return { ok: false as const, erreur: r.erreur };
  revalidatePath(chemin(ref));
  revalidatePath("/admin/contacts");
  return { ok: true as const, etat: r.valeur.etat, validationRetiree: r.valeur.validationRetiree };
}

/** « Lancer les controles » : un seul bouton. */
export async function lancerControlesAction(input: { reference: string }) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.reference)) return { ok: false as const, erreur: "saisie" };
  return apres(input.reference, await lancerControles(supabaseService(), qui(admin.user.email), input.reference, "bouton"));
}

/** « Ce n'est pas lui » (motif en liste) ou « C'est lui ». */
export async function revoirSanctionAction(input: { reference: string; liste: string; identifiant: string; decision: string; motif?: string | null }) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || (input.liste !== "ue" && input.liste !== "onu")) return { ok: false as const, erreur: "saisie" };
  if (input.decision !== "faux_positif" && input.decision !== "confirme") return { ok: false as const, erreur: "saisie" };
  const motif = input.decision === "faux_positif" ? (MOTIFS_PAS_LUI as readonly string[]).includes(String(input.motif)) ? (input.motif as MotifPasLui) : null : null;
  if (input.decision === "faux_positif" && !motif) return { ok: false as const, erreur: "motif" };
  const r = await revoirSanction(supabaseService(), qui(admin.user.email), input.reference, { liste: input.liste, identifiant: String(input.identifiant ?? "").slice(0, 200), decision: input.decision, motif });
  return apres(input.reference, r);
}

/** Presse (« Rien trouve » ou « A signaler » avec note) ; vigilance renforcee faite. */
export async function enregistrerManuelAction(input: { reference: string; controle: string; resultat: string; note?: string | null }) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.reference)) return { ok: false as const, erreur: "saisie" };
  if (input.controle !== "presse" && input.controle !== "vigilance_pays" && input.controle !== "vigilance_ppe") return { ok: false as const, erreur: "saisie" };
  if (input.resultat !== "rien_trouve" && input.resultat !== "a_signaler" && input.resultat !== "fait") return { ok: false as const, erreur: "saisie" };
  const note = typeof input.note === "string" ? input.note.slice(0, 2000) : null;
  const r = await enregistrerManuel(supabaseService(), qui(admin.user.email), input.reference, { controle: input.controle, resultat: input.resultat, note });
  return apres(input.reference, r);
}

/** « Client valide » : seulement si toutes les lignes sont au vert (verifie a nouveau ici). */
export async function validerClientAction(input: { reference: string; par: string }) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || typeof input.par !== "string") return { ok: false as const, erreur: "saisie" };
  const r = await validerClient(supabaseService(), qui(admin.user.email), input.reference, input.par);
  if (!r.ok) return { ok: false as const, erreur: r.erreur };
  revalidatePath(chemin(input.reference));
  revalidatePath("/admin/contacts");
  return { ok: true as const, valide_le: r.valeur.valide_le };
}

/** « Creer le pack » : envoye a J.Brebion@mapagroup.org seulement. */
/** `bien` : champs du bien saisis dans la fenetre (pack sans affaire), controles par le serveur. */
export async function creerPackAction(input: { reference: string; bien?: unknown }) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.reference)) return { ok: false as const, erreur: "saisie" };
  const r = await creerEtEnvoyerPack(supabaseService(), qui(admin.user.email), input.reference, { bien: input.bien });
  if (!r.ok) return { ok: false as const, erreur: r.erreur, texte: r.texte };
  revalidatePath(chemin(input.reference));
  return { ok: true as const, documents: r.valeur.documents, langueMail: r.valeur.langueMail, langueDocuments: r.valeur.langueDocuments };
}

/** Extrait RBE d'une societe : PDF, JPEG ou PNG de 4 Mo au plus, chiffre, chemin sans nom. */
export async function deposerRbeAction(form: FormData) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  const ref = form.get("reference");
  if (typeof ref !== "string" || !estRefContact(ref)) return { ok: false as const, erreur: "saisie" };
  const fichier = form.get("fichier");
  if (!(fichier instanceof Blob) || fichier.size === 0) return { ok: false as const, erreur: "fichier" };
  if (fichier.size > TAILLE_MAX_SIGNE) return { ok: false as const, erreur: "fichier_trop_gros" };
  const contenu = Buffer.from(await fichier.arrayBuffer());
  const type = typeFichier(contenu);
  if (!type) return { ok: false as const, erreur: "fichier" };
  const svc = supabaseService();
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return { ok: false as const, erreur: lecture.erreur };
  const lu = lecture.valeur;
  if (lu.contact.type_contact !== "societe") return { ok: false as const, erreur: "saisie" };
  // Extrait remplace : l'ancien fichier est garde, son chemin (aucun nom) est note au journal, comme pour une piece KYC (E10).
  const { data: avant, error: eAvant } = await svc.from("crm_contacts").select("rbe_fichier_chemin").eq("id", lu.contact.id).maybeSingle();
  if (eAvant || !avant) return { ok: false as const, erreur: sqlAbsent(eAvant) ? "sql54" : "lecture" };
  const detail = avant.rbe_fichier_chemin ? `extrait_rbe, remplace ${avant.rbe_fichier_chemin}` : "extrait_rbe";
  if (!(await journaliser(svc, { qui: qui(admin.user.email), objet: "piece", action: "creation", cible_id: lu.contact.id, cible_reference: ref, detail }))) return { ok: false as const, erreur: "journal" };
  const ch = `contacts/${ref}/rbe/${randomUUID()}.enc`;
  let chiffre: Buffer;
  try {
    chiffre = chiffrerFichier(contenu, ch);
  } catch {
    return { ok: false as const, erreur: "cle_absente" };
  }
  const { error: eDepot } = await svc.storage.from(BUCKET_CONFORMITE).upload(ch, chiffre, { contentType: "application/octet-stream", upsert: false });
  if (eDepot) {
    console.error("[crm/rbe] depot impossible");
    return { ok: false as const, erreur: "stockage" };
  }
  const { error } = await svc.from("crm_contacts").update({ rbe_fichier_chemin: ch, rbe_fichier_type: type.mime, rbe_depose_le: new Date().toISOString() }).eq("id", lu.contact.id);
  if (error) {
    // Aucune fiche ne cite ce fichier : retire, avec sa trace (le chemin ne porte aucun nom).
    const retire = !(await svc.storage.from(BUCKET_CONFORMITE).remove([ch])).error;
    if (!retire) console.error("[crm/rbe] fichier sans fiche, retrait impossible");
    await journaliser(svc, { qui: qui(admin.user.email), objet: "piece", action: "modification", cible_id: lu.contact.id, cible_reference: ref, detail: `${retire ? "fichier_retire" : "fichier_non_retire"}:${ch}` });
    return { ok: false as const, erreur: sqlAbsent(error) ? "sql54" : "ecriture" };
  }
  return apres(ref, await lancerControles(svc, qui(admin.user.email), ref, "bouton"));
}

/**
 * Representant ou beneficiaire d'une societe : fiche existante (reference)
 * ou creation rapide (nom, prenom, telephone ou e-mail), puis lien ajoute a
 * la fiche de la societe.
 */
export async function lierPersonneAction(input: {
  societe: string;
  lien: string;
  reference?: string | null;
  nouvelle?: { nom: string; prenom: string; telephone: string; email: string } | null;
  pourcentage?: number | null;
}) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, erreur: "interdit" };
  if (!input || !estRefContact(input.societe) || (input.lien !== "representant" && input.lien !== "beneficiaire")) return { ok: false as const, erreur: "saisie" };
  const pct = input.pourcentage === null || input.pourcentage === undefined ? null : Number(input.pourcentage);
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) return { ok: false as const, erreur: "pourcentage" };
  const svc = supabaseService();
  const q = qui(admin.user.email);
  const lecture = await lireContactOuPanne(svc, input.societe);
  if (!lecture.ok) return { ok: false as const, erreur: lecture.erreur };
  const soc = lecture.valeur;
  if (soc.contact.type_contact !== "societe") return { ok: false as const, erreur: "introuvable" };
  if (!soc.sql54) return { ok: false as const, erreur: "sql54" };
  if (soc.contact.illisibles.length) return { ok: false as const, erreur: "illisible" };
  let ref = typeof input.reference === "string" && input.reference ? input.reference : null;
  if (ref && !estRefContact(ref)) return { ok: false as const, erreur: "reference" };
  if (!ref) {
    const n = input.nouvelle;
    if (!n || typeof n.nom !== "string" || !n.nom.trim() || typeof n.prenom !== "string" || !n.prenom.trim()) return { ok: false as const, erreur: "nom" };
    const tel = typeof n.telephone === "string" ? n.telephone.slice(0, 40) : "";
    const email = typeof n.email === "string" ? n.email.slice(0, 200) : "";
    if (!tel.trim() && !email.trim()) return { ok: false as const, erreur: "contact" };
    const r = await enregistrerContact(svc, q, { type_contact: "personne_physique", nom: n.nom.slice(0, 200), prenom: n.prenom.slice(0, 200), telephone: tel, email, langue: (soc.contact.langue as "fr") ?? "fr", roles: [] });
    if (!r.ok) return { ok: false as const, erreur: r.erreur };
    ref = r.valeur.reference;
  } else {
    const personne = await lireContactOuPanne(svc, ref);
    if (!personne.ok) return { ok: false as const, erreur: personne.erreur };
  }
  if (ref === input.societe) return { ok: false as const, erreur: "saisie" };
  const f = soc.contact.fiche;
  const fiche =
    input.lien === "representant"
      ? { ...f, representants: [...new Set([...(f.representants ?? []), ref])] }
      : { ...f, beneficiaires: [...(f.beneficiaires ?? []).filter((b) => b.reference !== ref), { reference: ref, pourcentage: pct }] };
  const c = soc.contact;
  const r = await enregistrerContact(svc, q, {
    type_contact: "societe", nom: c.nom, prenom: null, telephone: c.telephone, email: c.email, langue: c.langue as "fr", source: (c.source as never) ?? null,
    roles: c.roles, projet: c.projet, types_bien: c.types_bien, communes: c.communes, chambres_min: c.chambres_min, budget_min: c.budget_min, budget_max: c.budget_max, options_bien: c.options_bien,
    prochaine_action: c.prochaine_action, prochaine_action_le: c.prochaine_action_le, reference_externe: c.reference_externe, charge_par: c.charge_par, adresse: c.adresse,
    fiche,
  }, { reference: input.societe });
  if (!r.ok) return { ok: false as const, erreur: r.erreur };
  await apresModification(svc, q, input.societe);
  revalidatePath(chemin(input.societe));
  return { ok: true as const, reference: ref };
}
