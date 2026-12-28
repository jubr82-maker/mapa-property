"use server";

// E-mails clients (16 dec. 2026) : actions serveur de /admin/emails.
// Chaque action verifie l'admin EN PREMIER (dans la fonction elle-meme),
// valide toute entree (modele, langue, UUID, filtres de la liste), puis
// appelle lib/email/campagnes.ts. Codes d'erreur fermes, traduits a l'ecran.
import { annulerAvantPremiere } from "@/lib/crm/avant-premiere";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estUuid } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie } from "@/lib/crm/liste-enrichie";
import { bienCandidat, lignesCompatibles } from "@/lib/crm/croisements";
import { appliquer, lireFiltres } from "@/lib/crm/liste-filtres";
import { empreinteTelephone, normaliserTelephone } from "@/lib/conformite/chiffrement";
import { apercuFictif } from "@/lib/email/apercu-fictif";
import {
  annulerEnvoi, choisirVersion, creerEnvoi, enregistrerCadence, marquerClients, enregistrerTexte, envoyerSuivant, envoyerTest, lancerEnvoi, lireEnvoi, preparerDestinataires,
  renvoyerEchecs, revenirAuValide, trancher, validerTexte, type OrigineEnvoi, type Pas, type Preparation,
} from "@/lib/email/campagnes";
import { estLangueEmail, estModele, estVersionEmail } from "@/lib/email/modeles-clients";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type Echec = { ok: false; erreur: string };
const qui = (email: string | null | undefined) => email ?? "inconnu";

export async function enregistrerTexteAction(input: { id: string; langue: string; version?: string; objet: string; paragraphes: string[] }): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const version = input?.version ?? "general";
  if (!input || !estModele(input.id) || !estLangueEmail(input.langue) || !estVersionEmail(version)) return { ok: false, erreur: "modele" };
  const r = await enregistrerTexte(supabaseService(), qui(admin.user.email), input.id, input.langue, { objet: input.objet, paragraphes: input.paragraphes }, version);
  if (!r.ok) return r;
  revalidatePath("/admin/emails");
  return { ok: true };
}

export async function revenirAuValideAction(input: { id: string; langue: string; version?: string }): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const version = input?.version ?? "general";
  if (!input || !estModele(input.id) || !estLangueEmail(input.langue) || !estVersionEmail(version)) return { ok: false, erreur: "modele" };
  const r = await revenirAuValide(supabaseService(), qui(admin.user.email), input.id, input.langue, version);
  if (!r.ok) return r;
  revalidatePath("/admin/emails");
  return { ok: true };
}

/** Apercu exact d'un texte (enregistre ou non) avec des donnees inventees. */
export async function apercuAction(input: { id: string; langue: string; version?: string; objet: string; paragraphes: string[] }): Promise<{ ok: true; objet: string; html: string } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estModele(input.id) || !estLangueEmail(input.langue)) return { ok: false, erreur: "modele" };
  const v = validerTexte(input.id, input.langue, { objet: input.objet, paragraphes: input.paragraphes });
  if (!v.ok) return v;
  const r = apercuFictif(input.id, input.langue, v.valeur);
  if (!r.ok) return { ok: false, erreur: r.raison };
  return { ok: true, objet: r.email.objet, html: r.email.html };
}

export async function cadenceAction(n: number): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const r = await enregistrerCadence(supabaseService(), qui(admin.user.email), Number(n));
  if (!r.ok) return r;
  revalidatePath("/admin/emails");
  return { ok: true };
}

/**
 * Prepare un envoi : un modele et la liste des contacts d'une vue de la
 * liste (filtres relus ici, jamais une liste envoyee par le navigateur).
 * envoiId : brouillon existant (fete) ; sinon un nouvel envoi est cree.
 */
export async function preparerEnvoiAction(input: { modele: string; query: string; envoiId?: string | null }): Promise<{ ok: true; id: string; preparation: Preparation } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estModele(input.modele) || typeof input.query !== "string" || input.query.length > 2000) return { ok: false, erreur: "saisie" };
  if (input.envoiId && !estUuid(input.envoiId)) return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const quiEst = qui(admin.user.email);
  const filtres = lireFiltres(new URLSearchParams(input.query));
  let id = input.envoiId ?? null;
  if (!id) {
    const origine: OrigineEnvoi = filtres.bien ? "bien" : "manuel";
    const c = await creerEnvoi(svc, quiEst, { modele: input.modele, origine, bien_ids: filtres.bien && input.modele === "selection" ? [filtres.bien] : [] });
    if (!c.ok) return c;
    id = c.valeur;
  }
  const envoi = await lireEnvoi(svc, id);
  if (!envoi || envoi.modele !== input.modele) return { ok: false, erreur: "introuvable" };
  const e = await chargerListeEnrichie(svc);
  const tel = filtres.q && /\d{4}/.test(filtres.q) && e.cle ? { telNormalise: normaliserTelephone(filtres.q), empreinteTel: empreinteTelephone(filtres.q), normaliser: (v: string | null) => normaliserTelephone(v) } : {};
  const choisies = appliquer(e.lignes, filtres, tel);
  const p = await preparerDestinataires(svc, quiEst, envoi, e, choisies);
  if (!p.ok) {
    // Envoi cree ici et reste vide : annule, un second essai n'en laisse pas deux (IA51).
    if (!input.envoiId) await annulerEnvoi(svc, quiEst, id);
    return p;
  }
  revalidatePath("/admin/emails");
  return { ok: true, id, preparation: p.valeur };
}

export async function testAction(envoiId: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await envoyerTest(supabaseService(), qui(admin.user.email), envoiId);
  if (!r.ok) return r;
  revalidatePath(`/admin/emails/envoi/${envoiId}`);
  return { ok: true };
}

/**
 * « Marquer comme clients (transaction conclue avec MAPA Property) » :
 * contacts de cet envoi ecartes « pas d'accord et pas client » seulement
 * (verifie cote serveur), une ligne au journal par contact.
 */
export async function marquerClientsAction(envoiId: string, contactIds: string[]): Promise<{ ok: true; marques: number; a_envoyer: number } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await marquerClients(supabaseService(), qui(admin.user.email), envoiId, contactIds);
  revalidatePath(`/admin/emails/envoi/${envoiId}`);
  if (!r.ok) return r;
  return { ok: true, ...r.valeur };
}

/** Version (Personnel ou General) d'un destinataire, choisie a la main. */
export async function choisirVersionAction(envoiId: string, destId: string, version: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await choisirVersion(supabaseService(), envoiId, destId, version);
  if (!r.ok) return r;
  await logSensitive({ actor: admin.user.email, action: "email", detail: `version_${version}`, target: "email_envoi_destinataires", id: destId });
  revalidatePath(`/admin/emails/envoi/${envoiId}`);
  return { ok: true };
}

/** confirmes : nombre de contacts affiche au moment de la confirmation. */
export async function lancerAction(envoiId: string, confirmes: number): Promise<{ ok: true; n: number } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await lancerEnvoi(supabaseService(), qui(admin.user.email), envoiId, confirmes);
  if (!r.ok) return r;
  return { ok: true, n: r.valeur };
}

/** Un pas de l'envoi (au plus un e-mail), appele en boucle par la page. */
export async function pasAction(envoiId: string): Promise<Pas | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  return envoyerSuivant(supabaseService(), envoiId);
}

export async function renvoyerEchecsAction(envoiId: string): Promise<{ ok: true; n: number } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await renvoyerEchecs(supabaseService(), qui(admin.user.email), envoiId);
  if (!r.ok) return r;
  revalidatePath(`/admin/emails/envoi/${envoiId}`);
  return { ok: true, n: r.valeur };
}

/** E-mail non confirme ou interrompu : « parti » ou « renvoyer », decide par Julien, une ligne au journal. */
export async function trancherAction(envoiId: string, destId: string, choix: "parti" | "renvoyer"): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId) || !estUuid(destId)) return { ok: false, erreur: "saisie" };
  const r = await trancher(supabaseService(), qui(admin.user.email), envoiId, destId, choix);
  revalidatePath(`/admin/emails/envoi/${envoiId}`);
  return r.ok ? { ok: true } : r;
}

export async function annulerAction(envoiId: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(envoiId)) return { ok: false, erreur: "saisie" };
  const r = await annulerEnvoi(supabaseService(), qui(admin.user.email), envoiId);
  if (!r.ok) return r;
  revalidatePath("/admin/emails");
  return { ok: true };
}

/**
 * Avant-premiere de 24 h d'un bien pas encore publie : prepare l'e-mail
 * « selection » (brouillon) pour les contacts compatibles qui ont donne
 * leur accord, et note la publication prevue apres 24 h. Le bien n'est
 * jamais publie tout seul ; l'e-mail ne part qu'apres le test et la
 * confirmation de Julien.
 */
export async function avantPremiereAction(bienId: string): Promise<{ ok: true; id: string } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(bienId)) return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const quiEst = qui(admin.user.email);
  const bien = await bienCandidat(svc, bienId);
  if (!bien) return { ok: false, erreur: "introuvable" };
  const e = await chargerListeEnrichie(svc);
  const lignes = lignesCompatibles(e, bien).filter((l) => l.accord === "oui");
  if (!lignes.length) return { ok: false, erreur: "aucun_destinataire" };
  const c = await creerEnvoi(svc, quiEst, { modele: "selection", origine: "avant_premiere", bien_ids: [bienId] });
  if (!c.ok) return c;
  const envoi = await lireEnvoi(svc, c.valeur);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  const p = await preparerDestinataires(svc, quiEst, envoi, e, lignes);
  if (!p.ok) {
    await annulerEnvoi(svc, quiEst, c.valeur);
    return p;
  }
  // L'e-mail porte le lien de la page publique : sans elle, tous les contacts
  // sont ecartes. Rien n'est garde, et la publication n'attend pas 24 h.
  if (!p.valeur.a_envoyer) {
    await annulerEnvoi(svc, quiEst, c.valeur);
    return { ok: false, erreur: p.valeur.ecartes.biens_manquants ? "bien_non_publie" : "aucun_destinataire" };
  }
  const { error } = await svc.from("bien_avant_premiere").insert({ bien_id: bienId, envoi_id: c.valeur, cree_par: quiEst.slice(0, 200), publier_apres: new Date(Date.now() + 86_400_000).toISOString() });
  if (error && error.code !== "23505") {
    // L'ecran dit « echec » : aucun brouillon ne doit rester (IA51).
    await annulerEnvoi(svc, quiEst, c.valeur);
    return { ok: false, erreur: "ecriture" };
  }
  revalidatePath(`/admin/properties/${bienId}`);
  return { ok: true, id: c.valeur };
}

/** Annule l'avant-premiere d'un bien (25 dec. 2026) : il peut etre publie sans attendre. */
export async function annulerAvantPremiereAction(bienId: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estUuid(bienId)) return { ok: false, erreur: "saisie" };
  if (!(await annulerAvantPremiere(supabaseService(), bienId))) return { ok: false, erreur: "ecriture" };
  await logSensitive({ actor: admin.user.email, action: "property", detail: "avant_premiere_annulee", target: "properties", id: bienId });
  revalidatePath(`/admin/properties/${bienId}`);
  return { ok: true };
}
