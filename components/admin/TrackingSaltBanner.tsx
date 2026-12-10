// Bandeau rouge (etape 1, dec. 2026) : TRACKING_IP_SALT absente, le suivi des
// vues est arrete. Composant serveur ; libelles : admin_security.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { isTrackingSaltConfigured } from "@/lib/security/fingerprint";
import { TexteEntier } from "@/components/ui/NomPropre";

export async function TrackingSaltBanner() {
  if (isTrackingSaltConfigured()) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security" });
  return (
    <div role="alert" data-tracking-salt className="rounded-2xl border-2 border-red-600 bg-red-600/10 p-4 md:p-5">
      <p className="break-words font-display text-xl font-bold text-red-800 md:text-2xl">{t("salt_title")}</p>
      <p className="mt-2 break-words text-sm text-ink"><TexteEntier texte={t("salt_text")} /></p>
    </div>
  );
}
