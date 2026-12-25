"use server";

// Espace vendeur, gestion par bien (25 dec. 2026). Chaque action verifie
// l'admin EN PREMIER, puis n'ecrit que sur le bien ouvert.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { depuisSaisieLocale, estUuid } from "@/lib/crm/contacts-outils";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ajouterVisite, creerAcces, definirEtape, enregistrerAvis, envoyerLien, releverImmotop, revoquerAcces, statutVisite, traiterDemande, verifierContact, type Creation, type Resultat, type Verification } from "@/lib/vendeur/gestion";

const NON: { ok: false; erreur: string } = { ok: false, erreur: "echec" };
const chemin = (id: string) => `/admin/properties/${id}/espace-vendeur`;

/** Garde commune : admin complet, identifiants valides ; sinon aucune lecture ni ecriture. */
async function garde(...ids: string[]): Promise<string | null> {
  const admin = await requireAdmin();
  if (!admin.ok || !ids.every(estUuid)) return null;
  return admin.user.email ?? "inconnu";
}
const rendre = <T extends { ok: boolean }>(bien: string, r: T): T => { revalidatePath(chemin(bien)); return r; };

const refContact = (v: unknown) => String(v ?? "").trim().toUpperCase();

/** Etape 1 : montre le nom et l'adresse masquee du contact, sans rien creer. */
export async function verifierContactAction(bien: string, contactRef: string): Promise<Verification> {
  const qui = await garde(bien);
  if (!qui) return { ok: false, erreur: "echec" };
  return verifierContact(supabaseService(), bien, refContact(contactRef));
}

/** Etape 2 : lien cree seulement pour la personne confirmee a l'etape 1. */
export async function creerAccesAction(bien: string, contactRef: string, confirmeId: string): Promise<Creation> {
  const qui = await garde(bien, confirmeId);
  if (!qui) return NON;
  const r = await creerAcces(supabaseService(), { bienId: bien, contactRef: refContact(contactRef), confirmeId, qui });
  if (r.ok) await logSensitive({ actor: qui, action: "settings", detail: "espace_vendeur_cree", target: "properties", id: bien });
  return rendre(bien, r);
}

/** Envoi : le destinataire confirme (`contactRef`) est reverifie cote serveur. */
export async function envoyerLienAction(bien: string, jeton: string, contactRef: string): Promise<Resultat> {
  const qui = await garde(bien);
  if (!qui || typeof jeton !== "string") return NON;
  const r = await envoyerLien(supabaseService(), { bienId: bien, jeton, contactRef: refContact(contactRef) });
  if (r.ok) await logSensitive({ actor: qui, action: "email", detail: "espace_vendeur", target: "properties", id: bien, count: 1 });
  return r;
}

export async function revoquerAction(bien: string, id: string): Promise<Resultat> {
  const qui = await garde(bien, id);
  if (!qui) return NON;
  const r = await revoquerAcces(supabaseService(), bien, id, qui);
  if (r.ok) await logSensitive({ actor: qui, action: "settings", detail: "espace_vendeur_coupe", target: "properties", id: bien });
  return rendre(bien, r);
}

export async function visiteAction(bien: string, le: string): Promise<Resultat> {
  const qui = await garde(bien);
  if (!qui) return NON;
  const iso = depuisSaisieLocale(le);
  return iso ? rendre(bien, await ajouterVisite(supabaseService(), bien, iso, qui)) : { ok: false, erreur: "date" };
}

export async function statutVisiteAction(bien: string, id: string, statut: string): Promise<Resultat> {
  const qui = await garde(bien, id);
  if (!qui || (statut !== "prevue" && statut !== "faite" && statut !== "annulee")) return NON;
  return rendre(bien, await statutVisite(supabaseService(), bien, id, statut));
}

export async function avisAction(bien: string, id: string, texte: string, montrer: boolean): Promise<Resultat> {
  const qui = await garde(bien, id);
  if (!qui || typeof texte !== "string") return NON;
  return rendre(bien, await enregistrerAvis(supabaseService(), bien, id, texte, montrer === true, qui));
}

export async function immotopAction(bien: string, le: string, vues: number): Promise<Resultat> {
  const qui = await garde(bien);
  if (!qui) return NON;
  return rendre(bien, await releverImmotop(supabaseService(), bien, String(le), vues, qui));
}

export async function etapeAction(bien: string, texte: string, le: string): Promise<Resultat> {
  const qui = await garde(bien);
  if (!qui || typeof texte !== "string") return NON;
  return rendre(bien, await definirEtape(supabaseService(), bien, texte, le || null, qui));
}

export async function traiterAction(bien: string, id: string): Promise<Resultat> {
  const qui = await garde(bien, id);
  if (!qui) return NON;
  return rendre(bien, await traiterDemande(supabaseService(), bien, id, qui));
}
