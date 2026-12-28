"use server";

// Espace vendeur, gestion par bien (25 dec. 2026). Chaque action verifie
// l'admin EN PREMIER, puis n'ecrit que sur le bien ouvert. Une action reussie
// laisse une ligne au journal de securite (28 dec. 2026) : un code et le bien,
// jamais le texte saisi.
import { revalidatePath } from "next/cache";
import { requireAdmin, type RequireAdminResult } from "@/lib/admin/require-admin";
import { depuisSaisieLocale, estUuid } from "@/lib/crm/contacts-outils";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ajouterVisite, alerteVue, choixDestinataires, creerAcces, definirEtape, enregistrerAvis, envoyerLien, releverImmotop, revoquerAcces, statutVisite, traiterDemande, type Choix, type Creation, type Resultat } from "@/lib/vendeur/gestion";

const NON: { ok: false; erreur: string } = { ok: false, erreur: "echec" };
const chemin = (id: string) => `/admin/properties/${id}/espace-vendeur`;

/**
 * Serie 3 : requireAdmin() est la PREMIERE instruction de chaque action (garde
 * standard, visible du controle test:security). Ensuite seulement, controle
 * des identifiants : sinon aucune lecture, aucune ecriture, aucun envoi.
 */
function autorise(admin: RequireAdminResult, ...ids: unknown[]): string | null {
  if (!admin.ok || !ids.every((i) => typeof i === "string" && estUuid(i))) return null;
  return admin.user.email ?? "inconnu";
}
/** Page relue, et trace d'une action reussie. */
async function rendre<T extends { ok: boolean }>(qui: string, bien: string, detail: string, r: T): Promise<T> {
  if (r.ok) await logSensitive({ actor: qui, action: "settings", detail: `espace_vendeur_${detail}`, target: "properties", id: bien });
  revalidatePath(chemin(bien));
  return r;
}

/** Etape 1 : vendeurs parties d'une affaire en cours de ce bien ; rien n'est cree. */
export async function choixAction(bien: string): Promise<Choix> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien);
  if (!qui) return { ok: false, erreur: "doute" };
  const r = await choixDestinataires(supabaseService(), bien);
  // Noms et adresses montres : une ligne, avec leur nombre.
  if (r.ok) await logSensitive({ actor: qui, action: "list", detail: "espace_vendeur_choix", target: "crm_contacts", id: bien, count: r.affaires.reduce((n, a) => n + a.vendeurs.length, 0) });
  return r;
}

/** Etape 2 : lien cree pour la personne choisie (affaire et contact), tout reverifie. */
export async function creerAccesAction(bien: string, affaireId: string, contactId: string): Promise<Creation> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, affaireId, contactId);
  if (!qui) return NON;
  return rendre(qui, bien, "cree", await creerAcces(supabaseService(), { bienId: bien, affaireId, contactId, qui }));
}

/** Envoi : le destinataire vu par Julien (affaire et contact) est reverifie cote serveur. */
export async function envoyerLienAction(bien: string, jeton: string, affaireId: string, contactId: string, emailVu: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, affaireId, contactId);
  if (!qui || typeof jeton !== "string" || typeof emailVu !== "string") return NON;
  const r = await envoyerLien(supabaseService(), { bienId: bien, jeton, affaireId, contactId, emailVu });
  if (r.ok) await logSensitive({ actor: qui, action: "email", detail: "espace_vendeur", target: "properties", id: bien, count: 1 });
  return r;
}

/** Alerte « lien coupe, mandat change » lue par Julien. */
export async function alerteVueAction(bien: string, id: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, id);
  if (!qui) return NON;
  return rendre(qui, bien, "alerte_vue", await alerteVue(supabaseService(), bien, id, qui));
}

export async function revoquerAction(bien: string, id: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, id);
  if (!qui) return NON;
  return rendre(qui, bien, "coupe", await revoquerAcces(supabaseService(), bien, id, qui));
}

export async function visiteAction(bien: string, le: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien);
  if (!qui) return NON;
  const iso = depuisSaisieLocale(le);
  return iso ? rendre(qui, bien, "visite", await ajouterVisite(supabaseService(), bien, iso, qui)) : { ok: false, erreur: "date" };
}

export async function statutVisiteAction(bien: string, id: string, statut: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, id);
  if (!qui || (statut !== "prevue" && statut !== "faite" && statut !== "annulee")) return NON;
  return rendre(qui, bien, `visite_${statut}`, await statutVisite(supabaseService(), bien, id, statut));
}

export async function avisAction(bien: string, id: string, texte: string, montrer: boolean): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, id);
  if (!qui || typeof texte !== "string") return NON;
  return rendre(qui, bien, montrer === true ? "avis_montre" : "avis_garde", await enregistrerAvis(supabaseService(), bien, id, texte, montrer === true, qui));
}

export async function immotopAction(bien: string, le: string, vues: number): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien);
  if (!qui) return NON;
  return rendre(qui, bien, "immotop", await releverImmotop(supabaseService(), bien, String(le), vues, qui));
}

export async function etapeAction(bien: string, texte: string, le: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien);
  if (!qui || typeof texte !== "string") return NON;
  return rendre(qui, bien, "etape", await definirEtape(supabaseService(), bien, texte, le || null, qui));
}

export async function traiterAction(bien: string, id: string): Promise<Resultat> {
  const admin = await requireAdmin();
  const qui = autorise(admin, bien, id);
  if (!qui) return NON;
  return rendre(qui, bien, "demande_traitee", await traiterDemande(supabaseService(), bien, id, qui));
}
