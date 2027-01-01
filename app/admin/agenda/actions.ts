"use server";

// Actions de l'agenda (janv. 2027). Session admin verifiee en premier. Rien
// n'est envoye a personne. Aucun nom, lieu ni note dans un journal.
import { revalidatePath } from "next/cache";
import { chercherFichesAction } from "@/app/admin/recherche-actions";
import { plierRecherche } from "@/lib/admin/menu-disposition";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estUuid } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { estEtatRdv, validerRdv, type ErreurRdv, type EtatRdv, type LienChoisi, type SaisieRdv } from "@/lib/crm/rendez-vous";
import { changerEtatRendezVous, enregistrerRendezVous, type LiensRdv } from "@/lib/crm/rendez-vous-donnees";
import { supabaseService } from "@/lib/supabase-service";

export type RetourRdv = { ok: true; jour?: string } | { ok: false; erreur: "session" | ErreurRdv | "sql94" | "lien" | "cle" | "introuvable" | "ecriture" };

const rafraichir = () => {
  revalidatePath("/admin");
  revalidatePath("/admin/agenda");
};

/** Ajoute (`id` nul) ou modifie un rendez-vous. */
export async function enregistrerRendezVousAction(id: string | null, saisie: SaisieRdv, liens: LiensRdv): Promise<RetourRdv> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (id !== null && !estUuid(id)) return { ok: false, erreur: "introuvable" };
  const v = validerRdv(saisie);
  if (!v.ok) return v;
  const r = await enregistrerRendezVous(supabaseService(), id, v.valeur, { contact: liens?.contact ?? null, bien: liens?.bien ?? null, affaire: liens?.affaire ?? null, estimation: liens?.estimation ?? null }, new Date());
  if (!r.ok) return r;
  rafraichir();
  return { ok: true, jour: saisie.jour };
}

export async function changerEtatRendezVousAction(id: string, etat: EtatRdv): Promise<RetourRdv> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  if (!estUuid(id)) return { ok: false, erreur: "introuvable" };
  if (!estEtatRdv(etat)) return { ok: false, erreur: "etat" };
  const r = await changerEtatRendezVous(supabaseService(), id, etat, new Date());
  if (r.ok) rafraichir();
  return r;
}

export type ReponseLiens = { ok: true; liens: LienChoisi[]; incomplet: boolean } | { ok: false; erreur: "session" };

/** Contacts, biens et affaires a relier, par nom ou par reference. */
export async function chercherLiensAction(requete: string): Promise<ReponseLiens> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "session" };
  const q = typeof requete === "string" ? requete.trim().slice(0, 80) : "";
  if (q.length < 2) return { ok: true, liens: [], incomplet: false };
  const [fiches, affaires] = await Promise.all([
    chercherFichesAction(q),
    toutesPages((de, a) => supabaseService().from("crm_affaires").select("reference,properties(reference,title_fr,city)").in("statut", ["en_cours", "compromis_signe", "bail_signe"]).order("reference", { ascending: false }).range(de, a)),
  ]);
  if (!fiches.ok) return fiches;
  const mots = plierRecherche(q).split(" ");
  const trouvees = affaires.data.flatMap((l): LienChoisi[] => {
    const b = (Array.isArray(l.properties) ? l.properties[0] : l.properties) as { reference?: string | null; title_fr?: string | null; city?: string | null } | null | undefined;
    const reference = String(l.reference);
    const tout = plierRecherche([reference, b?.reference, b?.title_fr, b?.city].filter(Boolean).join(" "));
    return mots.every((m) => tout.includes(m)) ? [{ genre: "affaire", valeur: reference, reference, nom: b?.title_fr ?? null }] : [];
  });
  return {
    ok: true,
    incomplet: fiches.incomplet || Boolean(affaires.error),
    liens: [
      ...fiches.fiches.map((f): LienChoisi => ({ genre: f.genre, valeur: f.genre === "contact" ? f.reference : f.href.slice(f.href.lastIndexOf("/") + 1), reference: f.reference, nom: f.nom || null })),
      ...trouvees.slice(0, 6),
    ],
  };
}
