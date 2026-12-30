// Vraie page 404 du site (27 dec. 2026) : statut 404 ET page complete dans le
// HTML envoye (menu, titre, recherche de biens, liens, pied de page).
//
// Pourquoi ici : une page qui appelle notFound() repond bien 404, mais Next.js
// envoie alors une coquille vide, remplie ensuite par le JavaScript. Ce fichier
// (next.config.ts, experimental.globalNotFound ; documentation de Next.js,
// file-conventions/not-found) est rendu en entier par le serveur pour toute
// adresse qu'aucune page ne sert : app/[locale]/[...rest] et les pages fermees
// (villes, mandats) renvoient ici avec dynamicParams = false.
//
// Ce rendu ne passe par aucune mise en page : le document complet est ecrit
// ici, avec les blocs utiles de app/[locale]/layout.tsx (sans donnees
// structurees ni barre de defilement, inutiles sur une 404). La langue est celle
// posee sur la requete par next-intl dans proxy.ts, francais par defaut. Rendu
// a la demande, jamais mis en cache (quotas Vercel), jamais indexe.
import type { Metadata } from "next";
import { Suspense } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, setRequestLocale } from "next-intl/server";
import { Big_Shoulders, Archivo, JetBrains_Mono } from "next/font/google";
import { ChatbotWidgetLoader } from "@/components/chatbot/ChatbotWidgetLoader";
import { ConsentGatedAnalytics } from "@/components/consent/ConsentGatedAnalytics";
import { CookieConsentBanner } from "@/components/consent/CookieConsentBanner";
import { AmbientBackgroundLite } from "@/components/effects/AmbientBackgroundLite";
import { CtaBand } from "@/components/layout/CtaBand";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { ContenuIntrouvable, metadataIntrouvablePour } from "@/components/not-found/PageIntrouvable";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AttributionCapture } from "@/components/tracking/AttributionCapture";
import { TrackPageView } from "@/components/tracking/TrackPageView";
import { NoiseOverlay } from "@/components/ui/NoiseOverlay";
import { CONSENT_DECIDED_SCRIPT } from "@/lib/consent/decided-script";
import { LAYOUT_CLIENT_NAMESPACES, pickMessages } from "@/lib/i18n-client-messages";
import "./globals.css";

const display = Big_Shoulders({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700", "900"],
  display: "swap",
  fallback: ["Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", "sans-serif"],
  adjustFontFallback: false,
});

const sans = Archivo({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  return metadataIntrouvablePour(await getLocale());
}

export default async function GlobalNotFound() {
  const locale = await getLocale();
  setRequestLocale(locale);
  const messages = pickMessages((await getMessages({ locale })) as Record<string, unknown>, LAYOUT_CLIENT_NAMESPACES);

  return (
    <html lang={locale} suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        {/* Theme et choix des cookies poses avant l'affichage, comme app/[locale]/layout.tsx. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('mapa_theme');if(s==='light'){document.documentElement.classList.remove('dark');}else{document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: CONSENT_DECIDED_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-bg text-ink antialiased" style={{ backgroundColor: "var(--ambient-bg)" }}>
        <AmbientBackgroundLite />
        <NoiseOverlay />
        <ThemeProvider attribute="class" defaultTheme="dark" storageKey="mapa_theme" enableSystem={false} disableTransitionOnChange>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <Suspense fallback={null}>
              <TrackPageView />
            </Suspense>
            <Header />
            <div className="flex min-h-dvh flex-col" style={{ position: "relative", zIndex: 1 }}>
              <main className="flex-1">
                <ContenuIntrouvable locale={locale} />
              </main>
              <CtaBand />
              <Footer />
            </div>
            <ChatbotWidgetLoader />
            <CookieConsentBanner />
          </NextIntlClientProvider>
        </ThemeProvider>
        <ConsentGatedAnalytics cfToken={process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN} />
        <AttributionCapture />
      </body>
    </html>
  );
}
