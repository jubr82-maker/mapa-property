"use server";

// Enregistrement de la disposition personnalisee du menu (27 dec. 2026).
// Session admin obligatoire (requireAdmin : liste des adresses et second
// facteur) ; validation cote serveur (lib/admin/menu-disposition.ts) ;
// ecriture de la seule ligne de l'utilisateur connecte, avec sa session
// (RLS du SQL 69 : user_id = auth.uid()).
import { requireAdmin } from "@/lib/admin/require-admin";
import { enregistrerMenu, type ResultatEnregistrement } from "@/lib/admin/menu-prefs";

export async function enregistrerMenuAction(disposition: unknown): Promise<ResultatEnregistrement> {
  const admin = await requireAdmin();
  return enregistrerMenu(admin, disposition);
}
