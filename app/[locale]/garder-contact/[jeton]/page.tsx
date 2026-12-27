// E-mails clients (16 dec. 2026) : page des deux choix « garder le
// contact » (B4), dans la langue du contact (/fr, /en, /de ; le
// luxembourgeois ouvre la page en francais). Page sobre au style de MAPA.
// L'ouverture ne change rien : le choix est enregistre par un POST lance
// par la page (bouton de confirmation). Jamais indexee, jamais suivie,
// jamais mise en cache.
import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { estJeton } from "@/lib/email/jetons";
import { ChoixContactForm } from "@/components/email/ChoixContactForm";
import { withPageMessages } from "@/components/i18n/withPageMessages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "garder_contact" });
  return { title: `${t("titre")}, MAPA Property`, robots: { index: false, follow: false }, openGraph: null, twitter: null };
}

async function GarderContactPage({ params, searchParams }: { params: Promise<{ locale: string; jeton: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, jeton } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "garder_contact" });
  const choix = sp.choix === "oui" || sp.choix === "non" ? sp.choix : null;
  return (
    <div className="page-marges pt-28 pb-20 lg:pt-36">
      <div className="page-large [&>*]:max-w-4xl">
        <h1 className="t-h1 break-words">{t("titre")}</h1>
        {estJeton(jeton) && choix ? (
          <ChoixContactForm jeton={jeton} choix={choix} />
        ) : (
          <p className="mt-6 rounded-xl border-2 border-red-600 bg-bg-soft p-4 text-base font-semibold text-red-800 break-words" role="alert">
            {t("lien_invalide")}
          </p>
        )}
      </div>
    </div>
  );
}

export default withPageMessages(GarderContactPage, ["garder_contact"]);
