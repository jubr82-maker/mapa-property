// Liste des contacts (16 dec. 2026) : vues enregistrees par Julien (nom et
// filtres). Filtres chiffres (« f1: », SQL 60) : la recherche peut porter
// un nom. Le nom donne a la vue peut lui aussi etre celui d'une personne : il
// est range avec les filtres, chiffre, et la colonne « nom » ne porte qu'un
// texte neutre (audit A22). Serveur seulement, TOUJOURS apres une garde administrateur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireFiltres, versQuery } from "@/lib/crm/liste-filtres";

export type VueEnregistree = { id: string; nom: string; query: string };
export const MAX_VUES = 20;
/** Nom de la vue, range dans les filtres chiffres. */
const CLE_NOM = "nom_vue";
const NOM_NEUTRE = "Vue";

export async function listerVues(svc: SupabaseClient): Promise<{ sql60: boolean; vues: VueEnregistree[] }> {
  const { data, error } = await svc.from("crm_vues_contacts").select("id,nom,filtres").order("cree_le").limit(MAX_VUES);
  if (error) return { sql60: !sqlAbsent(error), vues: [] };
  const vues: VueEnregistree[] = [];
  for (const r of (data as Record<string, unknown>[] | null) ?? []) {
    try {
      const o = ouvrir("crm_vues_contacts", r) as Record<string, unknown>;
      if (typeof o.filtres !== "string" || o.filtres.startsWith("f1:")) continue;
      // Relues par lireFiltres : seules des valeurs connues reviennent dans l'adresse.
      const p = new URLSearchParams(o.filtres);
      // Vue d'avant l'audit : son nom est encore dans la colonne.
      vues.push({ id: String(r.id), nom: p.get(CLE_NOM) ?? String(r.nom ?? ""), query: versQuery(lireFiltres(p)) });
    } catch {
      // Cle absente : vue illisible, non montree.
    }
  }
  return { sql60: true, vues };
}

export async function enregistrerVue(svc: SupabaseClient, qui: string, nom: string, query: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const n = nom.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60);
  if (!n) return { ok: false, erreur: "nom" };
  const filtres = new URLSearchParams(versQuery(lireFiltres(new URLSearchParams(query.slice(0, 2000)))));
  filtres.set(CLE_NOM, n);
  const { count, error: eNombre } = await svc.from("crm_vues_contacts").select("id", { count: "exact", head: true });
  if (eNombre) return { ok: false, erreur: sqlAbsent(eNombre) ? "sql60" : "lecture" };
  if ((count ?? 0) >= MAX_VUES) return { ok: false, erreur: "trop_de_vues" };
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("crm_vues_contacts", { nom: NOM_NEUTRE, filtres: filtres.toString(), cree_par: qui.slice(0, 200) || "inconnu" });
  } catch {
    return { ok: false, erreur: "cle" };
  }
  const { error } = await svc.from("crm_vues_contacts").insert(ligne);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql60" : "ecriture" };
  return { ok: true };
}

export async function supprimerVue(svc: SupabaseClient, id: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (!estUuid(id)) return { ok: false, erreur: "saisie" };
  const { error } = await svc.from("crm_vues_contacts").delete().eq("id", id);
  return error ? { ok: false, erreur: "ecriture" } : { ok: true };
}
