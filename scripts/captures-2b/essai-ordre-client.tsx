// Page d'essai de l'ecran « Ordre d'affichage » (essai-ordre.mjs) : vrai
// composant, biens FICTIFS, actions serveur remplacees par des doublures qui
// notent ce qui serait enregistre (window.__appels). Aucun serveur.
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import fr from "../../messages/fr.json";
import { ecrans } from "./ecrans-ordre";

const rien = () => {};
const routeur = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;
const messages = { admin_ordre: fr.admin_ordre, admin_kit: fr.admin_kit, admin_notices: fr.admin_notices };
const cadre = document.querySelector("[data-admin-main]")!;
cadre.innerHTML = "";
createRoot(cadre).render(
  <AppRouterContext.Provider value={routeur}>
    <NextIntlClientProvider locale="fr" messages={messages as never} timeZone="Europe/Luxembourg">
      {ecrans[0].rendu()}
    </NextIntlClientProvider>
  </AppRouterContext.Provider>,
);
