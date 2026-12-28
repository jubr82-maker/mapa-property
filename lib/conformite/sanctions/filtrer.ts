// Chantier 2A (dec. 2026) : filtrage d'une personne sur les listes de
// sanctions de l'Union europeenne et des Nations unies, avec enregistrement
// date dans kyc_filtrages (version de la liste comprise).
// Le nom est dechiffre et compare SUR LE SERVEUR : il ne part ni vers une
// IA, ni vers un service exterieur, ni dans un journal.
// A appeler apres la garde administrateur (requireAdmin).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { rechercherNom, SEUIL_PAR_DEFAUT, type ResultatRecherche } from "@/lib/conformite/sanctions/recherche";
import type { EntreeSanctions } from "@/lib/conformite/sanctions/types";

type EntreeChargee = Pick<EntreeSanctions, "identifiant_source" | "nom_principal" | "noms_normalises" | "dates_naissance" | "nationalites" | "type_entree">;

// Copie en memoire de la version active (une par liste), rechargee si la
// version change.
const cache = new Map<ListeSanctions, { id: string; version: string; entrees: EntreeChargee[] }>();

/** null : aucune version active ; « lecture » : la base n'a pas repondu (audit I202). */
async function listeActive(svc: SupabaseClient, liste: ListeSanctions) {
  const { data: l, error: eL } = await svc.from("sanctions_listes").select("id,version").eq("liste", liste).eq("active", true).maybeSingle();
  if (eL) return "lecture" as const;
  if (!l) return null;
  const enCache = cache.get(liste);
  if (enCache && enCache.id === l.id) return enCache;
  const entrees: EntreeChargee[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc
      .from("sanctions_entrees")
      .select("identifiant_source,nom_principal,noms_normalises,dates_naissance,nationalites,type_entree")
      .eq("liste_id", l.id)
      .order("id")
      .range(de, de + 999);
    if (error) return "lecture" as const;
    entrees.push(...((data ?? []) as EntreeChargee[]));
    if (!data || data.length < 1000) break;
  }
  const v = { id: l.id as string, version: l.version as string, entrees };
  cache.set(liste, v);
  return v;
}

export type FiltrageFait = { source: "sanctions_ue" | "sanctions_onu"; version: string | null; recherche: ResultatRecherche | null; erreur?: string };

/**
 * Filtre un nom (deja dechiffre) sur les deux listes et enregistre un
 * filtrage par liste. Liste absente, liste ou seuil illisible : aucun
 * enregistrement, erreur rendue.
 */
export async function filtrerPersonne(
  svc: SupabaseClient,
  input: { dossierId: string; contactId: string; nom: string; type?: "personne" | "entite"; seuil?: number; maintenant?: Date },
): Promise<FiltrageFait[]> {
  const { data: reglages, error: eR } = await svc.from("conformite_reglages").select("seuil_ressemblance").eq("id", 1).maybeSingle();
  const seuil = input.seuil ?? (reglages?.seuil_ressemblance ? Number(reglages.seuil_ressemblance) : SEUIL_PAR_DEFAUT);
  const out: FiltrageFait[] = [];
  for (const liste of ["ue", "onu"] as const) {
    const source = liste === "ue" ? "sanctions_ue" : "sanctions_onu";
    const l = eR && input.seuil === undefined ? "lecture" : await listeActive(svc, liste);
    if (!l || l === "lecture") {
      out.push({ source, version: null, recherche: null, erreur: l ?? "liste_absente" });
      continue;
    }
    const r = rechercherNom(input.nom, l.entrees, { seuil, type: input.type });
    const { error } = await svc.from("kyc_filtrages").insert({
      dossier_id: input.dossierId,
      contact_id: input.contactId,
      source,
      fait_le: (input.maintenant ?? new Date()).toISOString(),
      resultat: r.resultat,
      version_liste: l.version,
      sanctions_liste_id: l.id,
      meilleur_score: r.meilleur_score,
    });
    out.push({ source, version: l.version, recherche: r, ...(error ? { erreur: `enregistrement:${error.code ?? "?"}` } : {}) });
  }
  return out;
}
