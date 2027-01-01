// Aujourd'hui (27 dec. 2026) : bonjour, chiffres du jour, taches a cocher.
// Dessous, le tableau de bord d'oct. 2026 : ce qui demande une action. Tout le reste est un lien vers l'espace concerne du groupe
// Pilotage. Si rien n'est a traiter, la page le dit clairement.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { loadDashboard } from "@/lib/pilotage/dashboard";
import { chargerJournee, prenomDe } from "@/lib/pilotage/journee";
import { chargerEtatSecurite, debutDeSession, nomDuCompte } from "@/lib/admin/menu-securite";
import { supabaseService } from "@/lib/supabase-service";
import { Journee } from "./_journee/Journee";
import { Card, GoLink, Pill, Section, type Tone } from "@/components/admin/pilotage/ui";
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
import { lireAlertesConnexion } from "@/lib/admin/connections";
import { ConnectionAlerts } from "@/components/admin/security/ConnectionAlerts";
import { MassAccessBanner } from "@/components/admin/security/MassAccessBanner";
import { loadMassAccessAlerts } from "@/lib/security/journal";
import { fraicheurListes } from "@/lib/conformite/ecrans/espace";
import { lireListesSiPossible } from "./conformite/_components/lecture";
import { AlerteListesTableau } from "./conformite/_components/AlerteListesTableau";
import { AlerteActesTableau } from "./conformite/_components/AlerteActesTableau";
import { alertesActes, lireActesAVenir } from "@/lib/conformite/actes";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { BandeauEssai } from "@/components/admin/a27/BasculerA27";
import { Briefing } from "@/components/admin/a27/Briefing";
import { etatA27 } from "@/lib/admin2027/activation";
import { chargerBriefing } from "@/lib/admin2027/charger-briefing";

export const dynamic = "force-dynamic";

const TONE: Record<"critical" | "warning" | "info", Tone> = { critical: "critical", warning: "warning", info: "neutral" };

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { supabase, user } = await requireAdminPage();
  const maintenant = new Date();
  // Nouvel admin (janv. 2027) : briefing a l'accueil, seulement si cet appareil
  // l'a active. « Ma journee » (?vue=journee) garde la page d'avant, entiere.
  const a27 = await etatA27();
  if (a27.actif && (await searchParams).vue !== "journee") {
    const donnees = await chargerBriefing({ sb: supabaseService(), session: supabase, email: user.email, prenom: prenomDe(nomDuCompte(user)), maintenant });
    return <Briefing donnees={donnees} aide={<AidePage route="/admin" />} />;
  }
  // Taches et chiffres du jour (SQL 70 a 72), voyant de securite du menu.
  const [journee, securite] = await Promise.all([
    chargerJournee(supabaseService(), maintenant),
    supabase.auth.mfa
      .getAuthenticatorAssuranceLevel()
      .then(({ data }) => debutDeSession(data?.currentAuthenticationMethods))
      .catch(() => null)
      .then((debutMs) => chargerEtatSecurite({ email: user.email, debutMs })),
  ]);
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_pilotage" });
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });
  const { items, checked, nonLus } = await loadDashboard();
  // Consommation Claude (SQL 40) : "base pas encore prete" tant qu'absent.
  const usdPerEur = await getUsdPerEur();
  const [claudeUsage, claudeDeadlines, emailOutage, connexions, massAccess] = await Promise.all([loadClaudeUsage(supabase, usdPerEur), loadClaudeDeadlines(supabase), loadEmailOutage(), lireAlertesConnexion(), loadMassAccessAlerts()]);
  // Listes de sanctions (dec. 2026) : lues avec la session admin (regle
  // is_mapa_admin() de la base), alerte si jamais telechargees ou plus de 48 h.
  // Lecture impossible : pas d'alerte (« jamais telechargees » serait faux).
  const listesLues = await lireListesSiPossible(supabase);
  const listesSanctions = listesLues ? fraicheurListes(listesLues, new Date()) : { jamais: [], anciennes: [] };
  // Documents exacts (dec. 2026) : acte dans 15 jours ou moins, client non valide.
  const actesLus = await lireActesAVenir(supabase);
  const actes = alertesActes(actesLus ?? []);
  // Lecture impossible : dite, l'absence d'alerte ne prouve rien (audit I203).
  const tcp = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" });
  const nonVerifies = [connexions.lu ? null : "connexions_non_lues", listesLues ? null : "listes_non_lues", actesLus ? null : "actes_non_lus"].filter((c) => c !== null);
  // Echeances Claude (nov. 2026) : bandeaux en haut du tableau de bord.
  const alerts = claudeAlerts(claudeDeadlines, claudeUsage.remainingUsd, new Date());

  const spaces = [
    { href: "/admin/activite", title: t("nav_activity"), text: t("dashboard_link_activity") },
    { href: "/admin/trafic", title: t("nav_traffic"), text: t("dashboard_link_traffic") },
    { href: "/admin/sante", title: t("nav_health"), text: t("dashboard_link_health") },
    { href: "/admin/journal", title: t("nav_journal"), text: t("dashboard_link_journal") },
  ];

  return (
    <>
    <AidePage route="/admin" />
    <div className="space-y-10">
      {/* Panne des e-mails (etape 0) : toujours en premier, independant de l'e-mail. */}
      <EmailOutageBanner state={emailOutage} />
      {a27.actif ? null : <BandeauEssai />}
      {/* 27 dec. 2026 : Aujourd'hui d'abord ; l'ancien tableau de bord reste entier dessous. */}
      <div className="kn-page">
        <Journee prenom={prenomDe(nomDuCompte(user))} alertes={securite.alertes} donnees={journee} maintenant={maintenant} />
      </div>
      {nonVerifies.map((c) => (
        <p key={c} role="status" data-non-verifie={c} className="rounded-xl border border-ink/15 bg-bg-soft px-4 py-3 text-sm text-ink">{tcp(c)}</p>
      ))}
      <ConnectionAlerts alerts={connexions.rows} />
      <MassAccessBanner alerts={massAccess} />
      <AlerteListesTableau jamais={listesSanctions.jamais} anciennes={listesSanctions.anciennes} />
      <AlerteActesTableau alertes={actes} />
      <OutageRequestsCounter state={emailOutage} />
      <ClaudeOveruseBanner usage={claudeUsage} />
      <ClaudeAlerts alerts={alerts} usdPerEur={usdPerEur} />

      <Section title={t("dashboard_title")} intro={t("dashboard_intro", { date: formatDateTime(maintenant) })}>
        {nonLus.length ? (
          <p role="status" className="mb-3 text-sm text-ink">
            {t("dashboard_non_lu", { list: nonLus.map((c) => t(`checked_${c}`)).join(", ") })}
          </p>
        ) : null}
        {items.length === 0 ? (
          <Card>
            <ListeVide cle="journee.points" />
            <p className="mt-2 text-sm text-ink-mid">
              {t("dashboard_checked", { list: checked.map((c) => t(`checked_${c}`)).join(", ") || t("checked_none") })}
            </p>
          </Card>
        ) : (
          <ul className="space-y-3">
            {items.map((i) => (
              <li key={i.key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-bg-soft p-4">
                <div className="flex items-center gap-3">
                  <StatutExplique statut={`priorite.${i.severity}`} compact>
                    <Pill tone={TONE[i.severity]}>{t(`severity_${i.severity}`)}</Pill>
                  </StatutExplique>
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
    </>
  );
}
