// Bandeau rouge (etape 1, dec. 2026) : plus de 50 fiches consultees ou
// exportees en une heure, signe possible d'un vol de donnees. Reste affiche
// jusqu'a ce que Julien reponde. Composant serveur.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTimeShort } from "@/lib/datetime";
import { MASS_ACCESS_LIMIT, type MassAccessAlert } from "@/lib/security/journal";
import { GoLink } from "@/components/admin/pilotage/ui";
import { AckMassAccessButton } from "@/components/admin/security/AckMassAccessButton";

export async function MassAccessBanner({ alerts }: { alerts: MassAccessAlert[] }) {
  if (alerts.length === 0) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security_journal" });
  return (
    <div role="alert" data-mass-access className="rounded-2xl border-2 border-red-600 bg-red-600/10 p-4 md:p-5">
      <p className="break-words font-display text-xl font-bold text-red-800 md:text-2xl">{t("banner_title", { limit: MASS_ACCESS_LIMIT })}</p>
      <ul className="mt-3 divide-y divide-red-600/20">
        {alerts.map((a) => (
          <li key={a.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="min-w-0 break-words text-sm text-ink">{t("banner_line", { date: formatDateTimeShort(a.created_at), total: a.total })}</span>
            <AckMassAccessButton alertKey={a.key} />
          </li>
        ))}
      </ul>
      <p className="mt-2 break-words text-sm text-ink">{t("banner_todo")}</p>
      <p className="mt-2 flex flex-wrap gap-4">
        <GoLink href="/admin/journal-securite?days=1">{t("open_journal")}</GoLink>
        <GoLink href="/admin/securite">{t("open_security")}</GoLink>
      </p>
    </div>
  );
}
