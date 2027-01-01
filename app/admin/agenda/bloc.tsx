// Bloc des rendez-vous d'une fiche. A appeler APRES la garde de la page. Rend
// un element deja pret (jamais un composant asynchrone), ou rien dans
// l'ancien admin : sa fiche ne change pas et la base n'est pas lue.
import type { ReactElement } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BlocRdvFiche } from "@/components/admin/a27/BlocRdvFiche";
import { etatA27 } from "@/lib/admin2027/activation";
import type { GenreLien } from "@/lib/crm/rendez-vous";
import { lireRendezVous, type FiltreRdv } from "@/lib/crm/rendez-vous-donnees";
import { logSensitive } from "@/lib/security/journal";

/** `id` : identifiant en base. `valeur` : ce que l'adresse de l'agenda accepte (reference ou identifiant). */
export async function blocRendezVous(svc: SupabaseClient, qui: string | null | undefined, genre: GenreLien, id: string, valeur: string): Promise<ReactElement | null> {
  if (!(await etatA27()).actif) return null;
  const r = await lireRendezVous(svc, { [genre]: id } as FiltreRdv);
  const lignes = r.ok ? r.lignes : [];
  // La fiche contact note deja sa propre ouverture ; ailleurs, les noms montres sont comptes.
  const noms = genre === "contact" ? 0 : new Set(lignes.flatMap((l) => l.contact?.reference ?? [])).size;
  if (noms) await logSensitive({ actor: qui ?? null, action: "list", target: "crm_contacts", count: noms });
  return <BlocRdvFiche etat={r.ok ? "ok" : r.erreur} lignes={lignes} lien={{ genre, valeur }} maintenant={new Date().toISOString()} />;
}
