// Bandeau rouge de l'accueil de l'admin (etape 1, dec. 2026) : connexion
// depuis un appareil inconnu, ou appareil bloque apres 5 echecs. Reste affiche
// jusqu'a ce que Julien reponde. Composant serveur ; libelles : admin_connections.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTimeShort } from "@/lib/datetime";
import { countryName } from "@/lib/admin/device";
import type { ConnectionRow } from "@/lib/admin/connections";
import { GoLink } from "@/components/admin/pilotage/ui";
import { AckConnectionButton } from "@/components/admin/security/AckConnectionButton";
import { TexteEntier } from "@/components/ui/NomPropre";

export async function ConnectionAlerts({ alerts }: { alerts: ConnectionRow[] }) {
  if (alerts.length === 0) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_connections" });
  const fresh = alerts.some((a) => a.result !== "blocked");
  return (
    <div role="alert" data-connection-alerts className="rounded-2xl border-2 border-red-600 bg-red-600/10 p-4 md:p-5">
      <p className="break-words font-display text-xl font-bold text-red-800 md:text-2xl">{t(fresh ? "banner_device" : "banner_block")}</p>
      <ul className="mt-3 divide-y divide-red-600/20">
        {alerts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="min-w-0 break-words text-sm text-ink">
              {t(a.result === "blocked" ? "alert_block" : "alert_device", {
                date: formatDateTimeShort(a.created_at),
                device: [a.browser, a.system].filter(Boolean).join(", ") || t("unknown_device"),
                country: countryName(a.country, ADMIN_LOCALE) ?? t("unknown_country"),
              })}
            </span>
            <AckConnectionButton id={a.id} blocked={a.result === "blocked"} />
          </li>
        ))}
      </ul>
      <p className="mt-2 break-words text-sm text-ink">{t("banner_todo")}</p>
      <p className="mt-2 flex flex-wrap gap-4">
        <GoLink href="/admin/connexions"><TexteEntier texte={t("open_connections")} /></GoLink>
        <GoLink href="/admin/securite">{t("open_security")}</GoLink>
      </p>
    </div>
  );
}
