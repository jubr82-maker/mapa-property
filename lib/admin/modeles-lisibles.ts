// Modeles d'annonces modifies par l'agence (table listing_templates) :
// loadListingModels (lib/listing/model-server.ts) rend les modeles d'origine
// quand la lecture echoue, sans le dire. L'editeur s'ouvrait alors sur ces
// textes d'origine, et les enregistrer remplacait ceux de l'agence (audit du
// 28 dec. 2026, I133). Cette petite lecture repond a une seule question.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { safeError } from "@/lib/security/safe-log";

/** Faux apres une panne ; une table pas encore creee (SQL 17) n'en est pas une. */
export async function modelesLisibles(supabase: SupabaseClient): Promise<boolean> {
  const { error } = await supabase.from("listing_templates").select("part").limit(1);
  if (!error || isMissingRelation(error.code)) return true;
  console.error("[listing] modeles illisibles", safeError(error));
  return false;
}
