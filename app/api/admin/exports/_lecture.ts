// Lecture commune des exports Excel (audit du 28 dec. 2026, I66, I67, E35) :
// toute la table, page par page, ou aucun fichier. Avant, une panne donnait un
// fichier vide et une longue liste etait coupee, sans rien dire.
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { toutesPages } from "@/lib/crm/pages";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { safeError } from "@/lib/security/safe-log";

type Reponse = { data: unknown; error: { code?: string; message?: string } | null };

/**
 * Essaie chaque liste de colonnes, de la plus complete a la plus ancienne ; on
 * passe a la suivante seulement si une colonne n'existe pas encore. Toute
 * autre erreur rend null : l'appelant refuse l'export (exportIllisible).
 */
export async function lireExport<R>(table: string, colonnes: readonly string[], page: (colonnes: string, de: number, a: number) => PromiseLike<Reponse>): Promise<{ lignes: R[]; complet: boolean } | null> {
  for (const [i, c] of colonnes.entries()) {
    const { data, error } = await toutesPages((de, a) => page(c, de, a));
    if (!error) return { lignes: data as R[], complet: i === 0 };
    if (error.code !== "42703") {
      console.error(`[export] lecture impossible : ${table}`, safeError(error));
      return null;
    }
  }
  return null;
}

/** 503 en texte lisible : le bouton d'export est un simple lien. */
export async function exportIllisible(): Promise<NextResponse> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });
  return new NextResponse(t("export_unreadable"), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });
}
