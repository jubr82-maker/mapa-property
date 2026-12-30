// Barometre de la demande (30 dec. 2026) : correspondances donnees a la
// fonction du SQL 87, et sa lecture. Prepare, branche nulle part : le SQL 87
// n'est pas lance et aucun ecran ne l'affiche encore.
// Serveur seulement (referentiel complet des localites).
import type { SupabaseClient } from "@supabase/supabase-js";
import { LU_COMMUNES, LU_PLACES } from "@/lib/geo/lu-localities";
import { PROPERTY_TYPES, crmSearchTypeOf } from "@/lib/taxonomy/property-types";

/** Memes caracteres que public.mapa_barometre_cle (SQL 87). */
export const ACCENTS = "àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ";
export const SANS_ACCENTS = "aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn";

export function cleBarometre(texte: string): string {
  return [...texte].map((c) => SANS_ACCENTS[ACCENTS.indexOf(c)] ?? c).join("").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Cle vers valeur ; une cle qui menerait a deux valeurs est retiree, rien n'est devine. */
function sansAmbigu(paires: Iterable<readonly [string, string]>): Record<string, string> {
  const vues = new Map<string, Set<string>>();
  for (const [nom, valeur] of paires) {
    const cle = cleBarometre(nom);
    if (cle) vues.set(cle, (vues.get(cle) ?? new Set()).add(valeur));
  }
  return Object.fromEntries([...vues].filter(([, v]) => v.size === 1).map(([k, v]) => [k, [...v][0]]));
}

/** Localite, quartier ou commune vers commune. Le nom exact d'une commune l'emporte. */
export function lieuxVersCommune(): Record<string, string> {
  return {
    ...sansAmbigu(LU_PLACES.map((p) => [p.name, p.commune] as const)),
    ...sansAmbigu(LU_COMMUNES.map((c) => [c.name, c.name] as const)),
    [cleBarometre("Luxembourg-Ville")]: "Luxembourg",
  };
}

/** Type du bien (slug ou synonyme) vers famille : celles des recherches du CRM, plus « parking » et « autre ». */
export function typesVersFamille(): Record<string, string> {
  const famille = (slug: string, groupe: string) => crmSearchTypeOf(slug) ?? (groupe === "parkings_annexes" ? "parking" : "autre");
  return {
    ...sansAmbigu(PROPERTY_TYPES.flatMap((t) => t.terms.map((x) => [x, famille(t.slug, t.group)] as const))),
    ...sansAmbigu(PROPERTY_TYPES.map((t) => [t.slug, famille(t.slug, t.group)] as const)),
  };
}

export interface LigneBarometre {
  commune: string;
  operation: string;
  type_bien: string;
  tranche_prix: string;
  /** Toujours 5 ou plus : un groupe plus petit n'est pas renvoye. */
  nombre: number;
}

/** Lecture apres controle de la session admin. SQL 87 absent ou panne : null, jamais un chiffre invente. */
export async function lireBarometre(sb: SupabaseClient): Promise<LigneBarometre[] | null> {
  const { data, error } = await sb.rpc("mapa_barometre_demande", { p_lieux: lieuxVersCommune(), p_types: typesVersFamille() });
  if (error) {
    console.error("[barometre_demande]", error.code);
    return null;
  }
  return (data ?? []) as LigneBarometre[];
}
