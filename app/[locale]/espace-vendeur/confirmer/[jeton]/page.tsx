// Espace vendeur : confirmation d'une demande, ouverte depuis l'e-mail. La
// simple ouverture ne confirme rien : il faut appuyer sur le bouton.
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { ConfirmerAction } from "@/components/vendeur/ConfirmerAction";
import { estJeton } from "@/lib/email/jetons";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "espace_vendeur" });
  return { title: `${t("confirmer_titre")}, MAPA Property`, robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: null, twitter: null };
}

async function ConfirmerPage({ params }: { params: Promise<{ locale: string; jeton: string }> }) {
  const { locale, jeton } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "espace_vendeur" });
  return (
    <div className="page-marges pt-28 pb-20 lg:pt-36">
      <div className="page-large [&>*]:max-w-4xl">
        <h1 className="t-h1 break-words">{t("confirmer_titre")}</h1>
        {estJeton(jeton) ? <ConfirmerAction jeton={jeton} /> : <p className="mt-6 text-lg text-ink" role="alert">{t("confirmer_invalide")}</p>}
      </div>
    </div>
  );
}

export default withPageMessages(ConfirmerPage, ["espace_vendeur"]);
