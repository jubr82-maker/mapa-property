import { setRequestLocale, getTranslations } from "next-intl/server";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { TexteEntier } from "@/components/ui/NomPropre";
import { IntentAnswer, IntentSections, intentMetadata, rubriquesIntent } from "@/components/seo/IntentSections";
import { BROKER_POSITION } from "@/lib/legal/broker-position";

// Page d'intention "broker immobilier international" (oct. 2026,
// lib/intent-pages.ts). Positionnement : texte unique valide par Julien
// (lib/legal/broker-position.ts, aussi utilise par Qui sommes-nous et le
// chatbot).
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return intentMetadata(locale, "broker");
}

export default async function BrokerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "intent_pages" });
  const position = BROKER_POSITION[locale as keyof typeof BROKER_POSITION] ?? BROKER_POSITION.fr;

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/broker-international" />
      <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
        <div className="page-large">
          <header className="mb-12 max-w-4xl lg:mb-16">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">{t("broker.eyebrow")}</p>
            <h1 className="mt-2 t-h1">{t("broker.title")}</h1>
            <IntentAnswer locale={locale} intent="broker" />
          </header>
          <GabaritTexte locale={locale} rubriques={[{ id: "position", label: position.title }, ...(await rubriquesIntent(locale, "broker", "broker-international"))]}>
            <section id="position" className="grid scroll-mt-32 gap-x-12 gap-y-4 xl:grid-cols-[18rem_minmax(0,1fr)]">
              <h2 className="t-h3"><TexteEntier texte={position.title} /></h2>
              <div className="lecture space-y-4 text-base leading-relaxed text-ink-mid sm:text-lg">
                {position.paragraphs.map((p) => (
                  <p key={p}><TexteEntier texte={p} /></p>
                ))}
              </div>
            </section>
            <IntentSections locale={locale} intent="broker" faqKey="broker-international" />
          </GabaritTexte>
        </div>
      </div>
    </>
  );
}
