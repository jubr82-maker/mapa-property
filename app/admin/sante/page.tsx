// Sante du site (oct. 2026) : echeances, dernier deploiement, sauvegardes,
// tache planifiee, performance (mesures enregistrees, jamais lancees a
// l'ouverture), formulaires et e-mails.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateOnly, formatDateTimeShort } from "@/lib/datetime";
import { Fragment } from "react";
import { loadPsiHistory, psiConfigured, resolvePsiPaths, type PsiRow } from "@/lib/pilotage/psi";
import { LCP_PHASE_ORDER, type LcpDiagnosis } from "@/lib/pilotage/lcp-diagnosis";
import { loadCronRuns, loadEmailLog, loadFormHealth } from "@/lib/pilotage/health";
import { deployInfo, domainStatus, loadBackupStatus } from "@/lib/pilotage/site-facts";
import { fetchLatestInterestRates } from "@/lib/data";
import { effectiveRates, formatRateMonth, retardTaux } from "@/lib/rates";
import { ClaudeAlerts } from "@/components/admin/ClaudeAlerts";
import { claudeAlerts } from "@/lib/claude/deadlines";
import { loadClaudeDeadlines } from "@/lib/claude/deadlines-store";
import { loadClaudeUsage } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import { CWV_THRESHOLDS, PSI_MANUAL_COOLDOWN_MINUTES, PSI_PATHS, PSI_STRATEGIES } from "@/lib/pilotage/config";
import { LineChart } from "@/components/admin/analytics/LineChart";
import { Card, Empty, PageHeader, Pill, Section, Stat, Table, Td, type Tone } from "@/components/admin/pilotage/ui";
import { RunPerformanceButton } from "@/components/admin/pilotage/RunPerformanceButton";
import { RunBackupButton } from "@/components/admin/pilotage/RunBackupButton";
import { loadEmailOutage, loadLastBackupSuccess } from "@/lib/email/outage-store";
import { EmailOutageBanner } from "@/components/admin/email/EmailOutagePanel";
import { TrackingSaltBanner } from "@/components/admin/TrackingSaltBanner";
import { BackupFreshness } from "@/components/admin/email/BackupFreshness";
import { TestEmailButton } from "@/components/admin/email/TestEmailButton";

import { Valeur } from "@/components/ui/Valeur";
import { EmailJournalTable } from "@/components/admin/email/EmailJournalTable";
import { insecable } from "@/lib/format/numbers";
import { formatDecimal, formatWithUnit } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
export const dynamic = "force-dynamic";
// Sauvegarde a la demande (action de cette page) : jusqu'a 300 s, comme la
// tache nocturne (formule Hobby, Fluid Compute).
export const maxDuration = 300;

function tone(value: number | null, good: number, poor: number): Tone {
  if (value === null) return "neutral";
  return value <= good ? "ok" : value <= poor ? "warning" : "critical";
}

const ms = (v: number | null) => (v === null ? "" : `${Math.round(v)} ms`);
const sec = (v: number | null) => (v === null ? "" : formatWithUnit(v / 1000, "s", ADMIN_LOCALE, { decimals: 1 }));

export default async function SantePage() {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_pilotage" });
  const tr = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude_reminders" });
  // Echeances Claude (nov. 2026) : memes bandeaux que le tableau de bord.
  const usdPerEur = await getUsdPerEur();
  const [claudeUsage, claudeDeadlines] = await Promise.all([loadClaudeUsage(supabase, usdPerEur), loadClaudeDeadlines(supabase)]);
  const claude = claudeAlerts(claudeDeadlines, claudeUsage.remainingUsd, new Date());
  const [psi, forms, emails, cron, backup, ratesRow, emailOutage, lastBackup] = await Promise.all([
    loadPsiHistory(90),
    loadFormHealth(14),
    loadEmailLog(100),
    loadCronRuns(30),
    loadBackupStatus(),
    fetchLatestInterestRates(),
    loadEmailOutage(),
    loadLastBackupSuccess(),
  ]);
  // Taux BCE (30 dec. 2026) : retard mesure sur le calendrier de publication de
  // la BCE. Attente signalee apres 7 jours, alerte rouge apres 45 jours.
  const ecb = effectiveRates(ratesRow);
  const ratesMonth = formatRateMonth(ecb.month, ADMIN_LOCALE);
  const ratesRetard = retardTaux(ecb.month);
  const ratesStale = ratesRetard.etat === "alerte";
  const ratesHints = [
    ratesRetard.etat !== "a_jour" && ratesRetard.moisManquant
      ? t("rates_late_hint", { month: formatRateMonth(ratesRetard.moisManquant, ADMIN_LOCALE), days: ratesRetard.jours })
      : null,
    ecb.isFallback ? t("rates_fallback_hint", { month: ratesMonth }) : null,
  ].filter(Boolean);
  const domain = domainStatus();
  const deploy = deployInfo();

  // Derniere mesure par page et par strategie.
  const latest: PsiRow[] = [];
  // Un exemple de chaque modele de page (nov. 2026) : fiche et article
  // choisis parmi les contenus publies.
  const measuredPaths = await resolvePsiPaths();
  for (const p of measuredPaths) {
    for (const s of PSI_STRATEGIES) {
      const r = psi.rows.find((x) => x.url.endsWith(p) && x.strategy === s);
      if (r) latest.push(r);
    }
  }
  const homeMobile = psi.rows
    .filter((r) => r.url.endsWith(PSI_PATHS[0]) && r.strategy === "mobile" && r.performance !== null)
    .slice()
    .reverse()
    .map((r) => ({ date: r.created_at, value: r.performance as number }));

  return (
    <>
    <AidePage route="/admin/sante" />
    <div className="space-y-12">
      <EmailOutageBanner state={emailOutage} />
      <TrackingSaltBanner />
      <PageHeader eyebrow={t("eyebrow")} title={t("health_title")} intro={t("health_intro")} />
      {/* Sauvegarde de la nuit (etape 0) : lue dans cron_runs, pas dans l'e-mail. */}
      <BackupFreshness available={lastBackup.available} lastOk={lastBackup.lastOk} />

      <Section id="claude" title={tr("health_title")}>
        {claude.length ? (
          <ClaudeAlerts alerts={claude} usdPerEur={usdPerEur} />
        ) : (
          <p className="text-sm text-ink-mid">
            <TexteEntier texte={tr("health_ok", {
              key: formatDateOnly(claudeDeadlines.apiKeyExpiresOn),
              credit: claudeDeadlines.credit ? formatDateOnly(claudeDeadlines.credit.expiresOn) : tr("credit_not_set"),
            })} />
          </p>
        )}
        {!claudeDeadlines.remindersReady ? <p className="text-xs text-ink-soft"><TexteEntier texte={tr("not_ready", { date: formatDateOnly(claudeDeadlines.apiKeyExpiresOn) })} /></p> : null}
      </Section>

      <Section id="echeances" title={t("deadlines_title")}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Stat
            label={t("domain_label", { domain: domain.domain })}
            value={insecable(formatDateOnly(domain.expiresOn))}
            hint={t("domain_days_left", { days: domain.daysLeft })}
            tone={domain.alert ? (domain.daysLeft <= 30 ? "critical" : "warning") : "ok"}
          />
          <Stat
            label={t("deploy_label")}
            value={deploy.commit ?? t("deploy_unknown")}
            hint={[deploy.builtAt ? t("deploy_built", { date: formatDateTimeShort(deploy.builtAt) }) : null, deploy.message].filter(Boolean).join(" : ") || undefined}
          />
          <Stat
            label={t("backup_label")}
            value={backup.status === "ok" || backup.status === "late" ? formatDateTimeShort(backup.lastAt) : t(`backup_${backup.status}`)}
            hint={
              backup.status === "ok" || backup.status === "late"
                ? t("backup_hint", { count: backup.count, size: backup.sizeBytes ? Math.round(backup.sizeBytes / 1024 / 1024 * 10) / 10 : 0 })
                : undefined
            }
            tone={backup.status === "ok" ? "ok" : backup.status === "late" || backup.status === "error" ? "warning" : backup.status === "none" ? "critical" : "neutral"}
          />
          <Stat
            label={t("rates_label")}
            value={ratesStale ? t("rates_stale", { month: ratesMonth }) : ratesMonth}
            hint={ratesHints.length ? ratesHints.join(" ") : t("rates_ok_hint")}
            tone={ratesStale ? "critical" : ratesHints.length ? "warning" : "ok"}
          />
        </div>
        <p id="sauvegardes" className="text-xs text-ink-soft"><TexteEntier texte={t("backup_note")} /></p>
        <RunBackupButton />
      </Section>

      <Section id="performance" title={t("perf_title")} intro={t("perf_intro", { minutes: PSI_MANUAL_COOLDOWN_MINUTES })}>
        <RunPerformanceButton />
        <Card title={t("perf_thresholds")}>
          <ul className="space-y-1 text-sm text-ink-mid">
            <li><TexteEntier texte={t("threshold_lcp", { good: CWV_THRESHOLDS.lcpMs.good / 1000, poor: CWV_THRESHOLDS.lcpMs.poor / 1000 })} /></li>
            <li><TexteEntier texte={t("threshold_inp", { good: CWV_THRESHOLDS.inpMs.good, poor: CWV_THRESHOLDS.inpMs.poor })} /></li>
            <li><TexteEntier texte={t("threshold_cls", { good: CWV_THRESHOLDS.cls.good, poor: CWV_THRESHOLDS.cls.poor })} /></li>
          </ul>
          <p className="mt-2 text-xs text-ink-soft">{t("threshold_note")}</p>
        </Card>
        {!psiConfigured() ? <Empty><TexteEntier texte={t("psi_not_configured")} /></Empty> : null}
        {!psi.available ? (
          <Empty>{t("psi_not_ready")}</Empty>
        ) : latest.length === 0 ? (
          <ListeVide cle="sante.vitesse" />
        ) : (
          <>
            <Table head={[t("col_page"), t("col_device"), t("col_score"), t("col_lcp"), t("col_inp"), t("col_cls"), t("col_measured")]}>
              {latest.map((r) => (
                <Fragment key={`${r.url}-${r.strategy}`}>
                <tr>
                  <Td mono>{new URL(r.url).pathname}</Td>
                  <Td>{t(`device_${r.strategy}`)}</Td>
                  <Td>{r.error ? <Pill tone="critical">{t("psi_failed")}</Pill> : <Pill tone={tone(r.performance === null ? null : 100 - r.performance, 10, 50)}>{r.performance ?? ""}</Pill>}</Td>
                  <Td>
                    <Pill tone={tone(r.field_lcp_ms ?? r.lcp_ms, CWV_THRESHOLDS.lcpMs.good, CWV_THRESHOLDS.lcpMs.poor)}>{sec(r.field_lcp_ms ?? r.lcp_ms)}</Pill>
                  </Td>
                  <Td>
                    {r.field_inp_ms !== null ? (
                      <Pill tone={tone(r.field_inp_ms, CWV_THRESHOLDS.inpMs.good, CWV_THRESHOLDS.inpMs.poor)}>{ms(r.field_inp_ms)}</Pill>
                    ) : (
                      <span className="text-xs text-ink-soft">{r.tbt_ms !== null ? t("inp_lab", { tbt: Math.round(r.tbt_ms) }) : ""}</span>
                    )}
                  </Td>
                  <Td>
                    <Pill tone={tone(r.field_cls ?? r.cls, CWV_THRESHOLDS.cls.good, CWV_THRESHOLDS.cls.poor)}>{(r.field_cls ?? r.cls) === null ? "" : formatDecimal((r.field_cls ?? r.cls) as number, ADMIN_LOCALE, { maxDecimals: 2 })}</Pill>
                  </Td>
                  <Td mono><Valeur type="dateHeureCourte" valeur={r.created_at} /></Td>
                </tr>
                {r.strategy === "mobile" && !r.error ? (
                  <tr data-lcp-cause>
                    <td colSpan={7} className="px-3 pb-3">
                      <LcpCause d={r.lcp_diagnosis ?? null} t={t} />
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              ))}
            </Table>
            <p className="text-xs text-ink-soft">{t("perf_field_note")}</p>
            <Card title={t("perf_trend", { path: PSI_PATHS[0] })}>
              <LineChart data={homeMobile} label={t("perf_trend", { path: PSI_PATHS[0] })} emptyLabel={t("empty_data")} />
            </Card>
          </>
        )}
      </Section>

      <Section id="tache" title={t("cron_title")} intro={t("cron_intro")}>
        {!cron.available ? (
          <Empty>{t("cron_not_ready")}</Empty>
        ) : cron.rows.length === 0 ? (
          <ListeVide cle="sante.tache" />
        ) : (
          <>
          <p className="flex flex-wrap gap-x-5">
            <StatutExplique statut="resultat.ok" compact><Pill tone="ok">{t("result_ok")}</Pill></StatutExplique>
            <StatutExplique statut="resultat.failed" compact><Pill tone="critical">{t("result_failed")}</Pill></StatutExplique>
          </p>
          <Table head={[t("col_date"), t("col_task"), t("col_result"), t("col_detail")]}>
            {cron.rows.map((r, i) => (
              <tr key={i}>
                <Td mono><Valeur type="dateHeureCourte" valeur={r.created_at} /></Td>
                <Td>{t.has(`task_${r.task}`) ? t(`task_${r.task}`) : r.task}</Td>
                <Td>
                  <Pill tone={r.ok ? "ok" : "critical"}>{r.ok ? t("result_ok") : t("result_failed")}</Pill>
                </Td>
                <Td mono texte>{r.detail ?? ""}</Td>
              </tr>
            ))}
          </Table>
          </>
        )}
      </Section>

      <Section id="formulaires" title={t("forms_title")} intro={t("forms_intro")}>
        {!forms.available ? (
          <Empty>{t("forms_not_ready")}</Empty>
        ) : forms.rows.length === 0 ? (
          <ListeVide cle="sante.formulaires" />
        ) : (
          <Table head={[t("col_day"), t("col_form"), t("outcome_ok"), t("outcome_captcha"), t("outcome_rate_limited"), t("outcome_db_error"), t("outcome_invalid"), t("outcome_ecartes")]} nums={[2, 3, 4, 5, 6, 7]}>
            {forms.rows.map((r) => (
              <tr key={`${r.date}-${r.form}`}>
                <Td mono><Valeur type="date" valeur={r.date} /></Td>
                <Td>{t.has(`form_${r.form}`) ? t(`form_${r.form}`) : r.form}</Td>
                <Td mono num>{r.ok}</Td>
                <Td mono num>{r.captcha}</Td>
                <Td mono num>{r.rate_limited}</Td>
                <Td mono num>{r.db_error + r.error > 0 ? <Pill tone="critical">{r.db_error + r.error}</Pill> : 0}</Td>
                <Td mono num>{r.invalid}</Td>
                <Td mono num>{r.robot + r.essai + r.refuse}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section id="emails" title={t("emails_title")} intro={t("emails_intro")}>
        <TestEmailButton />
        {!emails.available ? (
          <Empty><TexteEntier texte={t("emails_not_ready")} /></Empty>
        ) : emails.rows.length === 0 ? (
          <ListeVide cle="sante.emails" />
        ) : (
          <>
            <p className="flex flex-wrap gap-x-5">
              <StatutExplique statut="resultat.ok" compact><Pill tone="ok">{t("result_ok")}</Pill></StatutExplique>
              <StatutExplique statut="resultat.failed" compact><Pill tone="critical">{t("result_failed")}</Pill></StatutExplique>
            </p>
            <EmailJournalTable rows={emails.rows} t={t} />
          </>
        )}
      </Section>
    </div>
    </>
  );
}

// Cause du LCP d'une mesure mobile (oct. 2026), repliable, en clair.
function LcpCause({ d, t }: { d: LcpDiagnosis | null; t: (key: string, values?: Record<string, string | number>) => string }) {
  if (!d) return <p className="text-xs text-ink-soft"><TexteEntier texte={t("lcp_none")} /></p>;
  const total = LCP_PHASE_ORDER.reduce((n, k) => n + (d.phases[k] ?? 0), 0);
  const main = LCP_PHASE_ORDER.filter((k) => d.phases[k] !== undefined).sort((a, b) => (d.phases[b] ?? 0) - (d.phases[a] ?? 0))[0];
  const s = (msv: number) => formatDecimal(msv / 1000, ADMIN_LOCALE, { maxDecimals: 2 });
  return (
    <details className="rounded-xl border border-ink/10 bg-bg p-3 text-sm" data-lcp-details>
      <summary className="cursor-pointer font-medium text-ink">
        {t("lcp_cause_title")}
        {main ? <span className="ml-2 text-xs text-ink-soft">{t("lcp_main_phase", { phase: t(`lcp_phase_${main}`), s: s(d.phases[main] ?? 0) })}</span> : null}
      </summary>
      <div className="mt-3 space-y-3">
        {d.element ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">{t("lcp_element")}</p>
            {d.element.label ? <p className="mt-1 text-ink">{d.element.label}</p> : null}
            {d.element.selector ? <p className="mt-1 break-all font-mono text-xs text-ink-mid">{d.element.selector}</p> : null}
            {d.element.snippet ? <p className="mt-1 break-all font-mono text-xs text-ink-soft">{d.element.snippet}</p> : null}
          </div>
        ) : null}
        {total > 0 ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">{t("lcp_phases_title")}</p>
            <ul className="mt-1 space-y-1">
              {LCP_PHASE_ORDER.filter((k) => d.phases[k] !== undefined).map((k) => (
                <li key={k} className="flex flex-wrap justify-between gap-2">
                  <span>{t(`lcp_phase_${k}`)}</span>
                  <Valeur className="font-mono text-xs" texte={t("lcp_phase_value", { s: s(d.phases[k] ?? 0), pct: Math.round(((d.phases[k] ?? 0) / total) * 100) })} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {d.opportunities.length ? (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">{t("lcp_opportunities")}</p>
            <ol className="mt-1 space-y-1">
              {d.opportunities.map((o) => (
                <li key={o.id} className="flex flex-wrap justify-between gap-2">
                  <span>{o.title}</span>
                  <span className="font-mono text-xs">{t("lcp_gain", { s: s(o.savings_ms) })}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </details>
  );
}
