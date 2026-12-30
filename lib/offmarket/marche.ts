// Page « Le marché off-market » (30 dec. 2026) : textes de Julien, mot pour mot
// en francais, traduits en anglais et en allemand sans rien ajouter. Les chiffres
// et leurs sources viennent de lui : ne rien changer sans son accord.
// Une adresse par langue : proxy.ts (mauvaise langue : 301), lib/sitemaps.ts,
// lib/breadcrumbs.ts et lib/page-introuvable.ts. Controle : pnpm test:marche-offmarket.
export type LangueMarche = "fr" | "en" | "de";

/** Adresse de la page dans chaque langue, sans le prefixe de langue. */
export const CHEMINS_MARCHE: Record<LangueMarche, string> = {
  fr: "/off-market/marche-off-market",
  en: "/off-market/off-market-property",
  de: "/off-market/off-market-immobilien",
};

export const cheminMarche = (locale: string): string => CHEMINS_MARCHE[locale as LangueMarche] ?? CHEMINS_MARCHE.fr;

export interface SectionMarche {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  /** Petit texte sous la section (sources des chiffres). */
  note?: string;
}

export interface ContenuMarche {
  eyebrow: string;
  title: string;
  intro: string[];
  sections: SectionMarche[];
  fin: string;
  bouton: string;
}

export const MARCHE_OFFMARKET: Record<LangueMarche, ContenuMarche> = {
  fr: {
    eyebrow: "Off-Market",
    title: "Off-market au Luxembourg et en Europe : les biens qui ne sont jamais publiés",
    intro: [
      "Certains biens ne passent jamais par les portails immobiliers. Ils se vendent dans la discrétion, entre un vendeur qui ne veut pas s'exposer et un acquéreur présenté par un intermédiaire de confiance. C'est ce qu'on appelle le marché off-market. Si vous avez fait le tour des annonces sans trouver votre bien, c'est peut-être simplement qu'il n'a jamais été publié.",
    ],
    sections: [
      {
        heading: "Qu'est-ce que l'off-market ?",
        paragraphs: [
          "Un bien off-market est à vendre, mais il n'apparaît sur aucun portail, aucun site d'annonces, aucune vitrine. Il circule par le réseau des professionnels : agences, notaires, avocats, family offices, promoteurs en pré-commercialisation. Seuls les acquéreurs sérieux et accompagnés y ont accès.",
        ],
      },
      {
        heading: "Combien de ventes se font hors annonces ?",
        paragraphs: [
          "Aucune statistique officielle ne mesure l'off-market en Europe. Les chiffres récents disponibles (2024 à 2026) donnent un ordre de grandeur : environ une vente de logement sur dix se fait sans annonce publique, et environ une sur trois dans le haut de gamme.",
        ],
        note: "Ordre de grandeur calculé par MAPA Property à partir des sources suivantes : Angleterre et Pays de Galles, 11,4\u00a0% des ventes de logements en 2024 (étude TwentyEA, Property & Homemover Report, 2025) ; France, 5 à 10\u00a0% des ventes selon les estimations de la profession (2024 à 2026) ; Espagne, 30\u00a0% des ventes de luxe (Lucas Fox, idealista, décembre\u00a02026) ; France, 30 à 40\u00a0% des ventes de plus de 5\u00a0M€ (estimations Barnes et Sotheby's, 2026) ; Vienne, 30 à 40\u00a0% des ventes de plus de 1\u00a0M€ (estimation d'une agence viennoise, 2026). Au Luxembourg, aucune étude ne mesure ce marché.",
      },
      {
        heading: "L'off-market n'est pas réservé à une élite",
        paragraphs: ["Il concerne tout acquéreur sérieux, quel que soit son budget, dès lors que :"],
        bullets: [
          "vous avez fait le tour des annonces sans trouver le bien qui vous correspond ;",
          "vous cherchez un bien rare ou atypique ;",
          "vous visez une commune où l'offre publiée est trop faible ;",
          "vous voulez éviter la course aux visites et les surenchères.",
        ],
      },
      {
        heading: "Ce que cela change pour vous",
        paragraphs: [
          "Moins de concurrence : le bien vous est présenté avant d'être exposé à des milliers d'acheteurs.",
          "Une négociation plus sereine : pas de file d'attente, pas de pression d'une annonce qui vient de sortir.",
          "La discrétion des deux côtés : ni la vente ni votre projet d'achat ne sont rendus publics.",
          "Des opportunités rapides : ces biens partent souvent vite, auprès de quelques acquéreurs choisis.",
        ],
      },
      {
        heading: "Comment MAPA Property vous y donne accès",
        paragraphs: [
          "Au Luxembourg, nous activons directement notre réseau de vendeurs, de professionnels et de partenaires. En France, en Allemagne et en Italie, nous intervenons avec notre carte professionnelle européenne d'agent immobilier. Ailleurs, nous agissons comme broker : une agence locale habilitée, sélectionnée par nos soins, réalise les actes réglementés, et MAPA Property reste votre seul interlocuteur du début à la fin. Pour nos biens confidentiels, le dossier complet est communiqué après la signature d'un accord de confidentialité et la vérification de votre capacité financière.",
        ],
      },
      {
        heading: "Le mandat de recherche exclusif",
        paragraphs: [
          "L'accès à l'off-market passe par un mandat de recherche exclusif. Au Luxembourg, la recherche est gratuite : notre commission n'est due que si vous achetez, à la signature de l'acte. En Europe, une avance est demandée au départ, puis entièrement déduite de notre commission. Le détail figure sur la page Honoraires.",
        ],
      },
    ],
    fin: "Votre bien idéal existe peut-être déjà. Il n'est simplement pas en ligne.",
    bouton: "Confier ma recherche",
  },
  en: {
    eyebrow: "Off-Market",
    title: "Off-market in Luxembourg and Europe: the properties that are never published",
    intro: [
      "Some properties never go through the property portals. They are sold discreetly, between a seller who does not want exposure and a buyer introduced by a trusted intermediary. This is what is known as the off-market property market. If you have been through all the listings without finding your property, it may simply be that it was never published.",
    ],
    sections: [
      {
        heading: "What is off-market?",
        paragraphs: [
          "An off-market property is for sale, but it does not appear on any portal, any listings site or in any shop window. It circulates through the network of professionals: agencies, notaries, lawyers, family offices, developers at the pre-marketing stage. Only serious buyers with professional support have access to it.",
        ],
      },
      {
        heading: "How many sales take place without a listing?",
        paragraphs: [
          "No official statistics measure off-market sales in Europe. The recent figures available (2024 to 2026) give an order of magnitude: around one home sale in ten takes place without a public listing, and around one in three at the high end of the market.",
        ],
        note: "Order of magnitude calculated by MAPA Property from the following sources: England and Wales, 11.4% of home sales in 2024 (TwentyEA study, Property & Homemover Report, 2025); France, 5 to 10% of sales according to estimates by the profession (2024 to 2026); Spain, 30% of luxury sales (Lucas Fox, idealista, December\u00a02026); France, 30 to 40% of sales above €5\u00a0million (estimates by Barnes and Sotheby's, 2026); Vienna, 30 to 40% of sales above €1\u00a0million (estimate by a Viennese agency, 2026). In Luxembourg, no study measures this market.",
      },
      {
        heading: "Off-market is not reserved for an elite",
        paragraphs: ["It concerns every serious buyer, whatever their budget, provided that:"],
        bullets: [
          "you have been through all the listings without finding the property that suits you;",
          "you are looking for a rare or unusual property;",
          "you are targeting a municipality where too few properties are published;",
          "you want to avoid the rush for viewings and bidding wars.",
        ],
      },
      {
        heading: "What this changes for you",
        paragraphs: [
          "Less competition: the property is presented to you before it is exposed to thousands of buyers.",
          "A calmer negotiation: no queue, no pressure from a listing that has just come out.",
          "Discretion on both sides: neither the sale nor your purchase plans are made public.",
          "Fast opportunities: these properties often go quickly, to a few selected buyers.",
        ],
      },
      {
        heading: "How MAPA Property gives you access",
        paragraphs: [
          "In Luxembourg, we directly activate our network of sellers, professionals and partners. In France, Germany and Italy, we operate with our European Professional Card for real estate agents. Elsewhere, we act as a broker: a licensed local agency, selected by us, carries out the regulated acts, and MAPA Property remains your single point of contact from start to finish. For our confidential properties, the full file is provided after a confidentiality agreement has been signed and your financial capacity has been verified.",
        ],
      },
      {
        heading: "The exclusive search mandate",
        paragraphs: [
          "Access to off-market property requires an exclusive search mandate. In Luxembourg, the search is free: our commission is due only if you buy, when the notarial deed is signed. In Europe, an advance is requested at the start, then fully deducted from our commission. Details are given on the Fees page.",
        ],
      },
    ],
    fin: "Your ideal property may already exist. It is simply not online.",
    bouton: "Entrust my search to MAPA Property",
  },
  de: {
    eyebrow: "Off-Market",
    title: "Off-Market in Luxemburg und Europa: die Immobilien, die nie veröffentlicht werden",
    intro: [
      "Manche Immobilien erscheinen nie auf den Immobilienportalen. Sie werden diskret verkauft, zwischen einem Verkäufer, der nicht in der Öffentlichkeit stehen möchte, und einem Käufer, den ein vertrauenswürdiger Vermittler vorstellt. Das nennt man den Off-Market. Wenn Sie alle Anzeigen durchgesehen haben, ohne Ihre Immobilie zu finden, liegt es vielleicht einfach daran, dass sie nie veröffentlicht wurde.",
    ],
    sections: [
      {
        heading: "Was ist Off-Market?",
        paragraphs: [
          "Eine Off-Market-Immobilie steht zum Verkauf, erscheint aber auf keinem Portal, auf keiner Anzeigenseite und in keinem Schaufenster. Sie wird über das Netzwerk der Fachleute weitergegeben: Agenturen, Notare, Anwälte, Family Offices, Bauträger in der Vorvermarktung. Nur ernsthafte und begleitete Käufer haben Zugang dazu.",
        ],
      },
      {
        heading: "Wie viele Verkäufe finden ohne Anzeige statt?",
        paragraphs: [
          "Keine amtliche Statistik misst den Off-Market in Europa. Die verfügbaren aktuellen Zahlen (2024 bis 2026) geben eine Größenordnung an: Etwa einer von zehn Verkäufen von Wohnimmobilien findet ohne öffentliche Anzeige statt, im gehobenen Segment etwa einer von drei.",
        ],
        note: "Größenordnung, von MAPA Property anhand der folgenden Quellen berechnet: England und Wales, 11,4\u00a0% der Verkäufe von Wohnimmobilien im Jahr 2024 (Studie TwentyEA, Property & Homemover Report, 2025); Frankreich, 5 bis 10\u00a0% der Verkäufe nach Schätzungen der Branche (2024 bis 2026); Spanien, 30\u00a0% der Luxusverkäufe (Lucas Fox, idealista, Dezember\u00a02026); Frankreich, 30 bis 40\u00a0% der Verkäufe über 5\u00a0Mio.\u00a0€ (Schätzungen von Barnes und Sotheby's, 2026); Wien, 30 bis 40\u00a0% der Verkäufe über 1\u00a0Mio.\u00a0€ (Schätzung einer Wiener Agentur, 2026). In Luxemburg misst keine Studie diesen Markt.",
      },
      {
        heading: "Der Off-Market ist nicht einer Elite vorbehalten",
        paragraphs: ["Er betrifft jeden ernsthaften Käufer, unabhängig vom Budget, wenn:"],
        bullets: [
          "Sie alle Anzeigen durchgesehen haben, ohne die passende Immobilie zu finden;",
          "Sie eine seltene oder ungewöhnliche Immobilie suchen;",
          "Sie eine Gemeinde im Blick haben, in der das veröffentlichte Angebot zu gering ist;",
          "Sie den Wettlauf um Besichtigungen und das gegenseitige Überbieten vermeiden möchten.",
        ],
      },
      {
        heading: "Was sich dadurch für Sie ändert",
        paragraphs: [
          "Weniger Konkurrenz: Die Immobilie wird Ihnen vorgestellt, bevor Tausende von Käufern sie sehen.",
          "Eine ruhigere Verhandlung: keine Warteschlange, kein Druck durch eine gerade erschienene Anzeige.",
          "Diskretion auf beiden Seiten: Weder der Verkauf noch Ihr Kaufvorhaben werden öffentlich gemacht.",
          "Schnelle Gelegenheiten: Diese Immobilien sind oft rasch vergeben, an einige wenige ausgewählte Käufer.",
        ],
      },
      {
        heading: "Wie MAPA Property Ihnen Zugang verschafft",
        paragraphs: [
          "In Luxemburg aktivieren wir direkt unser Netzwerk aus Verkäufern, Fachleuten und Partnern. In Frankreich, Deutschland und Italien sind wir mit unserem Europäischen Berufsausweis für Immobilienmakler tätig. Andernorts treten wir als Broker auf: Eine zugelassene lokale Agentur, die wir auswählen, führt die reglementierten Tätigkeiten aus, und MAPA Property bleibt von Anfang bis Ende Ihr einziger Ansprechpartner. Bei unseren vertraulichen Immobilien wird das vollständige Dossier nach Unterzeichnung einer Vertraulichkeitsvereinbarung und Prüfung Ihrer finanziellen Leistungsfähigkeit übermittelt.",
        ],
      },
      {
        heading: "Das exklusive Suchmandat",
        paragraphs: [
          "Der Zugang zum Off-Market erfolgt über ein exklusives Suchmandat. In Luxemburg ist die Suche kostenlos: Unsere Provision ist nur fällig, wenn Sie kaufen, bei Unterzeichnung der notariellen Urkunde. In Europa wird zu Beginn ein Vorschuss verlangt, der danach vollständig von unserer Provision abgezogen wird. Die Einzelheiten stehen auf der Seite Honorare.",
        ],
      },
    ],
    fin: "Ihre ideale Immobilie gibt es vielleicht schon. Sie ist nur nicht online.",
    bouton: "Meine Suche anvertrauen",
  },
};
