// MAPA Property : emails partages pour tous les flux "formulaire simple"
// (nom, email, telephone, message) : lead generique, contact, demande de
// bien, NDA off-market, demande off-market, inscription liste d'attente,
// inscription ARCOVA, lead chatbot.
//
// Deux emails envoyes en parallele via lib/email/smtp.ts (IONOS) :
//   1. CLIENT : accusé de réception sobre, dans la langue du visiteur,
//      sans promesse de délai autre que celle déjà affichée sur le site.
//      Envoyé si un email est présent.
//   2. INTERNE : notification complète aux destinataires configurés via
//      MAPA_NOTIFICATION_EMAILS (cf. lib/email/smtp.ts), ou à la liste
//      fournie explicitement via l'argument internalTo, avec tous les
//      champs transmis.
//
// Best effort : ne throw jamais. Aucune donnée personnelle dans les
// journaux (compteurs et codes de statut uniquement, cf. lib/email/smtp.ts).

import { echecInattendu, sendMail, INTERNAL_NOTIFICATION_RECIPIENTS, type SendMailArgs, type SendMailResult } from "./smtp";
import { emailClient } from "@/lib/email/layout";
import { receivedAtLine } from "@/lib/email/received-at";

type Locale = "fr" | "en" | "de";

interface SendLeadEmailsArgs {
  contactEmail?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  subject?: string;
  message?: string;
  type?: string;
  source?: string;
  propertyRef?: string;
  locale?: string;
  /** Override des destinataires internes (liste d'attente : Julien + admin). */
  internalTo?: string | string[];
}

function pickLocale(input: string | undefined): Locale {
  if (input === "en" || input === "de") return input;
  return "fr";
}

// Libellés fermés (audit du 28 dec. 2026, G9) : les objets du formulaire
// /contact, puis le type de la demande. Tout autre texte est ignoré : n'importe
// qui pourrait sinon faire envoyer son propre message par MAPA.
const SUBJECT_LABELS: Record<Locale, Record<string, string>> = {
  fr: {
    mandat_vente: "Mandat de vente",
    mandat_recherche: "Mandat de recherche",
    estimation: "Estimation",
    mise_en_location: "Mettre en location",
    informations: "Demande d'informations",
    offmarket_arcova: "Off-Market, ARCOVA",
  },
  en: {
    mandat_vente: "Sale mandate",
    mandat_recherche: "Search mandate",
    estimation: "Valuation",
    mise_en_location: "Put up for rent",
    informations: "Information request",
    offmarket_arcova: "Off-Market, ARCOVA",
  },
  de: {
    mandat_vente: "Verkaufsmandat",
    mandat_recherche: "Suchmandat",
    estimation: "Schätzung",
    mise_en_location: "Zur Vermietung anbieten",
    informations: "Informationsanfrage",
    offmarket_arcova: "Off-Market, ARCOVA",
  },
};

/** Type de demande, écrit par le serveur (routes de app/api). */
const TYPE_LABELS: Record<Locale, Record<string, string>> = {
  fr: {
    waitlist: "Liste d'attente",
    arcova_waitlist: "Projet ARCOVA",
    nda_offmarket: "Accès aux biens off-market",
    offmarket_request: "Bien off-market",
    property_request: "Demande sur un bien",
    owner_search: "Recherche d'un client",
    search_mandate: "Mandat de recherche",
    mandate_exclusive: "Mandat de vente",
    mandate_semi: "Mandat de vente",
    mandate_simple: "Mandat de vente",
    mandate_autonomous: "Mandat de vente",
  },
  en: {
    waitlist: "Waiting list",
    arcova_waitlist: "ARCOVA project",
    nda_offmarket: "Access to off-market properties",
    offmarket_request: "Off-market property",
    property_request: "Request about a property",
    owner_search: "Client search",
    search_mandate: "Search mandate",
    mandate_exclusive: "Sale mandate",
    mandate_semi: "Sale mandate",
    mandate_simple: "Sale mandate",
    mandate_autonomous: "Sale mandate",
  },
  de: {
    waitlist: "Warteliste",
    arcova_waitlist: "Projekt ARCOVA",
    nda_offmarket: "Zugang zu Off-Market-Immobilien",
    offmarket_request: "Off-Market-Immobilie",
    property_request: "Anfrage zu einer Immobilie",
    owner_search: "Suche eines Kunden",
    search_mandate: "Suchmandat",
    mandate_exclusive: "Verkaufsmandat",
    mandate_semi: "Verkaufsmandat",
    mandate_simple: "Verkaufsmandat",
    mandate_autonomous: "Verkaufsmandat",
  },
};

/** Libellé de la liste, ou null (demande de contact, chatbot, texte inconnu). */
function requestLabel(args: { subject?: string; type?: string }, locale: Locale): string | null {
  const de = (t: Record<string, string>, k: string | undefined) => (k && Object.hasOwn(t, k) ? t[k] : null);
  return de(SUBJECT_LABELS[locale], args.subject) ?? de(TYPE_LABELS[locale], args.type);
}

/**
 * Titre du bien off-market, lu dans la base par /api/nda-request (« NDA, <titre> »)
 * et montré au client seulement. Le type offmarket_request ne peut pas être
 * fabriqué par un visiteur ; un texte avec une adresse est écarté quand même.
 */
function titreOffmarket(args: { subject?: string; type?: string }): string | null {
  const titre = args.type === "offmarket_request" ? /^NDA, (.{1,150})$/.exec(args.subject ?? "")?.[1] : undefined;
  return titre && titre !== "bien off-market" && !/[@/<>]|www\.|:/i.test(titre) ? titre : null;
}

function clientSubject(locale: Locale): string {
  switch (locale) {
    case "en":
      return "Request received, MAPA Property";
    case "de":
      return "Anfrage erhalten, MAPA Property";
    default:
      return "Demande reçue, MAPA Property";
  }
}

// Etape 11 (dec. 2026) : contenu seul. Salutation « Bonjour, », formule de
// fin et signature de Julien sont ajoutees par le modele unique des e-mails
// clients (lib/email/layout.ts, emailClient).
function clientBody(locale: Locale, label: string | null): string {
  switch (locale) {
    case "en":
      return [
        label ? `We have received your request (${label}).` : `We have received your request.`,
        `The MAPA Property team will get back to you personally, within the timeframe indicated on our site for this type of request.`,
        `For any urgent matter, you can also reach us here: https://mapaproperty.lu/en/contact`,
      ].join("\n\n");
    case "de":
      return [
        label ? `wir haben Ihre Anfrage erhalten (${label}).` : `wir haben Ihre Anfrage erhalten.`,
        `Das MAPA Property Team wird sich persönlich bei Ihnen melden, innerhalb der auf unserer Website für diese Anfrageart angegebenen Frist.`,
        `Bei dringenden Anliegen erreichen Sie uns auch hier: https://mapaproperty.lu/de/contact`,
      ].join("\n\n");
    default:
      return [
        label ? `Nous avons bien reçu votre demande (${label}).` : `Nous avons bien reçu votre demande.`,
        `L'équipe MAPA Property vous recontactera personnellement, dans le délai indiqué sur notre site pour ce type de demande.`,
        `Pour toute urgence, vous pouvez également nous joindre ici\u00a0: https://mapaproperty.lu/fr/contact`,
      ].join("\n\n");
  }
}

/** Accuse de reception au client (sans envoi) : passe par le modele unique. */
export function mailClientLead(args: { contactEmail: string; subject?: string; type?: string; locale?: string }): SendMailArgs {
  const locale = pickLocale(args.locale);
  const corps = clientBody(locale, [requestLabel(args, locale), titreOffmarket(args)].filter(Boolean).join(", ") || null);
  return {
    to: args.contactEmail,
    subject: clientSubject(locale),
    text: emailClient({ lang: locale, corps }).text,
    corpsClient: corps,
    kind: "lead_client",
    locale,
  };
}

/** Libellé fermé seulement (G8) : ni nom, ni texte du visiteur, ni titre de bien sur un écran verrouillé. */
function internalSubject(args: SendLeadEmailsArgs): string {
  return `Nouveau lead, ${requestLabel(args, "fr") ?? (args.type === "chatbot" ? "Conversation avec Eléna" : "Contact")}`;
}

function internalBody(
  args: SendLeadEmailsArgs & { locale: Locale; receivedLine: string },
): string {
  const fullName = [args.firstName, args.lastName].filter(Boolean).join(" ") || "";
  const lines: string[] = [
    `Nouveau lead reçu via le site (formulaire ${args.source ?? "website"}).`,
    args.receivedLine,
    ``,
    `= PROSPECT =`,
    `Nom         : ${fullName}`,
    `Email       : ${args.contactEmail ?? ""}`,
    `Téléphone   : ${args.phone ?? ""}`,
    `Locale      : ${args.locale}`,
    ``,
    `= DEMANDE =`,
    `Objet       : ${requestLabel({ subject: args.subject }, "fr") ?? args.subject ?? "non précisé"}`,
    `Type form   : ${args.type ?? ""}`,
    `Source      : ${args.source ?? ""}`,
  ];
  if (args.propertyRef) {
    lines.push(`Bien réf.   : ${args.propertyRef}`);
  }
  if (args.message) {
    lines.push(``, `= MESSAGE =`, args.message);
  }
  lines.push(``, `= ADMIN =`, `Liste leads : https://mapaproperty.lu/admin/leads`);
  return lines.join("\n");
}

/**
 * Envoie en parallèle :
 *   - 1 email au client (si email présent), accusé de réception sobre.
 *   - 1 email interne (toujours), notification complète.
 *
 * Best effort : ne throw jamais. Ne bloque jamais la réponse au visiteur.
 * Rend le résultat de chaque envoi (client : null si aucun e-mail à lui écrire).
 */
export async function sendLeadEmails(args: SendLeadEmailsArgs): Promise<{ interne: SendMailResult; client: SendMailResult | null }> {
  const locale = pickLocale(args.locale);
  const internalTo: string | string[] =
    args.internalTo ?? INTERNAL_NOTIFICATION_RECIPIENTS;

  console.log("[lead-emails] start", {
    hasClientEmail: Boolean(args.contactEmail),
    internalRecipients: Array.isArray(internalTo) ? internalTo.length : 1,
  });

  const receivedLine = await receivedAtLine();
  const [interne, client] = await Promise.all([
    sendMail({
      to: internalTo,
      subject: internalSubject(args),
      text: internalBody({ ...args, locale, receivedLine }),
      kind: "lead_internal",
    }).catch(echecInattendu),
    args.contactEmail
      ? sendMail(mailClientLead({ contactEmail: args.contactEmail, subject: args.subject, type: args.type, locale })).catch(echecInattendu)
      : null,
  ]);
  console.log("[lead-emails] resultats", { interne: interne.ok, interne_erreur: interne.error, client: client?.ok, client_erreur: client?.error });
  return { interne, client };
}
