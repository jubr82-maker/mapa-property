// Immeuble de rapport, sur dossier (27 dec. 2026) : documents a preparer, puis
// un formulaire court. Rien n'est envoye par le site public ; les documents
// passent par un lien securise apres le premier echange.
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ImmeubleForm } from "@/components/forms/ImmeubleForm";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { DisclaimerLegal } from "@/components/ui/DisclaimerLegal";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";
import { seoPageMetadata } from "@/lib/seo-page-meta";

const CHEMIN = "/services/estimer/immeuble-de-rapport";

// Dessins au trait (24 x 24), dans l'ordre des documents.
const DOCUMENTS = [
  { cle: "doc_1", sous: "doc_1_sub", trait: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9" },
  { cle: "doc_2", sous: null, trait: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h4" },
  { cle: "doc_3", sous: null, trait: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" },
  { cle: "doc_4", sous: null, trait: "M4 4h16v16H4zM4 11h7M11 4v10M11 18v2M15 11h5" },
  { cle: "doc_5", sous: null, trait: "M13 3L6 13h5l-1 8 8-11h-6z" },
  { cle: "doc_6", sous: "doc_6_sub", trait: "M14.5 5.5a4 4 0 0 0 4.9 4.9l-9 9a2.1 2.1 0 0 1-3-3l9-9M14.5 5.5l2.6-2.2" },
  { cle: "doc_7", sous: null, trait: "M6 3h12v11H6zM9 7h6M9 10h4M9 17.5a3 3 0 1 0 6 0 3 3 0 0 0-6 0" },
  { cle: "doc_8", sous: "doc_8_sub", trait: "M5 4h6a1 1 0 0 1 1 1v15a2 2 0 0 0-2-2H5zM19 4h-6a1 1 0 0 0-1 1v15a2 2 0 0 1 2-2h5z" },
] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "estimate_building", CHEMIN);
}

async function ImmeublePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "estimate_building" });

  return (
    <>
      <PageBreadcrumb locale={locale} path={CHEMIN} />
      <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
        <div className="page-large">
          <header>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">{t("eyebrow")}</p>
            <h1 className="mt-2 pb-2 t-h1">{t("title")}</h1>
            <p className="lecture mt-4 text-[17px] leading-relaxed text-ink-mid">{t("intro")}</p>
          </header>

          <div className="mt-14 grid grid-cols-1 gap-14 lg:mt-20 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16 xl:gap-24">
            <section aria-labelledby="documents" className="min-w-0">
              <div className="lg:sticky lg:top-36">
                <h2 id="documents" className="t-h2">
                  {t("docs_title")}
                </h2>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-mid">{t("docs_note")}</p>
                <ul className="mt-7 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-1" data-documents>
                  {DOCUMENTS.map((d) => (
                    <li key={d.cle} className="flex min-w-0 items-center gap-4">
                      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-gold-text">
                        <path d={d.trait} />
                      </svg>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[17px] font-semibold leading-snug text-ink">{t(d.cle)}</span>
                        {d.sous && <span className="text-[15px] leading-snug text-ink-mid">{t(d.sous)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section aria-labelledby="demande" className="min-w-0">
              <h2 id="demande" className="t-h2 mb-8">
                {t("form_title")}
              </h2>
              <ImmeubleForm
                places={getLuxembourgPlaces()}
                textes={{
                  lots: t("f_lots"),
                  lotsAide: t("lots_help"),
                  erreurRaison: t("reason_error"),
                  erreurLieu: t("place_error"),
                  erreurLots: t("lots_error"),
                  vente: t("offer_vente"),
                  convenance: t("offer_convenance"),
                  apres: t("after"),
                  recu: t("done_1"),
                  retour: t("back"),
                }}
              />
            </section>
          </div>
          <DisclaimerLegal className="mt-16" />
        </div>
      </div>
    </>
  );
}

// Traductions des composants client de la page seulement (quotas Vercel).
export default withPageMessages(ImmeublePage, ["common", "disclaimer", "estimate_form", "estimate_questionnaire", "rgpd"]);
