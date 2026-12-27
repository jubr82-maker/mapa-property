// Tarifs de la visite payante pour les pages publiques (27 dec. 2026). Lus
// dans reglages_prix par le serveur, gardes en cache et rafraichis des que
// Julien change un tarif (etiquette). Base absente ou illisible : tarifs
// d'origine, jamais d'erreur ; une panne n'est jamais mise en cache.
import { unstable_cache } from "next/cache";
import { supabaseService } from "@/lib/supabase-service";
import { TARIFS_DEFAUT, tarifsDepuis, type TarifsVisite } from "@/lib/estimation/tarifs-visite";
import { sqlAbsent } from "@/lib/crm/contacts-outils";

export const TARIFS_VISITE_TAG = "tarifs-visite";

/** Lecture directe, sans cache (route d'estimation : le tarif du moment fait foi). */
export async function lireTarifs(): Promise<TarifsVisite> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return TARIFS_DEFAUT;
  const { data, error } = await supabaseService().from("reglages_prix").select("genre, cle, valeur").like("cle", "visite_%");
  if (error) {
    // SQL 70 pas encore lance : aucun tarif n'a pu etre change.
    if (sqlAbsent(error)) return TARIFS_DEFAUT;
    throw new Error(error.code ?? "lecture");
  }
  const r = { montants: {} as Record<string, number>, divers: {} as Record<string, number> };
  for (const l of (data ?? []) as { genre: string; cle: string; valeur: number | string }[]) {
    const v = Number(l.valeur);
    if (!Number.isFinite(v)) continue;
    if (l.genre === "montant") r.montants[l.cle] = v;
    else if (l.genre === "divers") r.divers[l.cle] = v;
  }
  return tarifsDepuis(r);
}

const enCache = unstable_cache(lireTarifs, ["tarifs-visite-v1"], { revalidate: 86400, tags: [TARIFS_VISITE_TAG] });

export async function tarifsPublics(): Promise<TarifsVisite> {
  try {
    return await enCache();
  } catch (e) {
    console.error("[tarifs-visite] lecture impossible, tarifs d'origine", e instanceof Error ? e.message : "inconnue");
    return TARIFS_DEFAUT;
  }
}
