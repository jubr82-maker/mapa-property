// Message clair quand un envoi vers une IA est refuse (A1, A2, defaut 11 ;
// 26 dec. 2026) : accord absent, texte change, nettoyage pas sur. Serveur.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";

export async function messageRefusIA(raison: string | undefined): Promise<string> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_ia_apercu" });
  const cle = raison && t.has(`refus_${raison}` as never) ? `refus_${raison}` : raison?.startsWith("final_") ? "refus_final" : "refus_autre";
  return t(cle as never);
}
