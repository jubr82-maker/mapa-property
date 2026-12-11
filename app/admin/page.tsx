// Tableau de bord (oct. 2026) : uniquement ce qui demande une action
// aujourd'hui. Tout le reste est un lien vers l'espace concerne du groupe
// Pilotage. Si rien n'est a traiter, la page le dit clairement.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { loadDashboard } from "@/lib/pilotage/dashboard";
import { Card, GoLink, PageHeader, Pill, Section, type Tone } from "@/components/admin/pilotage/ui";
import { ClaudeUsagePanel } from "@/components/admin/ClaudeUsage";
import { loadClaudeUsage } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import { ClaudeAlerts } from "@/components/admin/ClaudeAlerts";
import { claudeAlerts } from "@/lib/claude/deadlines";
import { loadClaudeDeadlines } from "@/lib/claude/deadlines-store";
import { loadEmailOutage } from "@/lib/email/outage-store";
import { EmailOutageBanner, OutageRequestsCounter } from "@/components/admin/email/EmailOutagePanel";
import { TestEmailButton } from "@/components/admin/email/TestEmailButton";
import { ClaudeOveruseBanner, ClaudeSpendPanel } from "@/components/admin/ClaudeSpend";
import { loadConnectionAlerts } from "@/lib/admin/connections";
import { ConnectionAlerts } from "@/components/admin/security/ConnectionAlerts";
import { MassAccessBanner } from "@/components/admin/security/MassAccessBanner";
import { loadMassAccessAlerts } from "@/lib/security/journal";
import { fraicheurListes } from "@/lib/conformite/ecrans/espace";
import { lireListesSiPossible } from "./conformite/_components/lecture";
import { AlerteListesTableau } from "./conformite/_components/AlerteListesTableau";
import { AlerteActesTableau } from "./conformite/_components/AlerteActesTableau";
import { alertesActes, lireActesAVenir } from "@/lib/conformite/actes";

export const dynamic = "force-dynamic";

const TONE: Record<"critical" | "warning" | "info", Tone> = { critical: "critical", warning: "warning", info: "neutral" };

export default async function AdminDashboardPage() {
  const { supabase } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_pilotage" });
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });
  const { items, checked } = await loadDashboard();
  // Consommation Claude (SQL 40) : "base pas encore prete" tant qu'absent.
  const usdPerEur = await getUsdPerEur();
  const [claudeUsage, claudeDeadlines, emailOutage, connectionAlerts, massAccess] = await Promise.all([loadClaudeUsage(supabase, usdPerEur), loadClaudeDeadlines(supabase), loadEmailOutage(), loadConnectionAlerts(), loadMassAccessAlerts()]);
  // Listes de sanctions (dec. 2026) : lues avec la session admin (regle
  // is_mapa_admin() de la base), alerte si jamais telechargees ou plus de 48 h.
  // Lecture impossible : pas d'alerte (« jamais telechargees » serait faux).
  const listesLues = await lireListesSiPossible(supabase);
  const listesSanctions = listesLues ? fraicheurListes(listesLues, new Date()) : { jamais: [], anciennes: [] };
  // Documents exacts (dec. 2026) : acte dans 15 jours ou moins, client non valide.
  const actes = alertesActes((await lireActesAVenir(supabase)) ?? []);
  // Echeances Claude (nov. 2026) : bandeaux en haut du tableau de bord.
  const alerts = claudeAlerts(claudeDeadlines, claudeUsage.remainingUsd, new Date());

  const spaces = [
    { href: "/admin/activite", title: t("nav_activity"), text: t("dashboard_link_activity") },
    { href: "/admin/trafic", title: t("nav_traffic"), text: t("dashboard_link_traffic") },
    { href: "/admin/sante", title: t("nav_health"), text: t("dashboard_link_health") },
    { href: "/admin/journal", title: t("nav_journal"), text: t("dashboard_link_journal") },
  ];

  return (
    <div className="space-y-10">
      {/* Connexion inconnue ou appareil bloque (etape 1) : avant tout le reste. */}
      <ConnectionAlerts alerts={connectionAlerts} />
      <MassAccessBanner alerts={massAccess} />
      <AlerteListesTableau jamais={listesSanctions.jamais} anciennes={listesSanctions.anciennes} />
      <AlerteActesTableau alertes={actes} />
      {/* Panne des e-mails (etape 0) : toujours en premier, independant de l'e-mail. */}
      <EmailOutageBanner state={emailOutage} />
      <OutageRequestsCounter state={emailOutage} />
      <ClaudeOveruseBanner usage={claudeUsage} />
      <ClaudeAlerts alerts={alerts} usdPerEur={usdPerEur} />
      <PageHeader eyebrow={t("eyebrow")} title={t("dashboard_title")} intro={t("dashboard_intro", { date: formatDateTime(new Date()) })} />

      <Section title={t("dashboard_today")}>
        {items.length === 0 ? (
          <Card>
            <p className="font-display text-2xl font-bold text-ink">{t("dashboard_nothing")}</p>
            <p className="mt-2 text-sm text-ink-mid">
              {t("dashboard_checked", { list: checked.map((c) => t(`checked_${c}`)).join(", ") || t("checked_none") })}
            </p>
          </Card>
        ) : (
          <ul className="space-y-3">
            {items.map((i) => (
              <li key={i.key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-bg-soft p-4">
                <div className="flex items-center gap-3">
                  <Pill tone={TONE[i.severity]}>{t(`severity_${i.severity}`)}</Pill>
                  <span className="text-sm text-ink">{t(`action_${i.key}`, { count: i.count })}</span>
                </div>
                <GoLink href={i.href}>{t("open")}</GoLink>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={tc("spend_title")}>
        <ClaudeSpendPanel usage={claudeUsage} />
      </Section>

      <Section title={t("email_test_title")}>
        <TestEmailButton />
      </Section>

      <Section title={tc("panel_title")} intro={tc("panel_intro")}>
        <ClaudeUsagePanel usage={claudeUsage} deadlines={claudeDeadlines} />
      </Section>

      <Section title={t("dashboard_spaces")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {spaces.map((s) => (
            <Card key={s.href} title={s.title}>
              <p className="text-sm text-ink-mid">{s.text}</p>
              <p className="mt-3">
                <GoLink href={s.href}>{t("open")}</GoLink>
              </p>
            </Card>
          ))}
        </div>
      </Section>
    </div>
  );
}
