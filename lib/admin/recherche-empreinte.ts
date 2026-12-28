// Barriere IA (15 dec. 2026) : recherche exacte d'un e-mail ou d'un
// telephone dans les demandes du site et les mandats, par l'empreinte « h1: »
// (SQL 56 ; mandats et recherches : SQL 78), sans rien dechiffrer en base.
// Complete la recherche libre de l'admin, qui se fait apres dechiffrement
// cote serveur. Colonne absente (SQL pas lance) ou cle absente : ensemble vide, la recherche libre reste.
// Serveur seulement, apres la verification de l'acces admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleFormulaire, empreintesRecherche, type TableFormulaire } from "@/lib/security/formulaires-crypto";

export async function idsParEmpreinte(svc: SupabaseClient, table: TableFormulaire, texte: string | null | undefined): Promise<Set<string>> {
  const out = new Set<string>();
  if (!texte || !texte.trim()) return out;
  const { email, telephone } = empreintesRecherche(texte);
  const cle = cleFormulaire(table);
  const essais: [string, string][] = [];
  if (email) essais.push(["empreinte_email", email]);
  if (telephone) essais.push(["empreinte_telephone", telephone]);
  for (const [col, h] of essais) {
    try {
      const { data, error } = await svc.from(table).select(cle).eq(col, h).limit(200);
      if (error) continue;
      for (const r of (data ?? []) as unknown as Record<string, unknown>[]) out.add(String(r[cle]));
    } catch {
      // recherche exacte indisponible : la recherche libre suffit
    }
  }
  return out;
}
