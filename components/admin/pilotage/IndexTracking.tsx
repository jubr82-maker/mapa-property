// Suivi des demandes d'indexation (page Controle Google) : pour chaque adresse,
// « Demandee le », puis « Google est repasse le », puis « Indexee le ».
// Composant serveur ; libelles : admin_controle.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateOnly } from "@/lib/datetime";
import type { TrackedItem } from "@/lib/pilotage/index-requests";
import { IndexRequestedCheckbox } from "@/components/admin/pilotage/IndexRequestedCheckbox";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import { STATUTS_PILOTAGE } from "@/lib/admin/aide/statuts/pilotage";

type T = Awaited<ReturnType<typeof getTranslations>>;

function Row({ item, t }: { item: TrackedItem; t: T }) {
  return (
    <li className="min-w-0 py-3" data-track-step={item.step}>
      <p className="break-all font-mono text-xs text-ink">{item.url}</p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
        <span>
          {t("track_requested", { date: formatDateOnly(item.requestedOn) })}
          {item.count > 1 ? ` (${t("attempt_done", { n: item.count })})` : null}
        </span>
        {item.crawledOn ? (
          <span className="font-semibold text-gold-text">{t("track_crawled", { date: formatDateOnly(item.crawledOn) })}</span>
        ) : item.step === "waiting" ? (
          <span className="text-ink-mid">{t("track_waiting")}</span>
        ) : null}
        {item.indexedOn ? <span className="font-semibold text-emerald-800">{t("track_indexed", { date: formatDateOnly(item.indexedOn) })}</span> : null}
      </p>
      {item.step === "again" ? <p className="mt-1 text-sm font-semibold text-red-700">{t("track_again")}</p> : null}
      {item.step !== "indexed" ? <p className="mt-1 text-xs text-ink-mid"><TexteEntier texte={t("requested_state", { state: item.key ? t(`label_${item.key}`) : t("requested_state_unknown") })} /></p> : null}
      <IndexRequestedCheckbox url={item.url} checked />
    </li>
  );
}

export async function IndexTracking({ tracked }: { tracked: TrackedItem[] }) {
  if (tracked.length === 0) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_controle" });
  const open = tracked.filter((i) => i.step !== "indexed");
  const done = tracked.filter((i) => i.step === "indexed");
  return (
    <div className="mt-8" data-index-tracking>
      <h3 className="font-display text-lg font-bold text-ink">{t("track_title", { count: open.length })}</h3>
      <p className="mt-1 max-w-3xl text-sm text-ink-mid"><TexteEntier texte={t("track_intro")} /></p>
      {/* Une explication par etape, une seule fois au-dessus de la liste. */}
      <p className="mt-2 flex flex-wrap gap-x-5 text-sm text-ink">
        {(["waiting", "crawled", "again", "indexed"] as const).map((e) => (
          <StatutExplique key={e} statut={`indexation.${e}`} compact>{STATUTS_PILOTAGE[`indexation.${e}`].nom}</StatutExplique>
        ))}
      </p>
      {open.length ? (
        <ul className="mt-2 divide-y divide-ink/10">
          {open.map((i) => (
            <Row key={i.url} item={i} t={t} />
          ))}
        </ul>
      ) : (
        <ListeVide cle="google.suivi" />
      )}
      {done.length ? (
        <details className="mt-4 border-t border-ink/10 pt-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4">
            <span className="font-medium text-ink">{t("track_done_title")}</span>
            <span className="shrink-0 font-mono text-xs text-ink-mid">{done.length}</span>
          </summary>
          <ul className="mt-2 divide-y divide-ink/10">
            {done.map((i) => (
              <Row key={i.url} item={i} t={t} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
