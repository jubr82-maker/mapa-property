// Chantier 2B (dec. 2026) : petites lectures partagees par les pages de
// l'espace conformite. Serveur seulement ; chaque fonction recoit le client
// de service cree par la page APRES sa garde admin (jamais cree ici).
import type { SupabaseClient } from "@supabase/supabase-js";
import { erreurSchema, type EtatListe, type ReglagesConformite } from "@/lib/conformite/ecrans/espace";

type Ligne = Record<string, unknown>;

export const un = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export async function lireReglages(svc: SupabaseClient): Promise<{ reglages: ReglagesConformite | null; sql: boolean }> {
  const { data, error } = await svc.from("conformite_reglages").select("*").eq("id", 1).maybeSingle();
  if (error) return { reglages: null, sql: erreurSchema(error.code) };
  if (!data) return { reglages: null, sql: false };
  const d = data as Ligne;
  const texte = (k: string) => (typeof d[k] === "string" && d[k] !== "" ? (d[k] as string) : null);
  return {
    sql: false,
    reglages: {
      responsable_nom: texte("responsable_nom"),
      responsable_fonction: texte("responsable_fonction"),
      responsable_email: texte("responsable_email"),
      suppleant_nom: texte("suppleant_nom"),
      suppleant_email: texte("suppleant_email"),
      nomination_signee_le: texte("nomination_signee_le"),
      goaml_acces_le: texte("goaml_acces_le"),
      politique_version: texte("politique_version"),
      politique_approuvee_le: texte("politique_approuvee_le"),
      evaluation_risques_le: texte("evaluation_risques_le"),
      traduction_en_validee: d.traduction_en_validee === true,
      traduction_de_validee: d.traduction_de_validee === true,
      seuil_ressemblance: Number(d.seuil_ressemblance ?? 0.85),
    },
  };
}

export async function lireListes(svc: SupabaseClient): Promise<EtatListe[]> {
  const { data } = await svc.from("sanctions_listes").select("liste,version,telecharge_le,nb_entrees,active").order("telecharge_le", { ascending: false }).limit(20);
  return ((data ?? []) as Ligne[]).map((l) => ({
    liste: l.liste === "onu" ? "onu" : "ue",
    version: (l.version as string) ?? null,
    telecharge_le: (l.telecharge_le as string) ?? null,
    nb_entrees: Number(l.nb_entrees ?? 0),
    active: l.active === true,
  }));
}

/** Nombre de lignes d'une table, avec un filtre simple facultatif. */
export async function compter(svc: SupabaseClient, table: string, filtre?: { eq?: [string, string]; dans?: [string, string[]] }): Promise<{ n: number; sql: boolean }> {
  let q = svc.from(table).select("id", { count: "exact", head: true });
  if (filtre?.eq) q = q.eq(filtre.eq[0], filtre.eq[1]);
  if (filtre?.dans) q = q.in(filtre.dans[0], filtre.dans[1]);
  const { count, error } = await q;
  return { n: count ?? 0, sql: !!error && erreurSchema(error.code) };
}

export async function derniereDate(svc: SupabaseClient, table: string, col: string): Promise<string | null> {
  const { data } = await svc.from(table).select(col).order(col, { ascending: false }).limit(1);
  const l = ((data ?? []) as unknown as Ligne[])[0];
  return l && typeof l[col] === "string" ? (l[col] as string) : null;
}
