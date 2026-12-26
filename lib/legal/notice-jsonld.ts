// Donnees structurees des mentions legales. Etablissement unique
// (#organization, lib/seo.ts) publie UNIQUEMENT sur la page des mentions
// legales avec, en plus, TVA, RCS et autorisation d'etablissement (regle du
// projet : ces numeros seulement dans les mentions legales et lib/legal/).
// Valeurs recopiees de lib/legal/mentions.ts.
// Serie 3 (26/12) : avant, cette page ajoutait un SECOND bloc RealEstateAgent,
// incomplet (sans raison sociale ni date de creation), a cote de celui du
// layout. Desormais un seul bloc : l'etablissement complet de la source
// centrale (realEstateAgent, homepageGraph), complete des numeros legaux ;
// le layout ne publie pas le sien sur cette page (EtablissementJsonLd).
import { realEstateAgent, website } from "@/lib/seo";

export function legalNoticeOrganization(locale: string) {
  return {
    ...realEstateAgent(locale),
    vatID: "LU31988923",
    identifier: [
      { "@type": "PropertyValue", propertyID: "RCS Luxembourg", value: "B241974" },
      { "@type": "PropertyValue", propertyID: "Autorisation d'établissement", value: "10108681/0-1-2-3" },
    ],
  };
}

/** Meme graphe que le layout (homepageGraph), etablissement complete des numeros legaux. */
export function legalNoticeGraph(locale: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [legalNoticeOrganization(locale), website(locale)],
  };
}
