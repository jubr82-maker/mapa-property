import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Big_Shoulders, Archivo, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { isAdminEmail } from "@/lib/admin/admin-emails";
// Menu et barres : charges a la demande, jamais envoyes a la page de connexion.
import { AdminMobileHeader, AdminMobileNav, AdminNavProvider, AdminSidebar, CoqueA27 } from "@/components/admin/CoqueAdmin";
import { etatA27 } from "@/lib/admin2027/activation";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import "../globals.css";
// Serie 4 (26/12) : classes Tailwind de l'admin, hors de la feuille publique.
import "./admin-tailwind.css";
import "./admin-theme.css";
import "./admin-mobile.css";
// 27/12 : menu en six espaces, palette fixe (apres le theme, qu'il complete).
import "./admin-menu.css";
// 27/12 (nuit) : ecrans Aujourd'hui, avis de valeur, reglages, quiz (classes kn-).
import "./nuit.css";
// 28/12 : aide des pages, statuts expliques, boutons fermes (classes ka-).
import "./aide.css";
// Janv. 2027 : nouvel admin (classes a27-), themes et coquille.
import "./admin-2027.css";
import { entreesRecherche } from "@/lib/admin/aide/recherche";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { AdminIdleWatcher } from "@/components/admin/AdminIdleWatcher";
import { AdminTableCards } from "@/components/admin/AdminTableCards";
import type { Viewport } from "next";
import { iconUrl } from "@/lib/icons";
import { SuiviPages } from "./_k/SuiviPages";
import { loadFond } from "@/lib/admin/nav-prefs";
import { chargerMenu, MENU_ILLISIBLE } from "@/lib/admin/menu-prefs";
import { chargerEtatSecurite, debutDeSession, ETAT_SECURITE_VIDE, nomDuCompte } from "@/lib/admin/menu-securite";
import { loadPendingCounts, sansAlertesPour } from "@/lib/admin/pending-counts";
import { MENU_RESPONSABLES } from "@/components/admin/admin-menu";
import { chargerReglagesAcces, estResponsableConformite } from "@/lib/conformite/acces";
import { adminSessionIsIdle } from "@/lib/admin/activity";

// Tous les namespaces admin (prefixe admin_), pour les composants clients,
// celui des bandeaux des biens (apercu dans la fiche admin) et celui des
// types de biens (libelles de la source unique, dec. 2026).
// Nuit du 28 dec. 2026 : sans session complete, seulement les textes des
// formulaires de connexion ; ceux du back-office ne partent jamais avant.
async function adminMessages(complete: boolean) {
  const all = (await getMessages({ locale: ADMIN_LOCALE })) as Record<string, unknown>;
  if (!complete) return { admin_security: all.admin_security };
  // status_banner : apercu du bandeau des biens (BannerFields, nov. 2026).
  // common : champ telephone a indicatif du site public (PhoneInput), repris dans la fiche contact (dec. 2026).
  return Object.fromEntries(Object.entries(all).filter(([ns]) => ns.startsWith("admin_") || ns === "status_banner" || ns === "property_types" || ns === "common"));
}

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
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_nav" });
  return {
    ...staticMetadata,
    title: t("header_title"),
    // Ajout a l'ecran d'accueil (oct. 2026) : manifeste propre a l'admin
    // (app/admin/manifest.webmanifest), icone et nom ; le service worker ne sert
    // qu'aux notifications, rien n'est mis en cache hors ligne.
    manifest: "/admin/manifest.webmanifest",
    appleWebApp: { capable: true, title: t("app_name"), statusBarStyle: "default" },
    // Memes icones que le site public (scripts/generate-icons-square.mjs).
    icons: {
      icon: [
        { url: iconUrl("icon-48.png"), sizes: "48x48", type: "image/png" },
        { url: iconUrl("icon-192.png"), sizes: "192x192", type: "image/png" },
      ],
      apple: { url: iconUrl("apple-touch-icon.png"), sizes: "180x180" },
    },
  };
}

// Telephone : largeur de l'appareil, zoom manuel autorise, contenu sous
// l'encoche gere par les marges de securite (env(safe-area-inset-*)).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const staticMetadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body data-admin className="min-h-dvh bg-bg text-ink antialiased">
        <AdminShell>{children}</AdminShell>
      </body>
    </html>
  );
}

/** Libelles next-intl de l'admin (langue de l'admin, ADMIN_LOCALE), selon la session. */
async function Textes({ complete, children }: { complete: boolean; children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale={ADMIN_LOCALE} messages={await adminMessages(complete)}>
      {children}
    </NextIntlClientProvider>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && !isAdminEmail(user.email)) {
    console.warn("admin access denied");
    redirect("/admin/login");
  }

  // Oct. 2026 : coque admin complete seulement en session aal2 (second
  // facteur verifie). Connexion, double authentification et
  // reinitialisation : page centree, sans menu.
  const { data: aal } = user
    ? await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    : { data: null };
  const tNav = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_nav" });
  if (!user || aal?.currentLevel !== "aal2") {
    return (
      <Textes complete={false}>
        <main data-admin-auth className="flex min-h-dvh items-center justify-center px-4 py-8 sm:px-6">
          {children}
        </main>
      </Textes>
    );
  }

  // Menu de cet administrateur (27/12 : disposition personnalisee, SQL 69),
  // pastilles « en attente » et voyant de securite, lus ensemble (comptes
  // seulement) ; en cas d'erreur, menu d'origine, aucune pastille et voyant
  // « etat pas encore lisible », sans message a l'ecran. Session abandonnee
  // depuis plus de 30 minutes : aucun compte (meme regle que requireAdmin).
  const idle = await adminSessionIsIdle(supabase).catch(() => true);
  // Chantier 2B : fond de l'ecran choisi (SQL 50) et entree « Alertes
  // internes » montree seulement au responsable du controle et a son
  // suppleant (adresses de conformite_reglages, SQL 49).
  const [menu, pendingCounts, securite, fond, reglages] = await Promise.all([
    chargerMenu(supabase, user.id).catch(() => MENU_ILLISIBLE),
    idle ? Promise.resolve({}) : loadPendingCounts().catch(() => ({})),
    idle
      ? Promise.resolve(ETAT_SECURITE_VIDE)
      : chargerEtatSecurite({ email: user.email, debutMs: debutDeSession(aal?.currentAuthenticationMethods) }).catch(() => ETAT_SECURITE_VIDE),
    loadFond(supabase, user.email).catch(() => "gris" as const),
    chargerReglagesAcces(supabase).catch(() => null),
  ]);
  const responsable = estResponsableConformite(user.email, reglages);
  // Nouvel admin (janv. 2027) : seulement si cet appareil l'a active. Sans
  // son cookie, l'ancienne coque ci-dessous s'affiche, inchangee.
  const a27 = await etatA27();

  return (
    <Textes complete>
    <AdminNavProvider
      initialDisposition={menu.disposition}
      disponible={menu.disponible}
      illisible={menu.illisible === true}
      initialCounts={sansAlertesPour(pendingCounts, responsable)}
      initialSecurite={securite}
      compte={nomDuCompte(user)}
      masquees={responsable ? [] : MENU_RESPONSABLES}
      recherche={entreesRecherche(responsable)}
      initialFond={fond}
    >
    {a27.actif ? (
      <CoqueA27 theme={a27.theme} repliee={a27.repliee} outils={<><AdminTableCards /><AdminIdleWatcher /><SuiviPages /></>}>
        {children}
      </CoqueA27>
    ) : (
    <div data-admin-shell data-fond={fond} className="min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]">
      {/* Ordinateur : barre laterale. Telephone : en-tete compact et barre
          au pouce (AdminMobileNav). */}
      <div className="hidden md:block">
        <AdminSidebar />
      </div>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <AdminMobileHeader />
        <header className="hidden items-center justify-between border-b border-gold bg-ink px-8 py-4 text-bg md:flex">
          <Link href="/admin" className="flex items-center gap-3">
            <span className="font-display text-xl font-bold uppercase tracking-[0.15em]">
              {tNav("header_title")}
            </span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-bg/70">
              {user.email}
            </span>
            <AdminLogoutButton />
          </div>
        </header>
        <main
          data-admin-main
          className="min-w-0 flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 md:px-8 md:py-10"
        >
          {children}
        </main>
        <AdminMobileNav />
        <AdminTableCards />
        <AdminIdleWatcher />
        {/* Documents exacts : historique de l'onglet pour le bouton « Retour a ... ». */}
        <SuiviPages />
      </div>
    </div>
    )}
    </AdminNavProvider>
    </Textes>
  );
}
