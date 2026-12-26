// Page introuvable de ce segment (serie 4, 26 dec. 2026) : meme page que
// app/[locale]/[...rest]/not-found.tsx (voir la cause la-bas). Une limite
// placee ici rend la page du site, et non la page 404 par defaut de Next.js,
// quand cette page appelle notFound(). Statut 404 conserve.
import { metadataPageIntrouvable, PageIntrouvable } from "@/components/not-found/PageIntrouvable";

export const generateMetadata = metadataPageIntrouvable;

export default PageIntrouvable;
