// Page 404 utile, dans la langue de l'adresse demandee (oct. 2026) :
// recherche de biens et liens vers les pages principales. Statut HTTP 404,
// jamais indexee. Contenu : components/not-found/PageIntrouvable.tsx.
import { metadataPageIntrouvable, PageIntrouvable } from "@/components/not-found/PageIntrouvable";

export const generateMetadata = metadataPageIntrouvable;

export default PageIntrouvable;
