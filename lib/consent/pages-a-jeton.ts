// Pages ouvertes par un jeton personnel dans leur adresse (25 dec. 2026) :
// jamais suivies, jamais mesurees, meme avec l'accord des statistiques.
const PAGES = ["/preferences-email/", "/garder-contact/", "/espace-vendeur/", "/espace-proprietaire/"] as const;
export const estPageAJeton = (chemin: string | null): boolean => PAGES.some((p) => (chemin ?? "").includes(p));
