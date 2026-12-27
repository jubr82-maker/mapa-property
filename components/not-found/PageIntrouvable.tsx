// Contenu de la page introuvable (oct. 2026 ; partage en serie 4, 26 dec.
// 2026) : h1, recherche de biens, liens vers les biens et le contact, dans la
// langue de l'adresse. Jamais indexee.
//
// Serie 6 (26 dec. 2026) : AUCUNE lecture de la requete. Next.js rend un
// not-found.tsx de segment avec la page, avant que la mise en page ait pu
// appeler setRequestLocale() : getLocale() et le Link de @/i18n/navigation
// lisaient alors la langue dans les en-tetes (headers()), ce qui faisait
// echouer au premier rendu les pages preparees a l'avance (articles du
// Journal, erreur 500 DYNAMIC_SERVER_USAGE). La langue vient maintenant de
// l'adresse (next/root-params, segment [locale]) ou de la page qui l'appelle,
// et les liens sont ecrits avec la langue (next/link). Controle :
// scripts/test-helpers/rendu-statique.ts (test-serie6, point 1).
//
// Rendu : app/global-not-found.tsx pour toute adresse inconnue (27 dec. 2026,
// page complete et statut 404), et les not-found.tsx de segment quand une page
// appelle notFound(). (La page servie par proxy.ts en serie 6 a ete retiree en
// serie 7.)
import type { Metadata } from "next";
import NextLink from "next/link";
import { locale as localeDeLAdresse } from "next/root-params";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";

/** Langue de l'adresse ([locale]), sans lire la requete ; francais par defaut. */
export async function langueIntrouvable(): Promise<string> {
  const l = await localeDeLAdresse();
  return hasLocale(routing.locales, l) ? l : routing.defaultLocale;
}

/** Titre traduit, jamais indexee (lancement, dec. 2026). */
export async function metadataPageIntrouvable(): Promise<Metadata> {
  return metadataIntrouvablePour(await langueIntrouvable());
}

export async function metadataIntrouvablePour(locale: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "not_found" });
  return { title: `${t("title")}, MAPA Property`, robots: { index: false, follow: true } };
}

const LINKS = [
  { href: "/services/acheter", key: "link_buy" },
  { href: "/services/vendre", key: "link_sell" },
  { href: "/services/estimer", key: "link_estimate" },
  { href: "/contact", key: "link_contact" },
  { href: "/biens", key: "link_properties" },
  { href: "/services/simulateurs", key: "link_simulators" },
  { href: "/services/marches-actifs", key: "link_markets" },
  { href: "/off-market", key: "link_offmarket" },
  { href: "/blog", key: "link_blog" },
] as const;

/** Page des not-found.tsx : la langue vient de l'adresse. */
export async function PageIntrouvable() {
  return <ContenuIntrouvable locale={await langueIntrouvable()} />;
}

/** Contenu, pour une langue donnee (aucune lecture de la requete). */
export async function ContenuIntrouvable({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "not_found" });
  return (
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large grid grid-cols-1 gap-x-16 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-x-24">
        <div className="min-w-0">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">{t("eyebrow")}</p>
        <h1 className="mt-2 t-h1">{t("title")}</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-mid">{t("text")}</p>

        <form action={`/${locale}/biens`} method="get" className="mt-10 rounded-2xl border border-line bg-bg-soft p-6">
          <label htmlFor="nf-city" className="block font-mono text-xs uppercase tracking-[0.2em] text-ink-mid">
            {t("search_label")}
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              id="nf-city"
              name="city"
              type="search"
              placeholder={t("search_placeholder")}
              className="min-h-12 flex-1 rounded-full border border-line bg-bg px-5 text-base text-ink"
            />
            <select
              name="transaction"
              aria-label={t("transaction_label")}
              defaultValue=""
              className="min-h-12 rounded-full border border-line bg-bg px-5 text-base text-ink"
            >
              <option value="">{t("transaction_all")}</option>
              <option value="sale">{t("transaction_sale")}</option>
              <option value="rent">{t("transaction_rent")}</option>
            </select>
            <button type="submit" className="min-h-12 rounded-full bg-ink px-6 font-mono text-xs uppercase tracking-[0.2em] text-bg">
              {t("search_submit")}
            </button>
          </div>
        </form>
        </div>

        <nav aria-label={t("links_title")} className="mt-10 lg:mt-0">
          <h2 className="font-mono text-xs uppercase tracking-[0.3em] text-ink-mid">{t("links_title")}</h2>
          <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <li>
              <NextLink href={`/${locale}`} className="inline-flex min-h-11 items-center text-base text-ink underline underline-offset-4 hover:text-gold-deep">
                {t("link_home")}
              </NextLink>
            </li>
            {LINKS.map((l) => (
              <li key={l.href}>
                <NextLink href={`/${locale}${l.href}`} className="inline-flex min-h-11 items-center text-base text-ink underline underline-offset-4 hover:text-gold-deep">
                  {t(l.key)}
                </NextLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
