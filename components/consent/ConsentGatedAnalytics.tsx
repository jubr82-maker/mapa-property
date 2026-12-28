"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Script from "next/script";
import { CONSENT_CHANGE_EVENT, hasStatsConsent } from "@/lib/consent/store";
import { avantEnvoi } from "@/lib/consent/avant-envoi";
import { adresseMesuree, rechercheMesuree } from "@/lib/consent/mesure";
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { effacerCookiesSuivi } from "@/lib/tracking/session-cookie";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA4_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID;
const couperGa4 = (coupe: boolean) => {
  (window as unknown as Record<string, unknown>)[`ga-disable-${GA4_MEASUREMENT_ID}`] = coupe;
};

/**
 * Monte Vercel Analytics, Speed Insights, le beacon Cloudflare Insights et
 * le tag GA4 (gtag.js) UNIQUEMENT après consentement explicite de la
 * catégorie "Statistiques" (RGPD opt-in strict). Réagit en direct à
 * mapa-consent-change : accepter via "Gérer les cookies" monte les
 * scripts sans recharger la page. Démonter le composant ne retire pas un
 * script déjà chargé (28 déc. 2026) : au retrait de l'accord, Vercel est
 * coupé par avantEnvoi (lib/consent/avant-envoi.ts), Google Analytics par
 * ga-disable-<ID>, et la page est rechargée une fois pour Cloudflare, qui
 * n'offre aucun interrupteur. Les autres onglets ne sont pas rechargés (un
 * formulaire peut y être en cours).
 */
export function ConsentGatedAnalytics({
  cfToken,
}: {
  /** NEXT_PUBLIC_CF_ANALYTICS_TOKEN, lu côté serveur et passé en prop. */
  cfToken?: string;
}) {
  const [statsAllowed, setStatsAllowed] = useState(false);
  // Page a jeton personnel (25 dec. 2026) : aucune mesure, meme avec accord,
  // car l'adresse de la page ouvre un espace prive.
  const aJeton = estPageAJeton(usePathname());

  // Au moins une mesure montee depuis le chargement de la page.
  const mesureChargee = useRef(false);

  useEffect(() => {
    const sync = () => {
      const ok = hasStatsConsent();
      if (ok) mesureChargee.current = true;
      // Sans accord (refus, retrait, y compris dans un autre onglet ou avant
      // cette correction) : aucun cookie de suivi ne reste, ni mp_sess ni les
      // cookies Google Analytics (_ga, _ga_*). gtag.js reste charge dans la
      // page apres un retrait : l'interrupteur officiel ga-disable-<ID>
      // l'empeche de reposer ses cookies ou d'envoyer quoi que ce soit.
      if (GA4_MEASUREMENT_ID) {
        (window as unknown as Record<string, unknown>)[`ga-disable-${GA4_MEASUREMENT_ID}`] = !ok;
      }
      if (!ok) effacerCookiesSuivi();
      setStatsAllowed(ok);
    };
    const surChoix = () => {
      sync();
      if (mesureChargee.current && !hasStatsConsent()) window.location.reload();
    };
    sync();
    window.addEventListener(CONSENT_CHANGE_EVENT, surChoix);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, surChoix);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Page a jeton ouverte apres une page mesuree : gtag.js est deja charge, il
  // est coupe le temps de cette page (son adresse ouvre un espace prive).
  useEffect(() => {
    if (aJeton && GA4_MEASUREMENT_ID) couperGa4(true);
  }, [aJeton]);

  if (aJeton) return null;
  if (!statsAllowed) return null;

  return (
    <>
      <Analytics beforeSend={avantEnvoi} />
      <SpeedInsights beforeSend={avantEnvoi} />
      {cfToken ? (
        <Script
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={`{"token": "${cfToken}"}`}
          strategy="afterInteractive"
        />
      ) : null}
      {GA4_MEASUREMENT_ID ? (
        <>
          <Script
            id="ga4-gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-gtag-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){window.dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('js', new Date());
              gtag('config', '${GA4_MEASUREMENT_ID}', { send_page_view: false });
            `}
          </Script>
          {/* send_page_view: false ci-dessus : le page_view initial ET les
              navigations SPA suivantes passent tous par GA4PageView, source
              unique — pas de double-comptage config-auto + manuel. */}
          <Suspense fallback={null}>
            <GA4PageView />
          </Suspense>
        </>
      ) : null}
    </>
  );
}

/**
 * Envoie un événement page_view GA4 à chaque changement de route côté
 * client (App Router = SPA après le 1er chargement, gtag.js ne voit pas
 * les navigations internes tout seul). Revérifie hasStatsConsent() à
 * chaque navigation par défense en profondeur — le démontage du parent
 * suffit déjà à arrêter les envois, mais un event tardif en vol ne doit
 * jamais passer si le consentement vient d'être retiré.
 */
function GA4PageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!hasStatsConsent()) return;
    if (typeof window.gtag !== "function") return;
    couperGa4(false);
    // Adresses reduites aux filtres connus : jamais le texte libre tape dans
    // la recherche. « set » : les autres evenements (generate_lead) prennent
    // la meme adresse, au lieu de l'adresse complete de la page.
    const page = {
      page_path: `${pathname}${rechercheMesuree(searchParams.toString())}`,
      page_location: adresseMesuree(window.location.href),
      page_referrer: adresseMesuree(document.referrer),
    };
    window.gtag("set", page);
    window.gtag("event", "page_view", { ...page, page_title: document.title });
  }, [pathname, searchParams]);

  return null;
}
