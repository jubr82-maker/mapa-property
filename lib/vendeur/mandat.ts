// Lien vendeur rattache a un mandat precis (B du 26 dec. 2026). Serveur
// seulement, apres la garde administrateur (ou depuis accesDuJeton).
//
// Il n'existe pas de table des mandats de vente : le mandat d'un bien, c'est
//   - son type de mandat (properties.mandate_type, simple ou exclusif) ;
//   - son affaire EN COURS dans la conformite (crm_affaires, property_id),
//     statut « en_cours » ou « compromis_signe » ;
//   - le vendeur (vente) ou le bailleur (location) ajoute comme PARTIE de
//     cette affaire (crm_parties).
// Un simple role « Vendeur » sur la fiche contact ne suffit plus. Affaire
// terminee (acte ou bail signe, abandonnee), partie retiree ou type de
// mandat change : le lien ne vaut plus rien.
import type { SupabaseClient } from "@supabase/supabase-js";

export const STATUTS_AFFAIRE_ACTIFS = ["en_cours", "compromis_signe"] as const;

/** Role de partie qui recoit l'espace vendeur, selon le type d'affaire. */
export const roleVendeurDe = (typeAffaire: string): "vendeur" | "bailleur" | null =>
  typeAffaire === "vente" ? "vendeur" : typeAffaire.startsWith("location") ? "bailleur" : null;

export type AffaireDuBien = { id: string; reference: string; type_affaire: string; statut: string; vendeurs: string[] };
export type MandatsDuBien = { ok: true; mandat: string | null; affaires: AffaireDuBien[] } | { ok: false };

/** Panne de lecture : trace technique (code seulement), puis le doute. */
const illisible = (quoi: string, e: { code?: string }): { ok: false } => {
  console.warn("[espace-vendeur] lecture impossible", { quoi, code: e.code });
  return { ok: false };
};

/** Mandat et affaires en cours d'un bien. Lecture impossible : { ok: false } (doute). */
export async function mandatsDuBien(svc: SupabaseClient, bienId: string): Promise<MandatsDuBien> {
  try {
    const b = await svc.from("properties").select("mandate_type").eq("id", bienId).limit(1);
    const bien = ((b.data ?? []) as { mandate_type: string | null }[])[0];
    if (b.error) return illisible("bien", b.error);
    if (!bien) return { ok: false };
    const a = await svc.from("crm_affaires").select("id,reference,type_affaire,statut,property_id").eq("property_id", bienId).limit(50);
    if (a.error) return illisible("affaires", a.error);
    const actives = ((a.data ?? []) as (Omit<AffaireDuBien, "vendeurs"> & { property_id: string })[]).filter((x) => x.property_id === bienId && (STATUTS_AFFAIRE_ACTIFS as readonly string[]).includes(x.statut));
    let parties: { affaire_id: string; contact_id: string; role: string }[] = [];
    if (actives.length) {
      const p = await svc.from("crm_parties").select("affaire_id,contact_id,role").in("affaire_id", actives.map((x) => x.id)).limit(500);
      if (p.error) return illisible("parties", p.error);
      parties = (p.data ?? []) as typeof parties;
    }
    return {
      ok: true,
      mandat: bien.mandate_type || null,
      affaires: actives.map((x) => ({ id: x.id, reference: x.reference, type_affaire: x.type_affaire, statut: x.statut, vendeurs: [...new Set(parties.filter((y) => y.affaire_id === x.id && y.role === roleVendeurDe(x.type_affaire)).map((y) => y.contact_id))] })),
    };
  } catch {
    return { ok: false };
  }
}

export type ErreurLien = "doute" | "sans_mandat" | "mandat_change" | "affaire_terminee" | "pas_partie";
export type EtatLien = { ok: true; mandat: string; affaire: AffaireDuBien } | { ok: false; erreur: ErreurLien };

/**
 * Le lien (bien, affaire, contact, type de mandat garde a la creation)
 * est-il certain ? `mandat` absent : creation (le type actuel sera garde).
 */
export function etatLien(m: MandatsDuBien, l: { affaireId: string | null | undefined; contactId: string; mandat?: string | null }): EtatLien {
  if (!m.ok) return { ok: false, erreur: "doute" };
  if (!m.mandat) return { ok: false, erreur: "sans_mandat" };
  if (l.mandat !== undefined && l.mandat !== m.mandat) return { ok: false, erreur: "mandat_change" };
  const affaire = m.affaires.find((x) => x.id === l.affaireId);
  if (!affaire) return { ok: false, erreur: "affaire_terminee" };
  if (!affaire.vendeurs.includes(l.contactId)) return { ok: false, erreur: "pas_partie" };
  return { ok: true, mandat: m.mandat, affaire };
}
