// Page de test fermee en production par notFound() : meme page introuvable
// que le reste du site (serie 4, 26 dec. 2026, controle neutre).
import { metadataPageIntrouvable, PageIntrouvable } from "@/components/not-found/PageIntrouvable";

export const generateMetadata = metadataPageIntrouvable;

export default PageIntrouvable;
