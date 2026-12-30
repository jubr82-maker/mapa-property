import type { LegalContent } from "./types";
import { anneeCopyright } from "./annee-copyright";
import { miseAJour } from "./date-mise-a-jour";
import { clauseProtectionDonnees } from "./protection-donnees";

/** Date affichee si git n'est pas disponible au build : a changer avec le texte. */
const MODIFIE_LE = "2026-12-30";

const COPYRIGHT_FR =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. Tous droits réservés. Toute reproduction interdite.`;
const COPYRIGHT_EN =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. All rights reserved. Reproduction prohibited.`;
const COPYRIGHT_DE =
  `© ${anneeCopyright()} MAPA Synergy Sàrl, MAPA Property. Alle Rechte vorbehalten. Vervielfältigung untersagt.`;

export const cgu: Record<"fr" | "en" | "de", LegalContent> = {
  fr: {
    eyebrow: "Légal",
    title: "Conditions Générales d'Utilisation",
    updatedAt: miseAJour("cgu", "fr", MODIFIE_LE),
    intro: [
      "Les présentes Conditions Générales d'Utilisation (CGU) régissent l'accès et l'utilisation du site mapaproperty.lu, édité par MAPA Synergy Sàrl (« MAPA Property »).",
      "L'accès au site implique l'acceptation pleine et entière des présentes CGU.",
    ],
    sections: [
      {
        heading: "1. Objet du site",
        paragraphs: [
          "Le site mapaproperty.lu présente les services de MAPA Property : agence immobilière luxembourgeoise et broker (courtier) international, vente, location, off-market, mandats, estimation, simulateurs, contenus éditoriaux.",
          "Les informations affichées sont fournies à titre informatif et ne constituent pas une offre contractuelle. Toute transaction nécessite la signature d'un mandat distinct.",
        ],
      },
      {
        heading: "2. Accès au site",
        paragraphs: [
          "L'accès est libre et gratuit. Certaines fonctionnalités (formulaires, off-market) requièrent la transmission de données personnelles (cf. Politique RGPD).",
          "MAPA Property se réserve le droit de modifier, suspendre ou interrompre tout ou partie du site à tout moment.",
        ],
      },
      {
        heading: "3. Propriété intellectuelle",
        paragraphs: [
          "Le code source du présent site, ainsi que sa structure, son design, ses contenus textuels et iconographiques, photographies, vidéos, descriptifs de biens, sont la propriété exclusive de MAPA Synergy Sàrl ou de ses partenaires sous licence.",
          "Toute reproduction, représentation, modification ou exploitation, totale ou partielle, par quelque procédé que ce soit, est strictement interdite sans autorisation écrite préalable de MAPA Synergy Sàrl.",
        ],
      },
      {
        heading: "4. Anti-scraping et protection des bases de données",
        paragraphs: [
          "Toute extraction automatisée des données du site, notamment des descriptifs de biens, photographies, prix, est strictement interdite et constitue une violation du droit sui generis du producteur de bases de données (loi du 18 avril 2001) et une atteinte aux systèmes de traitement automatisé de données (article 509-1 du Code pénal luxembourgeois).",
          "Toute infraction fera l'objet de poursuites civiles et pénales.",
          "L'utilisation d'outils automatisés (scrapers, bots, crawlers tiers) sans autorisation écrite est expressément interdite et entraînera le blocage immédiat ainsi que des poursuites.",
        ],
      },
      {
        heading: "5. Logging technique",
        paragraphs: [
          "Tout accès au site fait l'objet d'un enregistrement technique (IP anonymisée, timestamp, pages consultées, user-agent). Ces données sont conservées 13 mois à des fins de sécurité, prévention des abus et conformité légale.",
          "Le détail du traitement et les bases légales sont précisés dans la Politique RGPD.",
        ],
      },
      {
        heading: "6. Liens externes",
        paragraphs: [
          "Le site peut contenir des liens vers des sites tiers (portails immobiliers, sources institutionnelles, partenaires). MAPA Property n'exerce aucun contrôle sur ces sites et décline toute responsabilité quant à leur contenu.",
        ],
      },
      {
        heading: "7. Comportement de l'utilisateur",
        paragraphs: [
          "L'utilisateur s'engage à ne pas perturber le fonctionnement du site, à ne pas tenter d'y introduire de contenu malveillant, à ne pas porter atteinte aux droits de tiers, et à respecter la législation en vigueur.",
          "Tout comportement contraire pourra entraîner des sanctions, le blocage de l'accès et des poursuites.",
        ],
      },
      {
        heading: "8. Cookies",
        paragraphs: [
          "Le site utilise un nombre minimal de cookies techniques nécessaires à son fonctionnement (préférence de langue, mode jour/nuit, panier off-market, mesure d'audience anonyme).",
          "Les détails sont précisés dans la Politique RGPD (section Cookies) et via la bannière de consentement accessible sur le site.",
        ],
      },
      {
        heading: "9. Limitation de responsabilité",
        paragraphs: [
          "MAPA Property s'efforce d'assurer l'exactitude et l'actualité des informations diffusées. Cependant, aucune garantie n'est donnée quant à leur exhaustivité, leur précision ou leur disponibilité permanente.",
          "MAPA Property décline toute responsabilité pour les dommages directs ou indirects résultant de l'usage du site, notamment en cas d'indisponibilité, d'erreur d'affichage des prix ou descriptifs, ou de perte de données.",
        ],
      },
      {
        heading: "10. Modification des CGU",
        paragraphs: [
          "MAPA Property se réserve le droit de modifier les présentes CGU à tout moment. La version en vigueur est celle accessible sur le site à la date d'utilisation. Une modification substantielle fera l'objet d'une notification visible.",
        ],
      },
      {
        heading: "11. Nature des informations et limitation de responsabilité",
        paragraphs: [
          "Les estimations, simulations, analyses de marché et données présentées sur ce site sont fournies à titre informatif et indicatif. Elles s'appuient sur des sources publiques (STATEC, Observatoire de l'Habitat, ABBL, Banque centrale du Luxembourg) et sur les algorithmes propriétaires de MAPA Property.",
          "MAPA Property décline toute responsabilité quant à l'usage qui pourrait être fait de ces informations, aux décisions prises sur leur base, ou aux écarts éventuels avec la réalité du marché ou la situation individuelle de l'utilisateur.",
          "Ces données ne constituent pas un conseil financier, fiscal, juridique ou notarial. Pour toute opération concrète, consultez les professionnels compétents : notaire (acte authentique, succession, régime matrimonial), banque ou courtier en crédit agréé (financement), conseil fiscal (imposition, plus-values), avocat (conseil juridique).",
        ],
      },
      {
        heading: "12. Droit applicable et juridiction",
        paragraphs: [
          "Les présentes CGU sont régies par le droit luxembourgeois. Tout litige relatif à leur interprétation ou exécution relèvera de la compétence exclusive des tribunaux de Luxembourg-Ville, sauf disposition impérative contraire en faveur du consommateur.",
        ],
      },
      ...clauseProtectionDonnees("fr", 13),
    ],
    copyright: COPYRIGHT_FR,
  },
  en: {
    eyebrow: "Legal",
    title: "Terms of Use",
    updatedAt: miseAJour("cgu", "en", MODIFIE_LE),
    intro: [
      "The French version of these Terms of Use is the legally binding version. The English version is provided for information only.",
      "These Terms govern access to and use of mapaproperty.lu, published by MAPA Synergy Sàrl (\"MAPA Property\").",
    ],
    sections: [
      {
        heading: "1. Purpose",
        paragraphs: [
          "The site presents MAPA Property's services. Information is informational only and does not constitute a contractual offer. Transactions require a separate signed mandate.",
        ],
      },
      {
        heading: "2. Access",
        paragraphs: [
          "Access is free. Some features require personal data submission (see Privacy Policy).",
          "MAPA Property reserves the right to modify, suspend or interrupt the site at any time.",
        ],
      },
      {
        heading: "3. Intellectual property",
        paragraphs: [
          "The site, its source code, design, content, photos, videos and listing descriptions are the exclusive property of MAPA Synergy Sàrl. Reproduction prohibited without prior written consent.",
        ],
      },
      {
        heading: "4. Anti-scraping",
        paragraphs: [
          "Automated extraction of site data is strictly prohibited under Luxembourg database protection law (April 18, 2001) and Article 509-1 of the Luxembourg Criminal Code. Civil and criminal proceedings will follow.",
        ],
      },
      {
        heading: "5. Technical logging",
        paragraphs: [
          "Each visit is logged technically (anonymised IP, timestamp, pages, user-agent) and retained for 13 months for security, abuse prevention and legal compliance.",
        ],
      },
      {
        heading: "6. External links",
        paragraphs: [
          "MAPA Property is not liable for content on third-party sites linked from this site.",
        ],
      },
      {
        heading: "7. User conduct",
        paragraphs: [
          "Users must not disrupt the site, introduce malicious content, infringe third-party rights or violate applicable law. Breaches lead to access blocking and legal action.",
        ],
      },
      {
        heading: "8. Cookies",
        paragraphs: [
          "Minimal technical cookies (language, theme, off-market basket, anonymous analytics). See Privacy Policy.",
        ],
      },
      {
        heading: "9. Liability",
        paragraphs: [
          "MAPA Property strives for accurate and up-to-date information but offers no warranty of completeness or availability. Liability is excluded for direct or indirect damages.",
        ],
      },
      {
        heading: "10. Amendments",
        paragraphs: [
          "MAPA Property may amend these Terms at any time. Substantive changes will be visibly notified.",
        ],
      },
      {
        heading: "11. Nature of information and limitation of liability",
        paragraphs: [
          "The estimates, simulations, market analyses and data presented on this site are provided for informational and indicative purposes. They rely on public sources (STATEC, Observatoire de l'Habitat, ABBL, Central Bank of Luxembourg) and on MAPA Property's proprietary algorithms.",
          "MAPA Property accepts no liability for any use that may be made of this information, for decisions taken on its basis, or for any discrepancies with market reality or the user's individual situation.",
          "This data does not constitute financial, tax, legal or notarial advice. For any concrete transaction, consult the relevant professionals: notary (authentic deed, inheritance, matrimonial regime), bank or licensed credit broker (financing), tax adviser (taxation, capital gains), lawyer (legal advice).",
        ],
      },
      {
        heading: "12. Law and jurisdiction",
        paragraphs: [
          "Luxembourg law applies. Exclusive jurisdiction: courts of Luxembourg-City, subject to mandatory consumer-protection rules.",
        ],
      },
      ...clauseProtectionDonnees("en", 13),
    ],
    copyright: COPYRIGHT_EN,
  },
  de: {
    eyebrow: "Rechtliches",
    title: "Nutzungsbedingungen",
    updatedAt: miseAJour("cgu", "de", MODIFIE_LE),
    intro: [
      "Die französische Fassung dieser Nutzungsbedingungen ist rechtsverbindlich. Die deutsche Fassung dient nur zur Information.",
      "Diese Bedingungen regeln den Zugriff auf und die Nutzung von mapaproperty.lu, herausgegeben von MAPA Synergy Sàrl („MAPA Property\").",
      "Der Zugriff auf die Website setzt die vollständige und uneingeschränkte Annahme dieser Nutzungsbedingungen voraus.",
    ],
    sections: [
      {
        heading: "1. Zweck der Website",
        paragraphs: [
          "Die Website mapaproperty.lu stellt die Leistungen von MAPA Property vor: luxemburgische Immobilienagentur und internationaler Broker, Verkauf, Vermietung, Off-Market, Mandate, Bewertung, Simulatoren, redaktionelle Inhalte.",
          "Die angezeigten Informationen dienen ausschließlich zur Information und stellen kein vertragliches Angebot dar. Jede Transaktion erfordert die Unterzeichnung eines gesonderten Mandats.",
        ],
      },
      {
        heading: "2. Zugang zur Website",
        paragraphs: [
          "Der Zugang ist frei und kostenlos. Einige Funktionen (Formulare, Off-Market) erfordern die Übermittlung personenbezogener Daten (siehe Datenschutzerklärung).",
          "MAPA Property behält sich das Recht vor, die Website jederzeit ganz oder teilweise zu ändern, auszusetzen oder einzustellen.",
        ],
      },
      {
        heading: "3. Geistiges Eigentum",
        paragraphs: [
          "Der Quellcode dieser Website sowie ihre Struktur, ihr Design, ihre Text- und Bildinhalte, Fotografien, Videos und Objektbeschreibungen sind ausschließliches Eigentum von MAPA Synergy Sàrl oder ihrer lizenzierten Partner.",
          "Jede Vervielfältigung, Darstellung, Änderung oder Verwertung, ganz oder teilweise, gleich mit welchem Verfahren, ist ohne vorherige schriftliche Genehmigung von MAPA Synergy Sàrl strikt untersagt.",
        ],
      },
      {
        heading: "4. Anti-Scraping und Schutz der Datenbanken",
        paragraphs: [
          "Jede automatisierte Extraktion von Daten der Website, insbesondere Objektbeschreibungen, Fotografien und Preise, ist strikt untersagt und stellt eine Verletzung des Schutzrechts sui generis des Datenbankherstellers (Gesetz vom 18. April 2001) sowie einen Angriff auf automatisierte Datenverarbeitungssysteme dar (Artikel 509-1 des luxemburgischen Strafgesetzbuches).",
          "Jeder Verstoß wird zivil- und strafrechtlich verfolgt.",
          "Die Nutzung automatisierter Werkzeuge (Scraper, Bots, Crawler Dritter) ohne schriftliche Genehmigung ist ausdrücklich untersagt und führt zur sofortigen Sperrung sowie zu rechtlichen Schritten.",
        ],
      },
      {
        heading: "5. Technisches Logging",
        paragraphs: [
          "Jeder Zugriff auf die Website wird technisch protokolliert (anonymisierte IP-Adresse, Zeitstempel, aufgerufene Seiten, User-Agent). Diese Daten werden 13 Monate lang zu Sicherheitszwecken, zur Missbrauchsprävention und zur Einhaltung gesetzlicher Vorgaben aufbewahrt.",
          "Die Einzelheiten der Verarbeitung und die Rechtsgrundlagen sind in der Datenschutzerklärung festgelegt.",
        ],
      },
      {
        heading: "6. Externe Links",
        paragraphs: [
          "Die Website kann Links zu Websites Dritter enthalten (Immobilienportale, institutionelle Quellen, Partner). MAPA Property übt keinerlei Kontrolle über diese Websites aus und lehnt jede Verantwortung für deren Inhalt ab.",
        ],
      },
      {
        heading: "7. Verhalten des Nutzers",
        paragraphs: [
          "Der Nutzer verpflichtet sich, den Betrieb der Website nicht zu stören, nicht zu versuchen, schädliche Inhalte einzubringen, keine Rechte Dritter zu verletzen und die geltenden Rechtsvorschriften einzuhalten.",
          "Jedes zuwiderlaufende Verhalten kann Sanktionen, die Sperrung des Zugangs und rechtliche Schritte zur Folge haben.",
        ],
      },
      {
        heading: "8. Cookies",
        paragraphs: [
          "Die Website verwendet eine minimale Anzahl technischer Cookies, die für ihren Betrieb erforderlich sind (Sprachpräferenz, Hell/Dunkel-Modus, Off-Market-Merkliste, anonyme Reichweitenmessung).",
          "Die Einzelheiten sind in der Datenschutzerklärung (Abschnitt Cookies) sowie über das auf der Website verfügbare Einwilligungsbanner festgelegt.",
        ],
      },
      {
        heading: "9. Haftungsbeschränkung",
        paragraphs: [
          "MAPA Property bemüht sich um die Richtigkeit und Aktualität der veröffentlichten Informationen. Es wird jedoch keine Gewähr für deren Vollständigkeit, Genauigkeit oder ständige Verfügbarkeit übernommen.",
          "MAPA Property lehnt jede Haftung für direkte oder indirekte Schäden ab, die sich aus der Nutzung der Website ergeben, insbesondere bei Nichtverfügbarkeit, Anzeigefehlern bei Preisen oder Beschreibungen oder Datenverlust.",
        ],
      },
      {
        heading: "10. Änderung der Nutzungsbedingungen",
        paragraphs: [
          "MAPA Property behält sich das Recht vor, diese Nutzungsbedingungen jederzeit zu ändern. Maßgeblich ist die zum Zeitpunkt der Nutzung auf der Website verfügbare Fassung. Eine wesentliche Änderung wird durch einen sichtbaren Hinweis mitgeteilt.",
        ],
      },
      {
        heading: "11. Art der Informationen und Haftungsbeschränkung",
        paragraphs: [
          "Die auf dieser Website dargestellten Schätzungen, Simulationen, Marktanalysen und Daten dienen Informations- und Richtzwecken. Sie stützen sich auf öffentliche Quellen (STATEC, Observatoire de l'Habitat, ABBL, Zentralbank Luxemburg) und auf die proprietären Algorithmen von MAPA Property.",
          "MAPA Property übernimmt keine Haftung für die Verwendung dieser Informationen, für auf ihrer Grundlage getroffene Entscheidungen oder für etwaige Abweichungen von der Marktrealität oder der individuellen Situation des Nutzers.",
          "Diese Daten stellen keine finanzielle, steuerliche, rechtliche oder notarielle Beratung dar. Für jede konkrete Transaktion konsultieren Sie die zuständigen Fachleute: Notar (notarielle Urkunde, Erbschaft, Güterstand), Bank oder zugelassener Kreditvermittler (Finanzierung), Steuerberater (Besteuerung, Veräußerungsgewinne), Anwalt (Rechtsberatung).",
        ],
      },
      {
        heading: "12. Anwendbares Recht und Gerichtsstand",
        paragraphs: [
          "Diese Nutzungsbedingungen unterliegen luxemburgischem Recht. Jeder Streit über ihre Auslegung oder Erfüllung fällt in die ausschließliche Zuständigkeit der Gerichte der Stadt Luxemburg, vorbehaltlich zwingender gegenteiliger Bestimmungen zugunsten des Verbrauchers.",
        ],
      },
      ...clauseProtectionDonnees("de", 13),
    ],
    copyright: COPYRIGHT_DE,
  },
};
