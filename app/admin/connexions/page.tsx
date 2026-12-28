// Connexions a l'admin (etape 1, dec. 2026) : chaque tentative, reussie ou
// refusee, avec la date, l'appareil en clair, le pays approximatif et le
// resultat. Aucune adresse IP.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { lastWeek, loadConnectionAlerts, loadConnections, type ConnectionResult } from "@/lib/admin/connections";
import { countryName, LOGIN_BLOCK_MS, LOGIN_FAILURE_WINDOW_MS, LOGIN_FAILURES_BEFORE_BLOCK } from "@/lib/admin/device";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { ConnectionAlerts } from "@/components/admin/security/ConnectionAlerts";
import { Empty, GoLink, PageHeader, Pill, Section, Stat, Table, Td, type Tone } from "@/components/admin/pilotage/ui";

import { Valeur } from "@/components/ui/Valeur";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
export const dynamic = "force-dynamic";

const TONE: Record<ConnectionResult, Tone> = { ok: "ok", partial: "warning", refused: "critical", blocked: "critical" };

export default async function ConnexionsPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_connections" });
  const [{ available, rows }, alerts] = await Promise.all([loadConnections(200), loadConnectionAlerts()]);
  const week = lastWeek(rows);
  const count = (result: ConnectionResult) => week.filter((r) => r.result === result).length;
  return (
    <>
    <AidePage route="/admin/connexions" />
    <div className="space-y-10">
      <ConnectionAlerts alerts={alerts} />
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro", { failures: LOGIN_FAILURES_BEFORE_BLOCK, window: LOGIN_FAILURE_WINDOW_MS / 60_000, block: LOGIN_BLOCK_MS / 60_000 })} />
      {!available ? (
        <Empty><TexteEntier texte={t("not_ready")} /></Empty>
      ) : (
        <>
          <Section title={t("week_title")}>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label={t("stat_ok")} value={count("ok")} tone="ok" />
              <Stat label={t("stat_refused")} value={count("refused")} tone={count("refused") ? "critical" : "ok"} />
              <Stat label={t("stat_blocked")} value={count("blocked")} tone={count("blocked") ? "critical" : "ok"} />
              <Stat label={t("stat_new")} value={week.filter((r) => r.new_device).length} tone={week.some((r) => r.new_device) ? "critical" : "ok"} />
            </div>
          </Section>
          <Section title={t("list_title")} intro={t("list_intro")}>
            {rows.length === 0 ? (
              <ListeVide cle="connexions.liste" />
            ) : (
              <>
              <p className="flex flex-wrap gap-x-5">
                {(["ok", "partial", "refused", "blocked"] as const).map((r) => (
                  <StatutExplique key={r} statut={`connexion.${r}`} compact><Pill tone={TONE[r]}>{t(`result_${r}`)}</Pill></StatutExplique>
                ))}
              </p>
              <Table head={[t("col_date"), t("col_device"), t("col_country"), t("col_step"), t("col_result"), t("col_account")]}>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <Td mono><Valeur type="dateHeureCourte" valeur={r.created_at} /></Td>
                    <Td>
                      {[r.browser, r.system].filter(Boolean).join(", ") || t("unknown_device")}
                      {r.new_device ? <span className="ml-2"><Pill tone="critical">{t("new_device")}</Pill></span> : null}
                    </Td>
                    <Td>{countryName(r.country, ADMIN_LOCALE) ?? t("unknown_country")}</Td>
                    <Td>{t(`step_${r.step}`)}</Td>
                    <Td>
                      <Pill tone={TONE[r.result]}>{t(`result_${r.result}`)}</Pill>
                    </Td>
                    <Td>{r.account ?? t("unknown_account")}</Td>
                  </tr>
                ))}
              </Table>
              </>
            )}
          </Section>
        </>
      )}
      <p className="text-sm">
        <GoLink href="/admin/securite">{t("open_security")}</GoLink>
      </p>
    </div>
    </>
  );
}
