import { propertyTypeDef } from "./taxonomy/property-types";
import { propertyTypeLabel as typeLabelOf } from "./taxonomy/property-type-labels";
import { siteLogo, siteShareImage, SITE_LOGO_SIZE } from "./og";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://mapaproperty.lu";

// Etablissement unique des donnees structurees (oct. 2026, regle de
// Julien). MAPA Property a deux bureaux reels : celui de Luxembourg-Ville
// n'est JAMAIS publie ; seul celui de Dudelange est public (fiche Google
// Business Profile verifiee). Sur toutes les pages et dans les trois
// langues : nom "MAPA Property" (regle de marque), nom legal "MAPA Synergy
// Sarl", categorie agence immobiliere (RealEstateAgent), adresse de
// Dudelange identique a la fiche Google, creation de MAPA Property en
// janvier 2023 (comme la fiche Google ; la societe MAPA Synergy Sarl qui
// l'exploite date d'avril 2020 : ne jamais confondre les deux dates),
// profils publics officiels.
// JAMAIS : telephone, e-mail, coordonnees geographiques, adresse de
// Luxembourg-Ville, note ou avis ; RCS, TVA et autorisation
// d'etablissement restent sur les mentions legales (page dediee).
export const ORGANIZATION_ADDRESS = {
  "@type": "PostalAddress",
  streetAddress: "26 Rue du Commerce",
  postalCode: "L-3450",
  addressLocality: "Dudelange",
  addressCountry: "LU",
} as const;

/** Pays servis : Luxembourg (agence), puis international (broker). */
export const AREA_SERVED = [
  { "@type": "Country", name: "Luxembourg" },
  { "@type": "Country", name: "France" },
  { "@type": "Country", name: "Belgium" },
  { "@type": "Country", name: "Switzerland" },
  { "@type": "Country", name: "Germany" },
  { "@type": "Country", name: "Italy" },
  { "@type": "Country", name: "Spain" },
  { "@type": "Country", name: "Portugal" },
  { "@type": "Country", name: "Monaco" },
  { "@type": "Country", name: "United Arab Emirates" },
];

// Fiche Google Business Profile "MAPA Property", 26 Rue du Commerce,
// Dudelange (identifiants verifies le 2026-10-22 : CID 3582051223520001281,
// Knowledge Graph /g/11m5ysphb_). Seul endroit du code ou figurent ces
// adresses : hasMap et sameAs de l'etablissement.
export const GOOGLE_BUSINESS_MAP_URL = "https://www.google.com/maps?cid=3582051223520001281";
export const GOOGLE_KNOWLEDGE_GRAPH_URL = "https://www.google.com/search?kgmid=/g/11m5ysphb_";

const OFFICIAL_PROFILES = [
  "https://www.linkedin.com/showcase/mapa-property/",
  "https://www.instagram.com/mapa_property",
  "https://www.facebook.com/people/MAPA-Property/61559121213209/",
];

export const realEstateAgent = (locale: string) => ({
  "@context": "https://schema.org",
  "@type": "RealEstateAgent",
  "@id": `${SITE_URL}#organization`,
  name: "MAPA Property",
  legalName: "MAPA Synergy Sàrl",
  url: SITE_URL,
  logo: { "@type": "ImageObject", url: siteLogo(), ...SITE_LOGO_SIZE },
  image: siteShareImage(),
  description:
    locale === "en"
      ? "Luxembourg real estate agency and international broker."
      : locale === "de"
        ? "Luxemburger Immobilienagentur und internationaler Broker."
        : "Agence immobilière luxembourgeoise et broker international.",
  // Creation de MAPA Property (et non de la societe, avril 2020).
  foundingDate: "2023-01",
  address: ORGANIZATION_ADDRESS,
  knowsLanguage: ["fr", "en", "de"],
  areaServed: AREA_SERVED,
  hasMap: GOOGLE_BUSINESS_MAP_URL,
  sameAs: [...OFFICIAL_PROFILES, GOOGLE_BUSINESS_MAP_URL, GOOGLE_KNOWLEDGE_GRAPH_URL],
  // Julien Brebion (oct. 2026) : reference par identifiant seulement ; son
  // entite Person est publiee sur la page "Qui sommes-nous" (personJulien).
  founder: { "@id": JULIEN_PERSON_ID },
  employee: { "@id": JULIEN_PERSON_ID },
});

export const homepageGraph = (locale: string) => ({
  "@context": "https://schema.org",
  "@graph": [
    realEstateAgent(locale),
    website(locale),
  ],
});

/**
 * Julien Brebion (decision de Julien, oct. 2026) : publie UNIQUEMENT sur la
 * page "Qui sommes-nous", dans les trois langues. Seul son profil LinkedIn
 * est declare, jamais ses comptes Instagram ou Facebook personnels. Aucun
 * telephone, e-mail, adresse ni autre donnee personnelle. `image` : son
 * portrait, seulement la ou il est affiche (meme fichier).
 */
export const JULIEN_PERSON_ID = `${SITE_URL}/#julien-brebion`;
export const JULIEN_LINKEDIN_URL = "https://www.linkedin.com/in/julien-brebion-re";
// Etape 0 (06/12/2026, decision de Julien) : profil Instagram public ajoute
// a l'entite Person, avec la page auteur.
export const JULIEN_INSTAGRAM_URL = "https://www.instagram.com/julien_brebion";
/** Page auteur de Julien Brebion (une adresse par langue : /fr, /en, /de). */
export const JULIEN_AUTHOR_PATH = "/auteur/julien-brebion";
const JULIEN_JOB_TITLE: Record<string, string> = {
  fr: "Directeur immobilier",
  en: "Real Estate Director",
  de: "Immobiliendirektor",
};

/** Auteur d'un article = Julien Brebion ? (champ libre du blog) */
export function isJulienAuthor(author: string | null | undefined): boolean {
  return /julien(\s+brebion)?/i.test(String(author ?? "")) && !/,|&| et | and | und /i.test(String(author ?? ""));
}

export const personJulien = (locale: string, opts: { image?: string } = {}) => ({
  "@context": "https://schema.org",
  "@type": "Person",
  "@id": JULIEN_PERSON_ID,
  name: "Julien Brebion",
  jobTitle: JULIEN_JOB_TITLE[locale] ?? JULIEN_JOB_TITLE.fr,
  worksFor: { "@id": `${SITE_URL}#organization` },
  sameAs: [JULIEN_LINKEDIN_URL, JULIEN_INSTAGRAM_URL],
  url: `${SITE_URL}/${locale}${JULIEN_AUTHOR_PATH}`,
  ...(opts.image ? { image: opts.image.startsWith("http") ? opts.image : `${SITE_URL}${opts.image}` } : {}),
});

// ----------------------------------------------------------------------
// alternates (canonical + hreflang) — format UNIQUE pour tout le site.
// ----------------------------------------------------------------------
// Bug corrigé (audit PageSpeed "canonical mène vers un hreflang") : Next.js
// fusionne les metadata par segment de route en SHALLOW MERGE (confirmé
// dans node_modules/next/dist/docs/.../generate-metadata.md — un champ
// imbriqué comme `alternates`, s'il n'est pas redéfini par une page, est
// hérité TEL QUEL du layout parent). Le layout racine déclare
// `alternates.canonical: "/${locale}"` (la home) — sans son propre
// `alternates`, N'IMPORTE QUELLE page hérite ce canonical vers la home,
// et les hreflang statiques du layout, au lieu des siens.
//
// pageAlternates() doit être appelé par CHAQUE page (ou une valeur
// équivalente construite à la main) pour que son canonical pointe vers
// SA PROPRE URL et que ses hreflang listent les 3 langues de LA MÊME page.
const LOCALES = ["fr", "en", "de"] as const;
// Codes de langue SANS region (oct. 2026) : le site sert une version par
// langue, pas par pays. x-default -> version francaise.
const HREFLANG_BY_LOCALE: Record<(typeof LOCALES)[number], string> = {
  fr: "fr",
  en: "en",
  de: "de",
};

/**
 * @param locale locale de la page courante (fr/en/de)
 * @param path chemin SANS préfixe de locale, commençant par "/" (ex.
 *   "/biens/86388715") — ou "" pour la home.
 */
export function pageAlternates(locale: string, path: string) {
  const cleanPath = path === "/" ? "" : path;
  const languages: Record<string, string> = {};
  for (const l of LOCALES) {
    languages[HREFLANG_BY_LOCALE[l]] = `/${l}${cleanPath}`;
  }
  languages["x-default"] = `/fr${cleanPath}`;
  return {
    canonical: `/${locale}${cleanPath}`,
    languages,
  };
}

/** Meme chose pour une page dont l'adresse change selon la langue (chemins sans prefixe de langue). */
export function localizedAlternates(locale: string, chemins: Record<(typeof LOCALES)[number], string>) {
  const languages: Record<string, string> = {};
  for (const l of LOCALES) languages[HREFLANG_BY_LOCALE[l]] = `/${l}${chemins[l]}`;
  languages["x-default"] = `/fr${chemins.fr}`;
  return { canonical: `/${locale}${chemins[locale as (typeof LOCALES)[number]] ?? chemins.fr}`, languages };
}

export const website = (locale: string) => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  url: `${SITE_URL}/${locale}`,
  name: "MAPA Property",
  publisher: { "@id": `${SITE_URL}#organization` },
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/${locale}/biens?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
});

interface BreadcrumbItem {
  name: string;
  url: string;
}

export const breadcrumb = (items: BreadcrumbItem[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((item, idx) => ({
    "@type": "ListItem",
    position: idx + 1,
    name: item.name,
    item: item.url,
  })),
});

// Type schema.org du logement (oct. 2026, verifie sur schema.org :
// Apartment, House et SingleFamilyResidence sont des sous-types
// d'Accommodation ; Place pour un terrain ou un emplacement). Jamais
// Product. Dec. 2026 : calcule pour chaque type depuis la source unique
// (lib/taxonomy/property-types.ts), par sa famille de champs :
// - appartement : Apartment (Accommodation pour une chambre) ;
// - maison individuelle, de plain-pied, bungalow, villa :
//   SingleFamilyResidence ; autres maisons, prestige : House (Accommodation
//   pour un bien atypique) ;
// - terrain, parking et annexes : Place ;
// - commercial et projet : Accommodation, comme avant.
function accommodationTypeFor(
  propertyType: string | null | undefined,
): "House" | "Apartment" | "SingleFamilyResidence" | "Accommodation" | "Place" {
  const t = propertyTypeDef(propertyType);
  if (!t) return "Accommodation";
  if (t.family === "appartement") return t.slug === "chambre" ? "Accommodation" : "Apartment";
  if (t.family === "villa" || t.singleFamily) return "SingleFamilyResidence";
  if (t.family === "maison") return "House";
  if (t.family === "prestige") return t.slug === "bien-atypique" ? "Accommodation" : "House";
  if (t.family === "terrain" || t.family === "parking") return "Place";
  return "Accommodation";
}

/** Libellé humain du type précis (ex. "penthouse" -> "Penthouse") dans la
 * langue de la page, depuis la source unique — pour l'AEO/LLMO (les
 * schema.org House/Apartment sont trop grossiers pour distinguer un
 * penthouse d'un studio). */
function propertyTypeLabel(propertyType: string | null | undefined, locale: string): string | undefined {
  return propertyTypeDef(propertyType) ? typeLabelOf(propertyType, locale) : undefined;
}

interface RealEstateListingInput {
  name: string;
  description: string;
  url: string;
  /** Photos publiques du bien (ordre de l'admin), adresses absolues. */
  images?: string[];
  /** Dates reelles de la fiche (colonnes created_at, updated_at). */
  datePosted?: string | null;
  dateModified?: string | null;
  /** Reference publique (slug) du bien. */
  identifier?: string | null;
  /** Locale de la page courante (fr/en/de) -> inLanguage. */
  locale: string;
  /** null/absent = prix sur demande, omis du JSON-LD (jamais inventé). */
  price?: number | null;
  /** Ville uniquement — jamais d'adresse exacte (règle off-market). */
  city?: string | null;
  country?: string | null;
  surface?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  /** Slug taxonomie MAPA (lib/taxonomy/property-types.ts). */
  propertyType?: string | null;
  /** sale ou rent : un loyer est declare par mois. */
  transaction?: string | null;
  /**
   * false : bien Vendu ou Loue (bandeau, SQL 35), indique comme n'etant
   * plus disponible (schema.org SoldOut) et sans prix. Defaut : disponible.
   */
  available?: boolean;
}

/**
 * JSON-LD RealEstateListing (schema.org, sous-type WebPage — vérifié via
 * schema.org, pas devinée) pour une fiche bien publique. L'offre imbriquée
 * référence un type Accommodation/House/Apartment portant les specs
 * (floorSize, numberOfBedrooms, numberOfBathroomsTotal) — ces propriétés
 * n'existent pas directement sur RealEstateListing ni Product. Chaque
 * champ absent des données réelles est omis, jamais inventé.
 */
export const realEstateListing = (p: RealEstateListingInput) => {
  const accommodationType = accommodationTypeFor(p.propertyType);
  const typeLabel = propertyTypeLabel(p.propertyType, p.locale);
  return {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: p.name,
    description: p.description,
    url: p.url,
    inLanguage: p.locale,
    ...(p.images && p.images.length ? { image: p.images } : {}),
    ...(p.datePosted ? { datePosted: p.datePosted } : {}),
    ...(p.dateModified ? { dateModified: p.dateModified } : {}),
    ...(p.identifier ? { identifier: p.identifier } : {}),
    provider: { "@id": `${SITE_URL}#organization` },
    offers: {
      "@type": "Offer",
      ...(p.price && p.available !== false ? { price: p.price, priceCurrency: "EUR" } : {}),
      // Loyer : prix par mois (UnitPriceSpecification, code MON).
      ...(p.price && p.available !== false && p.transaction === "rent"
        ? { priceSpecification: { "@type": "UnitPriceSpecification", price: p.price, priceCurrency: "EUR", unitCode: "MON" } }
        : {}),
      // Vendu ou Loue : plus disponible (https://schema.org/SoldOut).
      availability: p.available === false ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
      url: p.url,
      itemOffered: {
        "@type": accommodationType,
        name: p.name,
        ...(typeLabel
          ? {
              additionalProperty: [
                { "@type": "PropertyValue", name: "propertyType", value: typeLabel },
              ],
            }
          : {}),
        // Surface et pieces : proprietes d'Accommodation, pas d'un terrain.
        ...(p.surface && accommodationType !== "Place"
          ? { floorSize: { "@type": "QuantitativeValue", value: p.surface, unitCode: "MTK" } }
          : {}),
        ...(p.bedrooms != null && accommodationType !== "Place" ? { numberOfBedrooms: p.bedrooms } : {}),
        ...(p.bathrooms != null && accommodationType !== "Place" ? { numberOfBathroomsTotal: p.bathrooms } : {}),
        ...(p.city || p.country
          ? {
              address: {
                "@type": "PostalAddress",
                ...(p.city ? { addressLocality: p.city } : {}),
                ...(p.country ? { addressCountry: p.country } : {}),
              },
            }
          : {}),
      },
    },
  };
};

interface BlogJsonLdInput {
  title: string;
  description: string;
  url: string;
  image?: string;
  publishedAt?: string | null;
  /** Date reelle de derniere modification (updated_at), sinon omise. */
  updatedAt?: string | null;
  author?: string | null;
}

// Nov. 2026 (audit SEO, donnees structurees verifiees) : aucune valeur nulle
// ni inventee. Avant : dateModified recopiait la date de publication et un
// auteur "Julien" etait invente quand le champ etait vide.
export const blogPosting = (p: BlogJsonLdInput) => ({
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  headline: p.title,
  description: p.description,
  url: p.url,
  ...(p.image ? { image: p.image } : {}),
  ...(p.publishedAt ? { datePublished: p.publishedAt } : {}),
  ...(p.updatedAt ? { dateModified: p.updatedAt } : {}),
  // Etape 0 : article de Julien Brebion relie a son entite Person et a sa page auteur.
  ...(p.author
    ? { author: isJulienAuthor(p.author) ? { "@type": "Person", "@id": JULIEN_PERSON_ID, name: "Julien Brebion", url: `${p.url.split("/blog/")[0]}${JULIEN_AUTHOR_PATH}` } : { "@type": "Person", name: p.author } }
    : {}),
  publisher: { "@id": `${SITE_URL}#organization` },
  mainEntityOfPage: p.url,
});

/**
 * Page de ville (WebPage) : la page parle du lieu (Place), editee par
 * l'etablissement unique. Deplace depuis la page (nov. 2026) pour etre teste.
 */
export const cityWebPage = (p: { url: string; name: string; description: string; locale: string; country: string }) => ({
  "@context": "https://schema.org",
  "@type": "WebPage",
  url: p.url,
  name: p.name,
  description: p.description,
  inLanguage: p.locale,
  about: {
    "@type": "Place",
    name: p.name,
    address: { "@type": "PostalAddress", addressLocality: p.name, addressCountry: p.country },
  },
  publisher: { "@id": `${SITE_URL}#organization` },
});

export const faqPage = (faq: { question: string; answer: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faq.map((f) => ({
    "@type": "Question",
    name: f.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: f.answer,
    },
  })),
});

/**
 * Service d'une page de recherche immobiliere (lib/intent-pages.ts),
 * rattache a l'etablissement unique (#organization) : meme nom, meme
 * adresse, meme categorie partout.
 */
export const intentService = (p: {
  locale: string;
  path: string;
  name: string;
  description: string;
  area: "luxembourg" | "international";
}) => ({
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${SITE_URL}/${p.locale}${p.path}#service`,
  name: p.name,
  serviceType: p.name,
  description: p.description,
  url: `${SITE_URL}/${p.locale}${p.path}`,
  // inLanguage retire (nov. 2026) : propriete inexistante pour Service sur schema.org.
  provider: { "@id": `${SITE_URL}#organization` },
  areaServed: p.area === "luxembourg" ? AREA_SERVED[0] : AREA_SERVED,
});
