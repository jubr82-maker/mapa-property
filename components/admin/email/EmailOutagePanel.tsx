// Panne des e-mails (etape 0, dec. 2026) : bandeau rouge en haut de
// l'accueil de l'admin et de Sante du site, compteur rouge des demandes
// recues pendant la panne (accueil seulement). Composants serveur.
// Libelles : admin_email_outage.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTimeShort } from "@/lib/datetime";
import { outageReasonKey } from "@/lib/email/outage";
import type { EmailOutageState } from "@/lib/email/outage-store";
import { GoLink } from "@/components/admin/pilotage/ui";
import { AckOutageButton } from "@/components/admin/email/AckOutageButton";
import { TexteEntier } from "@/components/ui/NomPropre";

/** Bandeau rouge, toujours en haut de page, seulement pendant une panne. */
export async function EmailOutageBanner({ state }: { state: EmailOutageState }) {
  if (!state.outage.active || !state.outage.since) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_email_outage" });
  return (
    <div role="alert" data-email-outage className="rounded-2xl border-2 border-red-600 bg-red-600/10 p-4 md:p-5">
      <p className="break-words font-display text-xl font-bold text-red-800 md:text-2xl">
        {t("banner", { date: formatDateTimeShort(state.outage.since), reason: t(outageReasonKey(state.outage.reason)) })}
      </p>
      <p className="mt-2 break-words text-sm text-ink">{t("banner_count", { count: state.outage.failures, code: state.outage.reason ?? "" })}</p>
      {state.outage.isolatedSuccess ? <p className="mt-1 break-words text-sm text-ink">{t("banner_isolated", { date: formatDateTimeShort(state.outage.isolatedSuccess) })}</p> : null}
      <p className="mt-1 break-words text-sm text-ink"><TexteEntier texte={t("banner_todo")} /></p>
    </div>
  );
}

/** Compteur rouge et liste des demandes dont l'e-mail n'est pas parti. */
export async function OutageRequestsCounter({ state }: { state: EmailOutageState }) {
  if (state.requests.length === 0) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_email_outage" });
  return (
    <section data-outage-requests className="rounded-2xl border-2 border-red-600 bg-bg-soft p-4 md:p-5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="font-display text-5xl font-bold text-red-700" data-outage-count>
          {state.requests.length}
        </p>
        <h2 className="break-words font-display text-xl font-bold text-red-800">{t("requests_title")}</h2>
      </div>
      <p className="mt-2 break-words text-sm text-ink"><TexteEntier texte={t("requests_intro")} /></p>
      <ul className="mt-3 divide-y divide-ink/10">
        {state.requests.map((r) => (
          <li key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="break-words text-sm text-ink">
              {t(`kind_${r.kind}`)} <span className="text-ink-mid">{t("received_on", { date: formatDateTimeShort(r.created_at) })}</span>
            </span>
            <GoLink href={r.href}>{t("open")}</GoLink>
          </li>
        ))}
      </ul>
      <AckOutageButton />
    </section>
  );
}
