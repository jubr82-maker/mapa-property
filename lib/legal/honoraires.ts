import type { LegalContent } from "./types";
import { anneeCopyright } from "./annee-copyright";
import { miseAJour } from "./date-mise-a-jour";

/** Date affichee si git n'est pas disponible au build : a changer avec le texte. */
const MODIFIE_LE = "2026-12-31";

const COPYRIGHT_FR =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. Tous droits réservés. Honoraires HT, TVA luxembourgeoise applicable.`;
const COPYRIGHT_EN =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. All rights reserved. Fees excl. VAT, Luxembourg VAT applicable.`;
const COPYRIGHT_DE =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. Alle Rechte vorbehalten. Honorare zzgl. MwSt., luxemburgische MwSt. anwendbar.`;

export const honoraires: Record<"fr" | "en" | "de", LegalContent> = {
  fr: {
    eyebrow: "Légal",
    title: "Honoraires",
    updatedAt: miseAJour("honoraires", "fr", MODIFIE_LE),
    intro: [
      "Les honoraires de MAPA Property sont publics, indiqués HT, et soumis à la TVA luxembourgeoise (17 % à la date des présentes). Les honoraires indiqués dans le mandat ou le devis signé s'appliquent. Pour l'évaluation à un motif précis, sans projet de vente, les tarifs de cette page s'appliquent.",
    ],
    sections: [
      {
        heading: "Mandats de vente",
        paragraphs: [
          "Mandat Exclusif : 3 % HT du prix net vendeur. Pack Vidéo en option.",
          "Mandat Semi-Exclusif : 4 % HT du prix net vendeur. Pack Vidéo en option.",
          "Mandat Simple : 5 % HT du prix net vendeur. Pack Vidéo en option.",
          "Mandat Autonome : 1 % HT du prix net vendeur (backup juridique et notarial, assistance ponctuelle). Pack Vidéo en option.",
        ],
      },
      {
        heading: "Mandats de recherche, sourcing exclusif",
        paragraphs: [
          "Luxembourg : 3 % à 5 % HT du prix d'acquisition.",
          "Europe (y compris France) : 3 % à 8 % HT selon complexité et pays.",
          "International : sur devis, à définir au mandat.",
          "Couverture : Luxembourg, Union européenne, hors UE (Émirats, Royaume-Uni, Suisse, Amériques).",
          "En France, nos honoraires sont calculés sur le prix total. Ils sont normalement à la charge du vendeur et sont négociables.",
        ],
      },
      {
        heading: "Avance sur frais de recherche",
        paragraphs: [
          "Au Luxembourg, la recherche est gratuite, uniquement avec un mandat de recherche exclusif : notre commission est due à l'acte, si vous achetez. En Europe, une avance est demandée à la signature du mandat. Elle est toujours déduite de notre commission, payée à l'acte.",
          "Luxembourg : recherche gratuite, sans avance. Europe, jusqu'à 250\u00a0km inclus de Luxembourg-Ville : 1\u00a0500 €\u00a0HT +\u00a0TVA\u00a017\u00a0%. Reste de l'Europe, au-delà de 250 km : 5\u00a0000 €\u00a0HT +\u00a0TVA\u00a017\u00a0%. Hors Europe : sur devis.",
          "Les 250\u00a0km se mesurent par la route (itinéraire GPS), depuis le centre de Luxembourg-Ville jusqu'à la localité la plus éloignée de la zone de recherche, à la date de signature.",
          "À partir de deux mois. La durée et les conditions de fin sont écrites dans le mandat que vous signez. Un mandat de recherche commence seulement avec un accord de financement ou une preuve de fonds.",
          "Au Luxembourg, si vous mettez fin au mandat sans raison valable, une pénalité de 1\u00a0500\u00a0€\u00a0HT +\u00a0TVA\u00a017\u00a0% est due. Pour un mandat signé à distance ou hors établissement, elle ne s'applique pas pendant les 14\u00a0jours du droit de rétractation.",
          "En Europe, l'avance est remboursée dans deux cas seulement : une faute de MAPA Property non corrigée 15\u00a0jours après une mise en demeure, ou aucun bien conforme proposé pendant la première moitié du mandat (1\u00a0mois pour un mandat de 2\u00a0mois, 1,5\u00a0mois pour 3\u00a0mois, 3\u00a0mois pour 6\u00a0mois, 6\u00a0mois pour 12\u00a0mois).",
          "Toutes nos recherches sont notées dans un journal de mission : biens étudiés et proposés, avec la date et le moyen, visites, échanges. Vous pouvez en recevoir une copie sur demande.",
          "Le refus de crédit et l'échec de la vente de votre bien actuel ne sont pas des raisons valables. Les raisons valables de fin de mandat, sur preuve officielle vérifiée par MAPA Property, sont :",
        ],
        bullets: [
          "le décès ou la maladie grave du client, de son conjoint ou d'un enfant (certificat médical sans diagnostic) ;",
          "la perte d'emploi, hors démission (lettre de licenciement ou document de l'ADEM) ;",
          "la mutation professionnelle (attestation de l'employeur) ;",
          "le retrait de l'accord de financement par la banque (courrier de la banque) ;",
          "le divorce ou la séparation ;",
          "la force majeure ;",
          "une faute de MAPA Property non corrigée 15\u00a0jours après une mise en demeure ;",
          "aucun bien conforme proposé pendant la première moitié du mandat.",
        ],
      },
      {
        heading: "Mise en location & gestion locative",
        paragraphs: [
          "Honoraires de mise en location : un mois de loyer HT, état des lieux inclus, partagé par moitié entre le bailleur et le locataire conformément à la loi luxembourgeoise sur le bail d'habitation (loi du 23 juillet 2024).",
          "Gestion locative : 5\u00a0% HT du loyer annuel +\u00a0TVA\u00a017\u00a0%, sans gestion des loyers : entrées et sorties des locataires avec tous les états des lieux, et mise en relation avec des entreprises si des travaux sont nécessaires. MAPA Property n'encaisse pas les loyers.",
          // Tarif d'avant le 29 dec. 2026 : 6 % à 8 % du loyer du mois.
          "Le plafond luxembourgeois de 5 % du capital investi par an est strictement respecté.",
        ],
      },
      {
        heading: "Pack Vidéo",
        paragraphs: [
          // Grille de Julien (30 dec. 2026) : les memes montants dans messages/*.json (pack_line_*) et chez Elena.
          // Rangs des quatre lignes de prix : TARIFS_EN_TABLEAU (tableau-honoraires.ts).
          "Toujours en option, quel que soit le mandat souscrit. Comprend tournage professionnel, drone si pertinent, post-production, masters HD pour réseaux et site.",
          "Appartement jusqu'à 150\u00a0m² : 750\u00a0€\u00a0HT +\u00a0TVA\u00a017\u00a0%.",
          "Appartement de plus de 150\u00a0m² : sur devis.",
          "Maison jusqu'à 350\u00a0m² : 1\u00a0250\u00a0€\u00a0HT +\u00a0TVA\u00a017\u00a0%.",
          "Maison de plus de 350\u00a0m² : sur devis.",
          "Mandats exclusif, semi-exclusif et simple : payable à la signature du mandat, puis entièrement déduit de nos honoraires à l'acte si la vente se fait.",
          "En mandat autonome, le Pack Vidéo est une option : même tarif, payable à la signature du mandat, et il n'est pas déduit des honoraires. Il est livré sans publication sur les réseaux de MAPA Property et sans publicité payante.",
        ],
      },
      {
        heading: "Estimation",
        paragraphs: [
          "Prix officiels de votre commune : envoyés gratuitement par e-mail, tout de suite.",
          "Avis de valeur personnalisé : gratuit, sous 24\u00a0heures (48\u00a0heures le week-end).",
          "Si vous envisagez de vendre : une visite d'estimation gratuite et sans engagement.",
          "Évaluation à un motif précis, sans projet de vente (succession, séparation, dossier bancaire) : mission spécifique avec un rapport écrit détaillé, selon les tarifs ci-dessous, sur facture. Si vous vendez ensuite avec MAPA Property, ce montant est entièrement déduit de nos honoraires de vente.",
          // Lu par Elena seulement : sur la page, ce paragraphe devient le bloc TarifsVisite.
          "Évaluation à un motif précis, sans projet de vente (succession, séparation, dossier bancaire), visite et rapport écrit détaillé : {tarif_appartement} pour un appartement jusqu'à 150\u00a0m²\u00a0; {tarif_maison} pour une maison jusqu'à 350\u00a0m²\u00a0; {tarif_grand} pour un bien plus grand ; sur devis pour un immeuble de rapport, un terrain, un commerce ou un bureau.",
        ],
      },
      {
        heading: "Modalités de facturation",
        paragraphs: [
          "Les honoraires sont dus à la signature de l'acte authentique, sauf disposition contraire écrite.",
          "L'honoraire est dû dès lors que l'intervention de MAPA Property a contribué directement ou indirectement à la conclusion de l'opération, y compris si l'acquéreur a été présenté par MAPA et que la vente se conclut postérieurement à la fin du mandat dans un délai de 24 mois (cf. CGV).",
        ],
      },
      {
        heading: "Frais à la charge de l'acquéreur",
        paragraphs: [
          "Frais d'enregistrement et de notaire : environ 6 % de droits d'enregistrement, 1 % de droit de transcription et environ 1 % d'honoraires de notaire, soit un total indicatif proche de 8 % au Luxembourg.",
          "Le Bëllegen Akt est un crédit d'impôt sur les droits d'enregistrement, porté à 45 000 € par acquéreur pour les actes signés depuis le 16 juillet 2026, sous réserve de la publication de la loi votée le 17\u00a0décembre\u00a02026, pour la résidence principale.",
        ],
      },
      {
        heading: "Frais à la charge du Mandant",
        paragraphs: [
          "Frais d'huissier en cas de procédure : à la charge du Mandant.",
          "Frais de déplacement à l'international au-delà de 200 km du siège : forfait kilométrique sur devis.",
        ],
      },
      {
        heading: "Disclaimer",
        paragraphs: [
          "Les présents honoraires sont indicatifs et susceptibles d'évolution. Les honoraires indiqués dans le mandat ou le devis signé s'appliquent. Pour l'évaluation à un motif précis, sans projet de vente, les tarifs de cette page s'appliquent.",
        ],
      },
    ],
    copyright: COPYRIGHT_FR,
  },
  en: {
    eyebrow: "Legal",
    title: "Fees",
    updatedAt: miseAJour("honoraires", "en", MODIFIE_LE),
    intro: [
      "MAPA Property fees are public, expressed excluding VAT (Luxembourg VAT at 17%). The fees stated in the signed mandate or quotation apply. For a valuation for a specific purpose, with no plan to sell, the prices on this page apply.",
    ],
    sections: [
      {
        heading: "Sale mandates",
        paragraphs: [
          "Exclusive: 3% (excl. VAT) of net seller price. Video Pack optional.",
          "Semi-Exclusive: 4%. Video Pack optional.",
          "Simple: 5%. Video Pack optional.",
          "Autonomous: 1% (excl. VAT) of net seller price (legal and notarial backup, à la carte assistance). Video Pack optional.",
        ],
      },
      {
        heading: "Search mandates, exclusive sourcing",
        paragraphs: [
          "Luxembourg: 3% to 5% (excl. VAT) of acquisition price.",
          "Europe (including France): 3% to 8% (excl. VAT) depending on complexity and country.",
          "International: on quote, to be defined at mandate signing.",
          "Coverage: Luxembourg, EU, outside EU (UAE, UK, Switzerland, Americas).",
          "In France, our fees are calculated on the total price. They are normally payable by the seller and are negotiable.",
        ],
      },
      {
        heading: "Search fee advance",
        paragraphs: [
          "In Luxembourg, the search is free, only with an exclusive search mandate: our commission is due at the notarial deed, if you buy. In Europe, an advance is requested when the mandate is signed. It is always deducted from our commission, paid at the notarial deed.",
          "Luxembourg: free search, no advance. Europe, up to and including 250\u00a0km from Luxembourg City: €1,500\u00a0excl.\u00a0VAT +\u00a0VAT\u00a017%. Rest of Europe, beyond 250 km: €5,000\u00a0excl.\u00a0VAT +\u00a0VAT\u00a017%. Outside Europe: by quotation.",
          "The 250\u00a0km are measured by road (GPS route), from the centre of Luxembourg City to the furthest locality of the search area, on the date of signature.",
          "From two months. The duration and the conditions for ending it are written in the mandate you sign. A search mandate only starts with a financing approval or proof of funds.",
          "In Luxembourg, if you end the mandate without a valid reason, a penalty of €1,500\u00a0excl.\u00a0VAT +\u00a0VAT\u00a017% is due. For a mandate signed at a distance or off business premises, it does not apply during the 14\u00a0days of the right of withdrawal.",
          "In Europe, the advance is refunded in two cases only: a fault by MAPA Property not corrected 15\u00a0days after formal notice, or no matching property offered during the first half of the mandate (1\u00a0month for a 2-month mandate, 1.5\u00a0months for 3\u00a0months, 3\u00a0months for 6\u00a0months, 6\u00a0months for 12\u00a0months).",
          "All our searches are recorded in a mission log: properties studied and offered, with the date and means, visits, exchanges. You can receive a copy on request.",
          "A refused loan and the failed sale of your current property are not valid reasons. The valid reasons for ending the mandate, on official proof checked by MAPA Property, are:",
        ],
        bullets: [
          "the death or serious illness of the client, their spouse or a child (medical certificate without diagnosis);",
          "loss of employment, other than resignation (dismissal letter or ADEM document);",
          "a job transfer (certificate from the employer);",
          "withdrawal of the financing approval by the bank (letter from the bank);",
          "divorce or separation;",
          "force majeure;",
          "a fault by MAPA Property not corrected 15\u00a0days after formal notice;",
          "no matching property offered during the first half of the mandate.",
        ],
      },
      {
        heading: "Rental & property management",
        paragraphs: [
          "Letting fees: one month's rent excluding VAT, inventory of fixtures included, split equally between the landlord and the tenant in accordance with the Luxembourg residential lease law (law of 23 July 2024).",
          "Property management: 5% excl.\u00a0VAT of the annual rent +\u00a0VAT\u00a017%, without rent collection: tenant move-ins and move-outs with all inventories of fixtures, and referral to contractors if works are needed. MAPA Property does not collect rents.",
          "Strict compliance with the Luxembourg 5% rent cap on invested capital per year.",
        ],
      },
      {
        heading: "Video Pack",
        paragraphs: [
          "Always optional, regardless of the mandate signed. Includes professional filming, drone footage where relevant, post-production, HD masters for social media and the site.",
          "Flat up to 150\u00a0m²: €750\u00a0excl.\u00a0VAT +\u00a0VAT\u00a017%.",
          "Flat over 150\u00a0m²: by quotation.",
          "House up to 350\u00a0m²: €1,250\u00a0excl.\u00a0VAT +\u00a0VAT\u00a017%.",
          "House over 350\u00a0m²: by quotation.",
          "Exclusive, semi-exclusive and simple mandates: payable when the mandate is signed, then fully deducted from our fees at the notarial deed if the sale goes through.",
          "With an autonomous mandate, the Video Pack is an option: same price, payable when the mandate is signed, and it is not deducted from the fees. It is delivered without publication on MAPA Property's social media and without paid advertising.",
        ],
      },
      {
        heading: "Valuation",
        paragraphs: [
          "Official prices for your municipality: sent free of charge by email, straight away.",
          "Personal valuation: free, within 24\u00a0hours (48\u00a0hours at weekends).",
          "If you are considering selling: a free, no-obligation valuation visit.",
          "Valuation for a specific purpose, with no plan to sell (inheritance, separation, bank file): a specific assignment with a detailed written report, at the prices below, on invoice. If you then sell with MAPA Property, this amount is fully deducted from our sale fees.",
          // Lu par Elena seulement : sur la page, ce paragraphe devient le bloc TarifsVisite.
          "Valuation for a specific purpose, with no plan to sell (inheritance, separation, bank file), visit and detailed written report: {tarif_appartement} for a flat up to 150\u00a0m²; {tarif_maison} for a house up to 350\u00a0m²; {tarif_grand} for a larger property; on quotation for a rental building, land, a shop or an office.",
        ],
      },
      {
        heading: "Billing",
        paragraphs: [
          "Fees due upon notarial deed signature.",
          "Fees are due if MAPA's intervention contributed directly or indirectly to the operation, including if the buyer was introduced by MAPA and the sale closes within 24 months after the mandate ends.",
        ],
      },
      {
        heading: "Costs payable by the buyer",
        paragraphs: [
          "Registration and notary fees: approximately 6% registration duty, 1% transcription duty and approximately 1% notary fees, for an indicative total close to 8% in Luxembourg.",
          "The Bëllegen Akt is a tax credit on registration duty, raised to €45,000 per buyer for deeds signed since 16 July 2026, subject to publication of the law passed on 17\u00a0December\u00a02026, for the primary residence.",
        ],
      },
      {
        heading: "Costs payable by the Mandant",
        paragraphs: [
          "Bailiff fees if proceedings.",
          "International travel beyond 200 km from HQ: per-quote.",
        ],
      },
      {
        heading: "Disclaimer",
        paragraphs: [
          "Indicative fees, subject to evolution. The fees stated in the signed mandate or quotation apply. For a valuation for a specific purpose, with no plan to sell, the prices on this page apply.",
        ],
      },
    ],
    copyright: COPYRIGHT_EN,
  },
  de: {
    eyebrow: "Rechtliches",
    title: "Honorare",
    updatedAt: miseAJour("honoraires", "de", MODIFIE_LE),
    intro: [
      "Die Honorare von MAPA Property sind öffentlich, in zzgl. MwSt. ausgewiesen (Luxemburger MwSt. 17 %). Es gelten die Honorare, die im unterzeichneten Mandat oder Angebot stehen. Bei der Bewertung für einen bestimmten Zweck, ohne Verkaufsabsicht, gelten die Preise dieser Seite.",
    ],
    sections: [
      {
        heading: "Verkaufsmandate",
        paragraphs: [
          "Exklusiv: 3 % zzgl. MwSt. des Nettoverkäuferpreises. Videopaket optional.",
          "Halb-Exklusiv: 4 %. Videopaket optional.",
          "Einfach: 5 %. Videopaket optional.",
          "Autonom: 1 % zzgl. MwSt. (juristische und notarielle Rückendeckung, punktuelle Unterstützung). Videopaket optional.",
        ],
      },
      {
        heading: "Suchmandate, exklusives Sourcing",
        paragraphs: [
          "Luxemburg: 3 % bis 5 % zzgl. MwSt. des Kaufpreises.",
          "Europa (einschließlich Frankreich): 3 % bis 8 % zzgl. MwSt. je nach Komplexität und Land.",
          "International: nach Angebot, zum Zeitpunkt der Mandatsunterzeichnung festgelegt.",
          "Abdeckung: Luxemburg, EU, außerhalb EU (VAE, UK, Schweiz, Amerika).",
          "In Frankreich werden unsere Honorare auf den Gesamtpreis berechnet. Sie gehen normalerweise zu Lasten des Verkäufers und sind verhandelbar.",
        ],
      },
      {
        heading: "Vorschuss auf Suchkosten",
        paragraphs: [
          "In Luxemburg ist die Suche kostenlos, nur mit einem exklusiven Suchmandat: Unsere Provision ist bei der notariellen Urkunde fällig, wenn Sie kaufen. In Europa wird bei Unterzeichnung des Mandats ein Vorschuss verlangt. Er wird immer von unserer Provision abgezogen, die bei der notariellen Urkunde bezahlt wird.",
          "Luxemburg: kostenlose Suche, ohne Vorschuss. Europa, bis einschließlich 250\u00a0km von Luxemburg-Stadt: 1\u00a0500 €\u00a0netto +\u00a0MwSt.\u00a017\u00a0%. Übriges Europa, über 250 km: 5\u00a0000 €\u00a0netto +\u00a0MwSt.\u00a017\u00a0%. Außerhalb Europas: auf Angebot.",
          "Die 250\u00a0km werden über die Straße gemessen (GPS-Route), vom Zentrum von Luxemburg-Stadt bis zur entferntesten Ortschaft des Suchgebiets, am Tag der Unterzeichnung.",
          "Ab zwei Monaten. Die Dauer und die Bedingungen für das Ende stehen im Mandat, das Sie unterzeichnen. Ein Suchmandat beginnt nur mit einer Finanzierungszusage oder einem Kapitalnachweis.",
          "In Luxemburg wird eine Vertragsstrafe von 1\u00a0500\u00a0€\u00a0netto +\u00a0MwSt.\u00a017\u00a0% fällig, wenn Sie das Mandat ohne triftigen Grund beenden. Bei einem im Fernabsatz oder außerhalb von Geschäftsräumen unterzeichneten Mandat gilt sie nicht während der 14\u00a0Tage des Widerrufsrechts.",
          "In Europa wird der Vorschuss nur in zwei Fällen zurückgezahlt: bei einem Fehler von MAPA Property, der 15\u00a0Tage nach einer Mahnung nicht behoben ist, oder wenn in der ersten Hälfte des Mandats kein passendes Objekt vorgeschlagen wurde (1\u00a0Monat bei einem Mandat von 2\u00a0Monaten, 1,5\u00a0Monate bei 3\u00a0Monaten, 3\u00a0Monate bei 6\u00a0Monaten, 6\u00a0Monate bei 12\u00a0Monaten).",
          "Alle unsere Suchen werden in einem Auftragsprotokoll festgehalten: geprüfte und vorgeschlagene Objekte mit Datum und Übermittlungsweg, Besichtigungen, Austausch. Auf Anfrage erhalten Sie eine Kopie.",
          "Eine Kreditablehnung und der gescheiterte Verkauf Ihrer jetzigen Immobilie sind keine triftigen Gründe. Triftige Gründe für das Ende des Mandats, mit amtlichem Nachweis und Prüfung durch MAPA Property, sind:",
        ],
        bullets: [
          "Tod oder schwere Krankheit des Kunden, des Ehepartners oder eines Kindes (ärztliches Attest ohne Diagnose);",
          "Verlust des Arbeitsplatzes, außer bei eigener Kündigung (Kündigungsschreiben oder Dokument der ADEM);",
          "berufliche Versetzung (Bescheinigung des Arbeitgebers);",
          "Rücknahme der Finanzierungszusage durch die Bank (Schreiben der Bank);",
          "Scheidung oder Trennung;",
          "höhere Gewalt;",
          "ein Fehler von MAPA Property, der 15\u00a0Tage nach einer Mahnung nicht behoben ist;",
          "kein passendes Objekt in der ersten Hälfte des Mandats vorgeschlagen.",
        ],
      },
      {
        heading: "Vermietung & Verwaltung",
        paragraphs: [
          "Vermietungshonorar: eine Monatsmiete zzgl. MwSt., Wohnungsübergabeprotokoll inbegriffen, je zur Hälfte zwischen Vermieter und Mieter geteilt gemäß dem luxemburgischen Gesetz über den Wohnungsmietvertrag (Gesetz vom 23. Juli 2024).",
          "Hausverwaltung: 5\u00a0% netto der Jahresmiete +\u00a0MwSt.\u00a017\u00a0%, ohne Mietinkasso: Ein- und Auszüge der Mieter mit allen Übergabeprotokollen sowie Vermittlung von Handwerksbetrieben, falls Arbeiten nötig sind. MAPA Property zieht keine Mieten ein.",
          // Tarif d'avant le 29 dec. 2026 : 6 % bis 8 % du loyer du mois.
          "Strikte Einhaltung der Luxemburger 5 %-Mietobergrenze auf investiertes Kapital pro Jahr.",
        ],
      },
      {
        heading: "Videopaket",
        paragraphs: [
          "Immer optional, unabhängig vom unterzeichneten Mandat. Umfasst professionellen Dreh, Drohnenaufnahmen falls relevant, Postproduktion, HD-Master für soziale Netzwerke und die Website.",
          "Wohnung bis 150\u00a0m²: 750\u00a0€\u00a0netto +\u00a0MwSt.\u00a017\u00a0%.",
          "Wohnung über 150\u00a0m²: auf Angebot.",
          "Haus bis 350\u00a0m²: 1\u00a0250\u00a0€\u00a0netto +\u00a0MwSt.\u00a017\u00a0%.",
          "Haus über 350\u00a0m²: auf Angebot.",
          "Exklusives, halb-exklusives und einfaches Mandat: zahlbar bei Unterzeichnung des Mandats, danach vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt.",
          "Bei einem autonomen Mandat ist das Videopaket eine Option: gleicher Preis, zahlbar bei Unterzeichnung des Mandats, und es wird nicht vom Honorar abgezogen. Es wird ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung geliefert.",
        ],
      },
      {
        heading: "Bewertung",
        paragraphs: [
          "Amtliche Preise Ihrer Gemeinde: kostenlos und sofort per E-Mail.",
          "Persönliche Werteinschätzung: kostenlos, innerhalb von 24\u00a0Stunden (48\u00a0Stunden am Wochenende).",
          "Wenn Sie einen Verkauf in Betracht ziehen: ein kostenloser und unverbindlicher Bewertungsbesuch.",
          "Bewertung für einen bestimmten Zweck, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen): besonderer Auftrag mit ausführlichem schriftlichem Bericht, zu den unten stehenden Preisen, auf Rechnung. Wenn Sie danach mit MAPA Property verkaufen, wird dieser Betrag vollständig von unserem Verkaufshonorar abgezogen.",
          // Lu par Elena seulement : sur la page, ce paragraphe devient le bloc TarifsVisite.
          "Bewertung für einen bestimmten Zweck, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen), Besichtigung und ausführlicher schriftlicher Bericht: {tarif_appartement} für eine Wohnung bis 150\u00a0m²; {tarif_maison} für ein Haus bis 350\u00a0m²; {tarif_grand} für eine größere Immobilie; auf Angebot für ein Mietshaus, ein Grundstück, einen Laden oder ein Büro.",
        ],
      },
      {
        heading: "Abrechnung",
        paragraphs: [
          "Honorar fällig bei Unterzeichnung der notariellen Urkunde.",
          "Honorar geschuldet, wenn MAPAs Eingriff direkt oder indirekt zum Geschäft beigetragen hat, einschließlich bei Verkauf an einen von MAPA vermittelten Käufer innerhalb von 24 Monaten nach Mandatsende.",
        ],
      },
      {
        heading: "Kosten zu Lasten des Käufers",
        paragraphs: [
          "Eintragungs- und Notarkosten: etwa 6 % Eintragungsgebühr, 1 % Übertragungsgebühr und etwa 1 % Notarhonorar, insgesamt indikativ nahe 8 % in Luxemburg.",
          "Der Bëllegen Akt ist eine Steuergutschrift auf die Eintragungsgebühr, angehoben auf 45 000 € pro Käufer für Urkunden, die seit dem 16. Juli 2026 unterzeichnet wurden, vorbehaltlich der Veröffentlichung des am 17.\u00a0Dezember\u00a02026 verabschiedeten Gesetzes, für den Hauptwohnsitz.",
        ],
      },
      {
        heading: "Kosten zu Lasten des Mandanten",
        paragraphs: [
          "Gerichtsvollzieherkosten bei Verfahren.",
          "Internationale Reisen über 200 km vom Sitz: auf Angebot.",
        ],
      },
      {
        heading: "Hinweis",
        paragraphs: [
          "Indikative Honorare, Änderungen vorbehalten. Es gelten die Honorare, die im unterzeichneten Mandat oder Angebot stehen. Bei der Bewertung für einen bestimmten Zweck, ohne Verkaufsabsicht, gelten die Preise dieser Seite.",
        ],
      },
    ],
    copyright: COPYRIGHT_DE,
  },
};
