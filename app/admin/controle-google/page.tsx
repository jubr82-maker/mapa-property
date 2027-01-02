// Controle Google (nov. 2026) : etat du dernier controle du site et de
// Google, en trois zones (A corriger, En attente de Google, Normal), pages
// a soumettre a Google et evolution. Lecture des resultats enregistres
// (aucun appel a Google a l'ouverture). Sans SQL 39 : message clair.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateOnly, formatDateTimeShort } from "@/lib/datetime";
import { loadControleView, type Group } from "@/lib/pilotage/controle-view";
import { CATEGORIES, pathOf, type Category } from "@/lib/pilotage/controle-core";
import { LineChart } from "@/components/admin/analytics/LineChart";
import { PageHeader } from "@/components/admin/pilotage/ui";
import { ControleRunPanel } from "@/components/admin/pilotage/ControleRunPanel";
import { GoogleRefusedButton } from "@/components/admin/pilotage/GoogleRefusedButton";
import { dayOf, luxHourMinute } from "@/lib/pilotage/index-requests";
import { RequestIndexButton } from "@/components/admin/pilotage/RequestIndexButton";
import { IndexRequestedCheckbox } from "@/components/admin/pilotage/IndexRequestedCheckbox";
import { IndexTracking } from "@/components/admin/pilotage/IndexTracking";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { safeError } from "@/lib/security/safe-log";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

export const dynamic = "force-dynamic";
// Un clic sur "Lancer le controle" avance le passage pendant 45 s au plus.
export const maxDuration = 300;

const ZONE_ACCENT: Record<Category, string> = {
  a_corriger: "bg-red-600",
  attente_google: "bg-amber-500",
  normal: "bg-emerald-600",
};

function Zone({ category, groups, count, t }: { category: Category; groups: Group[]; count: number; t: Awaited<ReturnType<typeof getTranslations>> }) {
  return (
    <section id={`zone-${category}`} className="scroll-mt-6 border-t border-ink/15 pt-8">
      <header className="flex items-baseline gap-3">
        <span aria-hidden className={`mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full ${ZONE_ACCENT[category]}`} />
        <h2 className="font-display text-2xl font-bold text-ink">{t(`zone_${category}`)}</h2>
        <span className="font-mono text-sm text-ink-soft">{count}</span>
        <StatutExplique statut={`controle_google.${category}`} compact />
      </header>
      <p className="mt-1 max-w-3xl text-sm text-ink-mid">{t(`zone_${category}_intro`)}</p>
      {groups.length === 0 ? (
        <ListeVide cle="google.zone" />
      ) : (
        <div className="mt-4 divide-y divide-ink/10">
          {groups.map((g) => (
            <details key={g.key} open={category === "a_corriger"} className="group py-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4">
                <span className="font-medium text-ink">{t(`label_${g.key}`)}</span>
                <span className="shrink-0 font-mono text-xs text-ink-soft">{g.count}</span>
              </summary>
              <ul className="mt-2 space-y-3 pl-0 sm:pl-4">
                {g.items.map((it, i) => (
                  <li key={`${it.url}-${i}`} className="min-w-0">
                    <p className="break-all font-mono text-xs text-ink">{it.url}</p>
                    <p className="mt-0.5 text-sm text-ink-mid">{it.explanation}</p>
                  </li>
                ))}
                {g.count > g.items.length ? <li className="text-xs text-ink-soft">{t("more", { count: g.count - g.items.length })}</li> : null}
              </ul>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

export default async function ControleGooglePage() {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_controle" });
  const v = await loadControleView(supabase, (googleCanonical) => t("check_g_filtered_list", { googleCanonical })).catch((e: unknown) => {
    // Sans cause venue de la base, l'erreur est celle du site : a l'ecran d'erreur de la dire.
    if (!(e instanceof Error && e.cause)) throw e;
    console.error("[controle-google] lecture", safeError(e));
    return { panne: e.cause };
  });
  if ("panne" in v) {
    return (
      <>
        <AidePage route="/admin/controle-google" />
        <LectureImpossible erreur={v.panne} />
      </>
    );
  }

  if (!v.ready) {
    return (
      <>
        <AidePage route="/admin/controle-google" />
        <div className="space-y-8">
          <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />
          <p className="border-l-2 border-gold pl-4 font-display text-xl font-bold text-ink"><TexteEntier texte={t("db_not_ready")} /></p>
          {!v.keyConfigured ? <p className="text-sm text-ink-mid"><TexteEntier texte={t("no_key")} /></p> : null}
        </div>
      </>
    );
  }

  const issues = v.counts.a_corriger;
  const plan = v.requests;
  // Etape 1C : limite sur 24 heures glissantes et pause apres un refus de Google.
  const paused = v.pausedUntil;
  const blocked = plan.limitReached || Boolean(paused);
  const nowDay = dayOf(new Date().toISOString());
  const when = (iso: string) => ({ time: luxHourMinute(iso), when: dayOf(iso) === nowDay ? "today" : "tomorrow" });
  return (
    <>
    <AidePage route="/admin/controle-google" />
    <div className="space-y-10">
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />

      {/* Etat */}
      <section className="space-y-4">
        <p className={`font-display text-3xl font-bold sm:text-4xl ${issues ? "text-ink" : "text-gold"}`}>
          {issues ? t("status_issues", { count: issues }) : v.lastCheckAt ? t("status_ok") : t("never")}
        </p>
        {v.lastCheckAt ? <p className="text-sm text-ink-mid">{t("last_check", { date: formatDateTimeShort(v.lastCheckAt) })}</p> : null}
        {/* Etape 1C : un seul etat coherent (photo enregistree OU progression en direct). */}
        <ControleRunPanel
          openRuns={v.openRuns.map((r) => ({ id: r.id, kind: r.kind as "site" | "google", state: r.state, done: Number(r.counters?.done ?? 0), total: Number(r.counters?.total ?? 0) }))}
          quotaUsed={v.quotaUsed}
          keyConfigured={v.keyConfigured}
          lockRunning={v.running}
        />
      </section>

      {/* A soumettre aujourd'hui, puis suivi des demandes */}
      <section id="soumettre" className="scroll-mt-6 border-t border-ink/15 pt-8">
        <h2 className="font-display text-2xl font-bold text-ink">{t("submit_title")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-mid">{t("submit_intro")}</p>
        <div data-requested-today className={`mt-4 rounded-xl p-4 ${blocked ? "border-2 border-red-600 bg-red-600/10" : "bg-gold text-bg-contrast"}`}>
          {paused ? (
            <>
              <p className="break-words font-display text-xl font-bold text-red-800" data-index-paused>{t("refused_paused", when(paused))}</p>
              <p className="mt-1 break-words text-sm font-semibold text-red-800">{t("refused_paused_hint")}</p>
            </>
          ) : plan.limitReached && plan.nextAllowedAt ? (
            <p className="break-words font-display text-xl font-bold text-red-800" data-next-request>{t("requested_next_at", when(plan.nextAllowedAt))}</p>
          ) : (
            <p className="break-words font-display text-xl font-bold">{t("requested_24h", { count: plan.requestedLast24h, left: plan.remaining })}</p>
          )}
        </div>
        {!v.requestsReady ? (
          <p className="mt-2 text-sm font-semibold text-red-700"><TexteEntier texte={t("requested_not_ready")} /></p>
        ) : !v.trackingReady ? (
          <p className="mt-2 text-sm font-semibold text-red-700"><TexteEntier texte={t("tracking_not_ready")} /></p>
        ) : null}
        {plan.toSubmit.length === 0 ? (
          <ListeVide cle="google.soumettre" />
        ) : (
          <ol className="mt-4 divide-y divide-ink/10" data-to-submit>
            {plan.toSubmit.map((s) => (
              <li key={s.url} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-all font-mono text-xs text-ink">{s.url}</p>
                  <p className="text-xs text-ink-mid">{t(`label_${s.key}`)}</p>
                  {s.requestedOn ? <p className="text-sm font-semibold text-gold-text">{`${t("attempt_next", { n: s.attempt })}, ${t("requested_again", { date: formatDateOnly(s.requestedOn) })}`}</p> : null}
                  <IndexRequestedCheckbox url={s.url} checked={false} disabled={!v.requestsReady || blocked} />
                </div>
                <div className="flex min-w-0 flex-col gap-2 sm:items-end">
                  <RequestIndexButton url={s.url} limitReached={blocked} />
                  <GoogleRefusedButton url={s.url} baseAbsente={!v.requestsReady} />
                </div>
              </li>
            ))}
          </ol>
        )}
        {plan.later > 0 ? <p className="mt-2 text-sm text-ink-mid">{t("submit_later", { count: plan.later })}</p> : null}
        {/* Demandes des 24 dernieres heures : si Google les a refusees (quota depasse). */}
        {plan.recent.length > 0 ? (
          <div className="mt-6" data-recent-requests>
            <h3 className="font-display text-lg font-bold text-ink">{t("recent_title")}</h3>
            <p className="mt-1 max-w-3xl text-sm text-ink-mid">{t("recent_intro")}</p>
            <ol className="mt-2 divide-y divide-ink/10">
              {plan.recent.map((r) => (
                <li key={r.url} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs text-ink">{r.url}</p>
                    <p className="text-xs text-ink-mid">{t("recent_at", when(r.requestedAt))}</p>
                    <IndexRequestedCheckbox url={r.url} checked disabled={!v.requestsReady} />
                  </div>
                  <GoogleRefusedButton url={r.url} baseAbsente={!v.requestsReady} />
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <IndexTracking tracked={plan.tracked} />
      </section>

      {CATEGORIES.map((c) => (
        <Zone key={c} category={c} groups={v.zones[c]} count={v.counts[c]} t={t} />
      ))}

      {/* Evolution */}
      <section className="border-t border-ink/15 pt-8">
        <h2 className="font-display text-2xl font-bold text-ink">{t("evolution_title")}</h2>
        {v.analytics ? (
          <p className="mt-1 max-w-3xl text-sm text-ink-mid">
            {t("totals", {
              clicks: v.analytics.totals.clicks,
              impressions: v.analytics.totals.impressions,
              prevClicks: v.analytics.totals.prevClicks,
              prevImpressions: v.analytics.totals.prevImpressions,
              start: formatDateOnly(v.analytics.period.start),
              end: formatDateOnly(v.analytics.period.end),
            })}
          </p>
        ) : null}
        <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-[0.25em] text-ink-soft">{t("indexed_chart")}</h3>
            <LineChart data={v.indexHistory} label={t("indexed_chart")} emptyLabel={t("empty_data")} />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-[0.25em] text-ink-soft">{t("clicks_chart")}</h3>
            <LineChart data={v.clicksHistory} label={t("clicks_chart")} emptyLabel={t("empty_data")} />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-[0.25em] text-ink-soft">{t("impressions_chart")}</h3>
            <LineChart data={v.impressionsHistory} label={t("impressions_chart")} emptyLabel={t("empty_data")} />
          </div>
        </div>

        {v.analytics && v.analytics.pages.length > 0 ? (
          <div className="mt-10">
            <h3 className="font-display text-lg font-bold text-ink">{t("pages_traffic")}</h3>
            <ul className="mt-3 divide-y divide-ink/10">
              {v.analytics.pages.slice(0, 20).map((p) => (
                <li key={p.page} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-baseline sm:justify-between">
                  <span className="min-w-0 break-all font-mono text-xs text-ink">{pathOf(p.page) ?? p.page}</span>
                  <span className="shrink-0 font-mono text-xs text-ink-mid">
                    {t("col_clicks")} {p.clicks} ({p.prevClicks}), {t("col_impressions")} {p.impressions} ({p.prevImpressions}), {t("col_position")} {p.position}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-10">
          <h3 className="font-display text-lg font-bold text-ink">{t("positions_title")}</h3>
          <p className="mt-1 text-xs text-ink-soft"><TexteEntier texte={t("positions_note")} /></p>
          <div className="mt-4 min-w-0">
            <LineChart data={v.positions.averageByDay} label={t("positions_title")} emptyLabel={t("empty_data")} />
          </div>
          {!v.positions.available || v.positions.queries.length === 0 ? (
            <ListeVide cle="google.positions" />
          ) : (
            <ul className="mt-3 divide-y divide-ink/10">
              {v.positions.queries.map((q) => {
                const series = v.positions.days.map((d) => q.byDay[d]).filter((x): x is number => typeof x === "number");
                return (
                  <li key={q.query} className="flex items-baseline justify-between gap-4 py-2">
                    <span className="min-w-0 break-words text-sm text-ink">{q.query}</span>
                    <span className="shrink-0 text-right font-mono text-xs text-ink-mid">
                      {q.last ?? ""}
                      <span className="block text-[10px] text-ink-soft">
                        {t("col_days")} {series.length}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
    </>
  );
}
