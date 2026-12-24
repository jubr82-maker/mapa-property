// Page d'essai des e-mails clients (essai-envois-clients.mjs) : vrais
// composants, donnees FICTIVES (ecrans-envois-clients.tsx), actions serveur
// remplacees par des doublures qui notent ce qui serait fait
// (window.__appels). Aucun serveur, aucune base, aucun reseau.
// L'ecran affiche est choisi par l'ancre de l'adresse (#envois-clients-...).
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import fr from "../../messages/fr.json";
import { ecrans } from "./ecrans-envois-clients";

declare global {
  interface Window {
    __routes: string[];
  }
}
window.__routes = [];
const rien = () => {};
const note = (href: string) => {
  window.__routes.push(href);
};
const routeur = { back: rien, forward: rien, refresh: () => note("rafraichir"), push: note, replace: note, prefetch: rien, hmrRefresh: rien } as never;
const messages = Object.fromEntries(Object.entries(fr).filter(([ns]) => ns.startsWith("admin_")));
const nom = decodeURIComponent(location.hash.slice(1));
const ecran = ecrans.find((e) => e.nom === nom) ?? ecrans[0];
const cadre = document.querySelector("[data-admin-main]")!;
cadre.innerHTML = "";
createRoot(cadre).render(
  <AppRouterContext.Provider value={routeur}>
    <NextIntlClientProvider locale="fr" messages={messages as never} timeZone="Europe/Luxembourg" now={new Date("2026-12-24T09:00:00Z")}>
      {ecran.rendu()}
    </NextIntlClientProvider>
  </AppRouterContext.Provider>,
);
document.body.dataset.pret = "1";
