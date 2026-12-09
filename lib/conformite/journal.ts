// Chantier 2A (dec. 2026) : journal des acces a la conformite (qui, quoi,
// quand). Chaque ouverture d'un dossier, d'une piece ou d'une alerte, chaque
// export et chaque envoi y laisse une ligne. La table refuse toute
// modification et toute suppression (SQL 49).
// Jamais de nom de client : seulement la reference de l'objet ouvert.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionJournal, ObjetJournal } from "@/lib/conformite/listes";

export type LigneJournal = {
  qui: string;
  objet: ObjetJournal;
  action: ActionJournal;
  cible_reference?: string | null;
  cible_id?: string | null;
  export_id?: string | null;
  detail?: string | null;
};

/** Ligne prete a ecrire : detail borne, reference au bon format ou rien. */
export function ligneJournal(l: LigneJournal): Record<string, unknown> {
  const ref = typeof l.cible_reference === "string" && /^(C|B|A|KYC|AL)-\d{4}-\d{3,}$/.test(l.cible_reference) ? l.cible_reference : null;
  return {
    qui: String(l.qui ?? "").trim().toLowerCase().slice(0, 200) || "inconnu",
    objet: l.objet,
    action: l.action,
    cible_reference: ref,
    cible_id: l.cible_id ?? null,
    export_id: l.export_id ?? null,
    detail: l.detail ? String(l.detail).replace(/[\r\n]+/g, " ").slice(0, 300) : null,
  };
}

/**
 * Ecrit la ligne. Renvoie false si le journal est indisponible : l'appelant
 * REFUSE alors l'acces (pas d'ouverture sans trace).
 */
export async function journaliser(svc: SupabaseClient, l: LigneJournal): Promise<boolean> {
  const { error } = await svc.from("journal_acces_conformite").insert(ligneJournal(l));
  if (error) console.error("[conformite/journal] ecriture impossible", { code: error.code });
  return !error;
}
