// Page de preferences e-mail (etape 0, dec. 2026) : une adresse par langue
// (/fr, /en, /de/preferences-email/<jeton>). Lecture par jeton seulement,
// via la fonction serveur email_preferences_get (SQL 44) ; l'adresse est
// affichee masquee. Jamais indexee, jamais mise en cache, jamais suivie
// (TrackPageView ignore cette adresse).
import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { supabaseServer } from "@/lib/supabase-server";
import { cleanTopics, isPreferenceToken, type PreferenceView } from "@/lib/email/preferences";
import { maskEmail } from "@/lib/email/smtp";
import { EmailPreferencesForm } from "@/components/email/EmailPreferencesForm";
import { withPageMessages } from "@/components/i18n/withPageMessages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "email_prefs" });
  return { title: `${t("title")}, MAPA Property`, robots: { index: false, follow: false }, openGraph: null, twitter: null };
}

/** null = lien invalide ; "panne" = base injoignable, le lien peut etre bon (audit J47). */
async function loadPreferences(token: string): Promise<PreferenceView | "panne" | null> {
  if (!isPreferenceToken(token)) return null;
  try {
    const { data, error } = await supabaseServer().rpc("email_preferences_get", { p_token: token });
    if (error) return "panne";
    const row = (Array.isArray(data) ? data[0] : data) as { email?: string; topics?: string[]; unsubscribed_all?: boolean; unsubscribed_at?: string | null } | null;
    if (!row?.email) return null;
    return { emailMasked: maskEmail(row.email), topics: cleanTopics(row.topics), unsubscribedAll: row.unsubscribed_all === true, unsubscribedAt: row.unsubscribed_at ?? null };
  } catch {
    return "panne";
  }
}

async function EmailPreferencesPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "email_prefs" });
  const prefs = await loadPreferences(token);
  return (
    <div className="page-marges pt-28 pb-20 lg:pt-36">
      <div className="page-large [&>*]:max-w-4xl">
        <h1 className="t-h1">{t("title")}</h1>
        {prefs && prefs !== "panne" ? (
          <>
            <p className="mt-4 break-words text-base text-ink-mid">{t("intro", { email: prefs.emailMasked })}</p>
            <EmailPreferencesForm token={token} initial={prefs} />
          </>
        ) : (
          <p className="mt-6 rounded-xl border-2 border-erreur bg-bg-soft p-4 text-base font-semibold text-erreur" role="alert">
            {prefs === "panne" ? (await getTranslations({ locale, namespace: "contact" }))("error") : t("invalid")}
          </p>
        )}
      </div>
    </div>
  );
}

export default withPageMessages(EmailPreferencesPage, ["email_prefs"]);
