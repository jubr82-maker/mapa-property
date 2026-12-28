// Liste plus longue que ce que l'ecran affiche (audit du 28 dec. 2026, IA14,
// IA47) : la phrase dit combien de lignes manquent, au lieu de les taire.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";

/** Lignes affichees au plus dans une liste de l'admin. */
export const LIGNES_AFFICHEES = 500;

export async function ListeCoupee({ total, affichees = LIGNES_AFFICHEES }: { total: number; affichees?: number }) {
  if (total <= affichees) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });
  return (
    <p role="status" className="rounded-xl border border-ink/15 bg-bg-soft px-4 py-3 text-sm text-ink">
      {t("list_cut", { shown: affichees, total })}
    </p>
  );
}
