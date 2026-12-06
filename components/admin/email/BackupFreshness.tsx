// Derniere sauvegarde de la nuit reussie (etape 0, dec. 2026), lue dans
// cron_runs et non dans l'e-mail du matin. Bandeau rouge au-dela de 36 h.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTimeShort } from "@/lib/datetime";
import { BACKUP_ALERT_HOURS, backupTooOld } from "@/lib/email/outage";

export async function BackupFreshness({ available, lastOk, now = new Date() }: { available: boolean; lastOk: string | null; now?: Date }) {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_email_outage" });
  const old = backupTooOld(lastOk, now);
  const line = lastOk ? t("backup_last_ok", { date: formatDateTimeShort(lastOk) }) : available ? t("backup_never") : t("backup_not_ready");
  if (!old) {
    return (
      <p data-backup-freshness="ok" className="break-words text-base font-semibold text-ink">
        {line}
      </p>
    );
  }
  return (
    <div role="alert" data-backup-freshness="old" className="rounded-2xl border-2 border-red-600 bg-red-600/10 p-4">
      <p className="break-words font-display text-xl font-bold text-red-800">{t("backup_old_title", { hours: BACKUP_ALERT_HOURS })}</p>
      <p className="mt-1 break-words text-sm text-ink">{line}</p>
      <p className="mt-1 break-words text-sm text-ink">{t("backup_old_todo")}</p>
    </div>
  );
}
