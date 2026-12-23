// Fenetre commune de l'admin (22 dec. 2026) : deux vrais ecrans, donnees
// FICTIVES, actions serveur remplacees par des doublures (essai-fenetre.mjs).
//   #ordre   : Ordre d'affichage, confirmation « Revenir a l'ordre automatique »
//   #affaire : Affaires, champs manquants avant un document
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import fr from "../../messages/fr.json";
import { ecrans } from "./ecrans-ordre";
import { GardeDocument } from "@/app/admin/affaires/_components/BienSection";

const rien = () => {};
const routeur = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;
const bien = {
  sql55: true,
  type: "vente" as const,
  valeurs: { rue: "1 rue Exemple", code_postal: "L-0000", ville: "Ville Exemple", pays: "LU", compromisEtat: "prevu" as const, dateCompromis: "2027-01-04", actePrecision: "au_plus_tard" as const, dateActe: "2027-01-29", prix: "000000", notaire: "", inconnus: [] },
  adresseReprise: null,
  manquants: ["notaire" as const],
  listes: { pays: [{ code: "LU", nom: "Luxembourg" }], codesPostaux: [[0, 0, "Ville Exemple"]] as [number, number, string][], villesLu: ["Ville Exemple"] },
};
const affaire = (
  <div className="k-page">
    <h1 className="k-h1">Affaire Exemple 1</h1>
    <p className="k-sub">Client Exemple 1, +352 000 000 001, exemple1@domaine-test.lu</p>
    <GardeDocument affaireId="00000000-0000-4000-8000-000000000001" bien={bien} href="#document-exemple" className="k-btn">
      Créer le document (exemple)
    </GardeDocument>
  </div>
);

const cadre = document.querySelector("[data-admin-main]")!;
cadre.innerHTML = "";
createRoot(cadre).render(
  <AppRouterContext.Provider value={routeur}>
    <NextIntlClientProvider locale="fr" messages={fr as never} timeZone="Europe/Luxembourg" now={new Date("2026-12-22T09:00:00Z")}>
      {location.hash === "#affaire" ? affaire : ecrans[0].rendu()}
    </NextIntlClientProvider>
  </AppRouterContext.Provider>,
);
