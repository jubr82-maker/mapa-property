// Tarifs de la visite payante pour les pages publiques (27 dec. 2026). Lus
// dans reglages_prix par le serveur, gardes en cache 5 minutes au plus et
// rafraichis a chaque enregistrement dans Pilotage (etiquette). Le serveur
// compare de toute facon le tarif accepte au tarif en vigueur. Base illisible, SQL absent ou tarif manquant : null, et le site ecrit
// « Tarif communique sur demande ». Aucun tarif de secours nulle part.
import { unstable_cache } from "next/cache";
import { supabaseService } from "@/lib/supabase-service";
import { tarifsDepuis, type TarifsVisite } from "@/lib/estimation/tarifs-visite";

export const TARIFS_VISITE_TAG = "tarifs-visite";

/** Lecture directe, sans cache (route d'estimation, Aujourd'hui). null : tarifs illisibles ou incomplets. Ne lance jamais d'erreur. */
export async function lireTarifs(): Promise<TarifsVisite | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { data, error } = await supabaseService().from("reglages_prix").select("genre, cle, valeur").like("cle", "visite_%");
    if (error) {
      console.error("[tarifs-visite] lecture impossible", { code: error.code });
      return null;
    }
    const r = { montants: {} as Record<string, number>, divers: {} as Record<string, number> };
    for (const l of (data ?? []) as { genre: string; cle: string; valeur: number | string }[]) {
      if (l.genre === "montant") r.montants[l.cle] = Number(l.valeur);
      else if (l.genre === "divers") r.divers[l.cle] = Number(l.valeur);
    }
    return tarifsDepuis(r);
  } catch {
    console.error("[tarifs-visite] base injoignable");
    return null;
  }
}

const DUREE_S = 300;
// Une lecture ratee n'est jamais mise en cache : elle sort par une erreur. La
// tranche de 5 minutes fait partie de la cle : sans elle, le cache rendrait
// encore l'ancien tarif, une fois la duree passee, pendant qu'il se rafraichit.
const enCache = unstable_cache(
  async (tranche: number) => {
    const t = await lireTarifs();
    if (!t) throw new Error(`tarifs illisibles (tranche ${tranche})`);
    return t;
  },
  ["tarifs-visite-v3"],
  { revalidate: DUREE_S, tags: [TARIFS_VISITE_TAG] },
);
// Sa seule utilite : une page faite sans tarif se refait au bout de 5 minutes, pas le lendemain.
const nouvelEssai = unstable_cache(async () => 0, ["tarifs-visite-panne"], { revalidate: DUREE_S, tags: [TARIFS_VISITE_TAG] });

export async function tarifsPublics(): Promise<TarifsVisite | null> {
  try {
    return await enCache(Math.floor(Date.now() / (DUREE_S * 1000)));
  } catch {
    await nouvelEssai().catch(() => 0);
    return null;
  }
}
