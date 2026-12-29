// Clause « Protection de vos donnees » (29 dec. 2026), commune a la politique
// de confidentialite, aux CGU et aux CGV : un seul texte par langue.
// Elle decrit ce que fait REELLEMENT le code (docs/nuit-2026-12-29/inventaire-ia.md) :
// tout nouvel envoi vers une IA (lib/ia/passerelle.ts, FONCTIONS_IA) doit etre
// ajoute ici. Texte a faire relire par un juriste.
import type { LegalSection } from "@/components/legal/LegalLayout";

type Langue = "fr" | "en" | "de";

const CLAUSE: Record<Langue, LegalSection[]> = {
  fr: [
    {
      heading: "Protection de vos données",
      paragraphs: [
        "La protection de vos données personnelles est notre priorité absolue. Notre site et notre base de données sont hébergés en Europe. Vos données sont chiffrées, ne sont jamais vendues, et nous avons mis en place des protections techniques pour qu'elles ne soient ni transmises à une intelligence artificielle, ni communiquées à des tiers non autorisés.",
        "Comme tout système informatique, aucun dispositif ne peut garantir une sécurité absolue, et nous ne pouvons pas exclure totalement le risque d'un incident. Si cela devait arriver, ce ne serait jamais volontaire de notre part. Nous vous en informerions dans les délais prévus par le Règlement général sur la protection des données (RGPD) et prendrions immédiatement toutes les mesures nécessaires.",
      ],
    },
    {
      heading: "Ce que nous transmettons à l'intelligence artificielle",
      paragraphs: [
        "Nous utilisons l'intelligence artificielle d'Anthropic (Claude) pour quelques usages précis. Voici exactement ce qui lui est transmis :",
      ],
      bullets: [
        "les questions posées à notre assistante Eléna et les derniers messages de la conversation, une fois vérifiés automatiquement, avec des textes déjà publiés sur notre site : si une question contient des coordonnées, elle n'est pas transmise ;",
        "les phrases écrites dans la recherche en texte libre, vérifiées de la même façon, seulement lorsque notre site ne les a pas comprises ;",
        "les textes de nos annonces (description du bien, caractéristiques, prix), pour les lire et les traduire en anglais et en allemand ; ces textes sont vérifiés avant l'envoi pour ne contenir aucune donnée personnelle.",
      ],
    },
    {
      heading: "Ce que nous ne transmettons jamais volontairement à une intelligence artificielle",
      paragraphs: [
        "Nous ne transmettons jamais volontairement vos nom et prénom, téléphone, e-mail, adresse, date et lieu de naissance, pièces d'identité, documents de vérification (KYC), documents bancaires ou de financement, ni le contenu de vos échanges privés avec nous. Si vous écrivez une de ces informations à Eléna ou dans la recherche, un filtre automatique bloque le message ou masque l'information. Aucun filtre n'étant infaillible, nous vous invitons à ne pas y écrire de données personnelles.",
        "Chaque demande envoyée à l'intelligence artificielle est déclenchée manuellement par nous, sauf les réponses d'Eléna et la recherche en texte libre, qui répondent à votre propre demande.",
      ],
    },
  ],
  en: [
    {
      heading: "Protection of your data",
      paragraphs: [
        "Protecting your personal data is our absolute priority. Our website and our database are hosted in Europe. Your data is encrypted and never sold, and we have put technical safeguards in place so that it is neither passed on to an artificial intelligence nor disclosed to unauthorised third parties.",
        "As with any computer system, no safeguard can guarantee absolute security, and we cannot entirely rule out the risk of an incident. Should one occur, it would never be intentional on our part. We would inform you within the time limits set by the General Data Protection Regulation (GDPR) and would immediately take all necessary measures.",
      ],
    },
    {
      heading: "What we pass on to artificial intelligence",
      paragraphs: [
        "We use Anthropic's artificial intelligence (Claude) for a few specific purposes. Here is exactly what is passed on to it:",
      ],
      bullets: [
        "the questions put to our assistant Eléna and the latest messages of the conversation, once checked automatically, together with texts already published on our website: if a question contains contact details, it is not passed on;",
        "the sentences typed in the free text search, checked in the same way, only when our website has not understood them;",
        "the texts of our listings (description of the property, features, price), to read them and translate them into English and German; these texts are checked before sending so that they contain no personal data.",
      ],
    },
    {
      heading: "What we never knowingly pass on to an artificial intelligence",
      paragraphs: [
        "We never knowingly pass on your first and last name, telephone number, e-mail, address, date and place of birth, identity documents, verification documents (KYC), bank or financing documents, or the content of your private exchanges with us. If you write any of this information to Eléna or in the search, an automatic filter blocks the message or masks the information. As no filter is infallible, please do not enter personal data there.",
        "Every request sent to the artificial intelligence is triggered manually by us, except for Eléna's answers and the free text search, which respond to your own request.",
      ],
    },
  ],
  de: [
    {
      heading: "Schutz Ihrer Daten",
      paragraphs: [
        "Der Schutz Ihrer personenbezogenen Daten hat für uns oberste Priorität. Unsere Website und unsere Datenbank werden in Europa gehostet. Ihre Daten sind verschlüsselt und werden niemals verkauft. Wir haben technische Schutzmaßnahmen eingerichtet, damit sie weder an eine künstliche Intelligenz übermittelt noch an unbefugte Dritte weitergegeben werden.",
        "Wie bei jedem Computersystem kann keine Vorkehrung absolute Sicherheit garantieren, und wir können das Risiko eines Vorfalls nicht völlig ausschließen. Sollte es dazu kommen, geschähe dies niemals absichtlich. Wir würden Sie innerhalb der in der Datenschutz-Grundverordnung (DSGVO) vorgesehenen Fristen informieren und sofort alle notwendigen Maßnahmen ergreifen.",
      ],
    },
    {
      heading: "Was wir an die künstliche Intelligenz übermitteln",
      paragraphs: [
        "Wir nutzen die künstliche Intelligenz von Anthropic (Claude) für einige genau bestimmte Zwecke. Folgendes wird ihr übermittelt:",
      ],
      bullets: [
        "die Fragen an unsere Assistentin Eléna und die letzten Nachrichten des Gesprächs, nach automatischer Prüfung, zusammen mit bereits auf unserer Website veröffentlichten Texten: Enthält eine Frage Kontaktdaten, wird sie nicht übermittelt;",
        "die in der Freitextsuche eingegebenen Sätze, auf dieselbe Weise geprüft, nur wenn unsere Website sie nicht verstanden hat;",
        "die Texte unserer Anzeigen (Beschreibung der Immobilie, Merkmale, Preis), um sie zu lesen und ins Englische und Deutsche zu übersetzen; diese Texte werden vor der Übermittlung geprüft, damit sie keine personenbezogenen Daten enthalten.",
      ],
    },
    {
      heading: "Was wir niemals wissentlich an eine künstliche Intelligenz übermitteln",
      paragraphs: [
        "Wir übermitteln niemals wissentlich Ihren Vor- und Nachnamen, Ihre Telefonnummer, E-Mail-Adresse, Anschrift, Ihr Geburtsdatum und Ihren Geburtsort, Ausweisdokumente, Prüfunterlagen (KYC), Bank- oder Finanzierungsunterlagen sowie den Inhalt Ihres privaten Austauschs mit uns. Wenn Sie eine dieser Angaben an Eléna oder in die Suche schreiben, blockiert ein automatischer Filter die Nachricht oder maskiert die Angabe. Da kein Filter unfehlbar ist, bitten wir Sie, dort keine personenbezogenen Daten einzugeben.",
        "Jede Anfrage an die künstliche Intelligenz wird von uns manuell ausgelöst, mit Ausnahme der Antworten von Eléna und der Freitextsuche, die auf Ihre eigene Anfrage antworten.",
      ],
    },
  ],
};

/** Les trois parties de la clause, numerotees a la suite du document (« 13. Protection de vos donnees »). */
export const clauseProtectionDonnees = (langue: Langue, premierNumero: number): LegalSection[] =>
  CLAUSE[langue].map((s, i) => ({ ...s, heading: `${premierNumero + i}. ${s.heading}` }));
