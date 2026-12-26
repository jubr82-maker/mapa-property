// Contexte de page du chatbot (accueil, fiche, off-market) et cle du message
// d'accueil. Module LEGER, sans aucun import : il est charge par la bulle sur
// toutes les pages publiques. Avant la serie 3 (26/12), la bulle importait
// derivePageContext depuis chatbot-knowledge.ts, ce qui envoyait au navigateur
// la base de connaissance d'Elena et les trois fichiers de textes complets
// (admin compris), soit environ 1,7 Mo de JavaScript au premier affichage.

// Deduit le contexte de page depuis le pathname (partage entre la bulle
// discrete et le panneau du chatbot).
export const derivePageContext = (path: string): string => {
  if (/\/biens\/[^/]+/.test(path)) return `property:${path.split("/").pop()}`;
  if (/\/off-market\/[^/]+/.test(path))
    return `offmarket:${path.split("/").pop()}`;
  if (path.includes("/mandats")) return "mandate";
  if (path.includes("/services")) return "service";
  if (path.includes("/blog")) return "blog";
  if (path.includes("/legal")) return "legal";
  return "home";
};

// Determine uniquement la CLE de traduction du message d'accueil selon le
// contexte de page. Aucun texte en dur ici : le composant client resout la
// clef via next-intl (namespace "chatbot"), dans les 3 langues.
export type GreetingKey =
  | "greeting_property"
  | "greeting_offmarket"
  | "greeting_mandate"
  | "greeting_service"
  | "greeting_default";

export const getGreetingKey = (pageContext?: string): GreetingKey => {
  if (pageContext?.startsWith("property:")) return "greeting_property";
  if (pageContext?.startsWith("offmarket:")) return "greeting_offmarket";
  if (pageContext?.includes("mandat")) return "greeting_mandate";
  if (pageContext?.includes("service")) return "greeting_service";
  return "greeting_default";
};
