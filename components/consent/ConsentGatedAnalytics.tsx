"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Script from "next/script";
import { CONSENT_CHANGE_EVENT, hasStatsConsent } from "@/lib/consent/store";
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { effacerCookiesSuivi } from "@/lib/tracking/session-cookie";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA4_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID;

/**
 * Monte Vercel Analytics, Speed Insights, le beacon Cloudflare Insights et
 * le tag GA4 (gtag.js) UNIQUEMENT après consentement explicite de la
 * catégorie "Statistiques" (RGPD opt-in strict). Réagit en direct à
 * mapa-consent-change : accepter via "Gérer les cookies" monte les
 * scripts sans reload ; refuser les démonte immédiatement (plus aucun
 * hit GA4 envoyé après démontage, cf. GA4PageView ci-dessous).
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

  useEffect(() => {
    const sync = () => {
      const ok = hasStatsConsent();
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
    sync();
    window.addEventListener(CONSENT_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (aJeton) return null;
  if (!statsAllowed) return null;

  return (
    <>
      <Analytics />
      <SpeedInsights />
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
    const qs = searchParams.toString();
    const page_path = qs ? `${pathname}?${qs}` : pathname;
    window.gtag("event", "page_view", {
      page_path,
      page_location: window.location.href,
      page_title: document.title,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  return null;
}
