import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { ContactForm } from "@/components/forms/ContactForm";
import { ContactReveal } from "@/components/contact-reveal";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { TexteEntier } from "@/components/ui/NomPropre";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "contact", "/contact");
}

async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "contact_page" });

  return (
    <>
      <PageBreadcrumb locale={locale} path="/contact" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-12 max-w-3xl">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-mid sm:text-lg">
            <TexteEntier texte={t("intro")} />
          </p>
        </header>

        {/* Derniers defauts (11 dec. 2026) : colonne bornee a la largeur de
            l'ecran (minmax(0,1fr)). Avant, la grille sans colonne prenait la
            largeur minimale de son contenu (place de 300 px reservee a
            Turnstile + 66 px de cadre = 366 px a 320, 360 et 390 px). */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_400px]">
          <section className="min-w-0 rounded-2xl border border-line bg-bg-soft p-5 sm:p-10">
            <h2 className="mb-6 t-h2">
              {t("form_title")}
            </h2>
            <ContactForm type="general_contact" source="contact" showSubject />
          </section>

          <aside className="min-w-0 space-y-5">
            <div className="rounded-xl border border-line bg-bg p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft">
                {t("call_label")} · {t("email_label")}
              </p>
              <div className="mt-3">
                <ContactReveal variant="full" align="left" />
              </div>
            </div>
            <div className="rounded-xl border border-line bg-bg p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft">
                {t("hq_label")}
              </p>
              <p className="mt-2 font-display text-base font-bold text-ink">
                Luxembourg
              </p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft">
                {t("meeting_label")}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink-mid">
                <TexteEntier texte={t("meeting_value")} />
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(ContactPage, ["common", "contact", "form", "rgpd"]);
