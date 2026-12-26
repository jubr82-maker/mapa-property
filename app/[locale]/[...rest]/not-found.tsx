// Adresse inconnue sous une langue (serie 4, 26 dec. 2026). La page
// introuvable de app/[locale]/not-found.tsx sert de limite a la mise en page
// racine [locale] : l'erreur notFound() de la page attrape-tout remontait
// au-dessus d'elle et Next.js servait sa page 404 par defaut (sans h1,
// recherche ni liens ; test seo redirects.spec.ts:81, fr, en, de). Cette
// limite, placee dans le segment attrape-tout lui-meme, rend la meme page,
// a l'interieur du menu et du pied de page du site. Statut 404 conserve
// (notFound()).
import { metadataPageIntrouvable, PageIntrouvable } from "@/components/not-found/PageIntrouvable";

export const generateMetadata = metadataPageIntrouvable;

export default PageIntrouvable;
