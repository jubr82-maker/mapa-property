// Liste des contacts (16 dec. 2026) : vues enregistrees par Julien (nom et
// filtres). Filtres chiffres (« f1: », SQL 60) : la recherche peut porter
// un nom. Serveur seulement, TOUJOURS apres une garde administrateur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { filtresSansVue, lireFiltres, versQuery } from "@/lib/crm/liste-filtres";

export type VueEnregistree = { id: string; nom: string; query: string };
export const MAX_VUES = 20;

export async function listerVues(svc: SupabaseClient): Promise<{ sql60: boolean; vues: VueEnregistree[] }> {
  const { data, error } = await svc.from("crm_vues_contacts").select("id,nom,filtres").order("cree_le").limit(MAX_VUES);
  if (error) return { sql60: !sqlAbsent(error), vues: [] };
  const vues: VueEnregistree[] = [];
  for (const r of (data as Record<string, unknown>[] | null) ?? []) {
    try {
      const o = ouvrir("crm_vues_contacts", r) as Record<string, unknown>;
      if (typeof o.filtres !== "string" || o.filtres.startsWith("f1:")) continue;
      // Relues par lireFiltres : seules des valeurs connues reviennent dans l'adresse.
      vues.push({ id: String(r.id), nom: String(r.nom ?? ""), query: versQuery(lireFiltres(new URLSearchParams(o.filtres))) });
    } catch {
      // Cle absente : vue illisible, non montree.
    }
  }
  return { sql60: true, vues };
}

export async function enregistrerVue(svc: SupabaseClient, qui: string, nom: string, query: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const n = nom.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60);
  if (!n) return { ok: false, erreur: "nom" };
  const filtres = versQuery(lireFiltres(new URLSearchParams(query.slice(0, 2000))));
  const { count } = await svc.from("crm_vues_contacts").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_VUES) return { ok: false, erreur: "trop_de_vues" };
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("crm_vues_contacts", { nom: n, filtres: filtres || "vue=tous", cree_par: qui.slice(0, 200) || "inconnu" });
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

/** Une vue enregistree garde les filtres et la vue de depart ; le tri reste celui de l'ecran. */
