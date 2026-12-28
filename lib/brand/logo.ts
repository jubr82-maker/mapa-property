// Le logo selon le fond (28 dec. 2026, regle de Julien) :
//   - fond sapin : logo cuivre ;
//   - fond creme, blanc chaud ou cuivre : logo entierement sapin ;
//   - sur une photo : logo cuivre pose sur un bandeau sapin, jamais directement
//     sur l'image (le bandeau est dessine par components/brand/Logo.tsx).
// Les deux fichiers ont les memes marges et les memes proportions : passer de
// l'un a l'autre ne deplace rien. Controle : scripts/test-logo.mts.
export type FondDuLogo = "sapin" | "creme" | "blanc" | "cuivre" | "photo";
export type FichierLogo = { src: string; largeur: number; hauteur: number };

export const LOGO_CUIVRE: FichierLogo = { src: "/logo_mapa_nuit.png", largeur: 2000, hauteur: 458 };
export const LOGO_SAPIN: FichierLogo = { src: "/logos/mapa-logo-sapin.png", largeur: 1080, hauteur: 247 };

export const logoPourFond = (fond: FondDuLogo): FichierLogo => (fond === "sapin" || fond === "photo" ? LOGO_CUIVRE : LOGO_SAPIN);
