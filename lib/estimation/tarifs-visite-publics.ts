// Tarifs de la visite payante pour les pages publiques (27 dec. 2026). Lus
// dans reglages_prix par le serveur, gardes en cache et rafraichis des que
// Julien change un tarif (etiquette) : le cache ne garde donc jamais un ancien
// tarif. Base illisible, SQL absent ou tarif manquant : null, et le site ecrit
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

// Une lecture ratee n'est jamais mise en cache : elle sort par une erreur.
const enCache = unstable_cache(
  async () => {
    const t = await lireTarifs();
    if (!t) throw new Error("tarifs illisibles");
    return t;
  },
  ["tarifs-visite-v2"],
  { revalidate: 86400, tags: [TARIFS_VISITE_TAG] },
);
// Sa seule utilite : une page faite sans tarif se refait au bout de 5 minutes, pas le lendemain.
const nouvelEssai = unstable_cache(async () => 0, ["tarifs-visite-panne"], { revalidate: 300, tags: [TARIFS_VISITE_TAG] });

export async function tarifsPublics(): Promise<TarifsVisite | null> {
  try {
    return await enCache();
  } catch {
    await nouvelEssai().catch(() => 0);
    return null;
  }
}
