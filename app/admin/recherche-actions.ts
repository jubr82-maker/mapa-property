"use server";

// « Rechercher ou agir » du nouvel admin (janv. 2027) : fiches de biens et de
// contacts par reference ou par nom. Session admin verifiee en premier. Noms
// dechiffres en memoire, cote serveur ; aucune IA, aucun nom dans un journal.
import { plierRecherche } from "@/lib/admin/menu-disposition";
import { requireAdmin } from "@/lib/admin/require-admin";
import { biensAuChoix, chercherContacts } from "@/lib/crm/affaires";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export type FicheTrouvee = { genre: "bien" | "contact"; href: string; reference: string; nom: string };
export type ReponseFiches = { ok: true; fiches: FicheTrouvee[]; incomplet: boolean } | { ok: false; erreur: "session" };

export async function chercherFichesAction(requete: string): Promise<ReponseFiches> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const q = typeof requete === "string" ? requete.trim().slice(0, 80) : "";
  if (q.length < 2) return { ok: true, fiches: [], incomplet: false };
  const sb = supabaseService();
  const [biens, contacts] = await Promise.all([biensAuChoix(sb).catch(() => null), chercherContacts(sb, q).catch(() => null)]);
  const mots = plierRecherche(q).split(" ");
  const trouves = (biens ?? [])
    .filter((b) => {
      const tout = plierRecherche([b.reference, b.titre, b.commune].filter(Boolean).join(" "));
      return mots.every((m) => tout.includes(m));
    })
    .slice(0, 6)
    .map((b): FicheTrouvee => ({ genre: "bien", href: `/admin/properties/${b.id}`, reference: b.reference, nom: b.titre ?? "" }));
  const personnes = (contacts?.resultats ?? []).slice(0, 8).map((c): FicheTrouvee => ({ genre: "contact", href: `/admin/contacts/${c.reference}`, reference: c.reference, nom: c.nom ?? "" }));
  if (personnes.length) await logSensitive({ actor: admin.user.email ?? null, action: "list", target: "crm_contacts", count: personnes.length });
  return { ok: true, fiches: [...trouves, ...personnes], incomplet: biens === null || contacts === null };
}
