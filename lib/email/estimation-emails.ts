// MAPA Property : emails du formulaire d'estimation public (/api/estimate).
//
// Deux emails envoyés en parallèle via lib/email/smtp.ts (IONOS) :
//   1. CLIENT (A3, 27 dec. 2026) : un seul e-mail immédiat, dans la langue de
//      réponse choisie (fr, en, de, lb), avec le PDF « Le repère de votre
//      commune ». Aucune fourchette de prix du bien. Immeuble de rapport : son
//      propre e-mail, sans PDF ni promesse d'avis sous 24 h.
//   2. INTERNE : notification complète aux destinataires configurés via
//      MAPA_NOTIFICATION_EMAILS (cf. lib/email/smtp.ts).
//
// Best effort : ne throw jamais, ne bloque jamais la réponse au visiteur.

import { echecInattendu, sendMail, INTERNAL_NOTIFICATION_RECIPIENTS, type SendMailArgs, type SendMailResult } from "./smtp";
import { emailClient } from "@/lib/email/layout";
import { receivedAtLine } from "@/lib/email/received-at";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { formatDateTime } from "@/lib/datetime";
import { phraseVisite, textesEstimation } from "@/lib/estimation/avis-textes";
import { prixHt, type TarifsVisite, type VisiteDemandee } from "@/lib/estimation/tarifs-visite";
import type { ReplyLang } from "@/components/forms/estimate-questionnaire-logic";

type Locale = "fr" | "en" | "de";

type Range = { low: number; mid: number; high: number };

interface SendEstimationEmailsArgs {
  contactEmail?: string;
  contactName?: string;
  contactPhone?: string;
  message?: string;
  commune?: string;
  type?: string;
  surfaceLiving?: number;
  range: Range;
  engine: string;
  locale?: Locale | string;
  langue: ReplyLang;
  /** PDF « Le repère de votre commune » ; absent : l'e-mail au client ne part pas (il l'annonce), sauf pour un immeuble, qui n'en a pas. */
  repere: Buffer | null;
  estimationId?: string | null;
  /** Raison choisie dans le formulaire et visite demandee (deux parcours, 27 dec. 2026). */
  raison?: string | null;
  visite?: VisiteDemandee;
}

/** Lignes internes : parcours, raison, visite, tarif accepte ou devis a envoyer. */
function lignesParcours(raison: string | null | undefined, v: VisiteDemandee): string[] {
  const motif = v.parcours ? textesEstimation("fr").fiche[`p_${raison}` as "p_annee"] : "non indiquée";
  const lignes = [`= PARCOURS =`, `Parcours    : ${v.parcours === "vente" ? "Vente" : v.parcours === "convenance" ? "Convenance" : "non précisé"}`, `Raison      : ${motif}`];
  if (!v.demandee) lignes.push(`Visite      : pas demandée`);
  else if (v.parcours === "vente") lignes.push(`Visite      : demandée, gratuite et sans engagement`);
  else if (v.tarif)
    lignes.push(
      `Visite      : demandée, avec rapport écrit`,
      `Tarif       : ${prixHt(v.tarif, "fr")}, accepté le ${v.accepteLe ? formatDateTime(v.accepteLe, "fr") : ""}`,
      ...(v.ecart ? [`Attention   : TARIF À CONFIRMER, il n'est pas égal au tarif en vigueur ou n'a pas pu être vérifié`] : []),
      `Paiement    : non payé`,
    );
  else if (v.aConfirmer) lignes.push(`Visite      : demandée, avec rapport écrit`, `Tarif       : À CONFIRMER AU CLIENT (tarifs illisibles au moment de la demande)`, `Paiement    : non payé`);
  else lignes.push(`Visite      : demandée, avec rapport écrit`, `Tarif       : DEVIS À ENVOYER`);
  return [...lignes, ``];
}

// Montant complet (unite comprise, insecable) par le module commun.
function fmtEur(n: number, locale: string): string {
  return formatPrice(Math.round(n), locale);
}

function pickLocale(input: string | undefined): Locale {
  if (input === "en" || input === "de") return input;
  return "fr";
}

/** E-mail immediat au client (sans envoi) : textes valides par Julien (messages/estimation). */
export function mailClientEstimation(args: { contactEmail: string; langue: ReplyLang; repere: Buffer }): SendMailArgs {
  const m = textesEstimation(args.langue).email;
  return {
    to: args.contactEmail,
    subject: m.subject,
    text: emailClient({ lang: args.langue, corps: m.body, fin: m.signature }).text,
    corpsClient: m.body,
    finClient: m.signature,
    kind: "estimation_client",
    locale: args.langue,
    attachments: [{ filename: `${m.fichier}.pdf`, content: args.repere, contentType: "application/pdf" }],
  };
}

/**
 * E-mail immediat pour un immeuble de rapport (sans envoi) : meme modele, meme
 * signature et meme type de journal que les autres biens. Pas de piece jointe :
 * le PDF de la commune promet un avis sous 24 h, faux pour un immeuble.
 */
export function mailClientImmeuble(args: { contactEmail: string; langue: ReplyLang; parcours: VisiteDemandee["parcours"] }): SendMailArgs {
  const { email, email_immeuble: m } = textesEstimation(args.langue);
  const corps = args.parcours ? `${m.body}\n\n${m[args.parcours]}` : m.body;
  return {
    to: args.contactEmail,
    subject: m.subject,
    text: emailClient({ lang: args.langue, corps, fin: email.signature }).text,
    corpsClient: corps,
    finClient: email.signature,
    kind: "estimation_client",
    locale: args.langue,
  };
}

function internalBody(args: SendEstimationEmailsArgs, receivedLine: string): string {
  const lines: string[] = [
    `Nouvelle demande d'estimation du site.`,
    receivedLine,
    ``,
    `= PROSPECT =`,
    `Nom         : ${args.contactName ?? ""}`,
    `Email       : ${args.contactEmail ?? ""}`,
    `Téléphone   : ${args.contactPhone ?? ""}`,
    `Réponse en  : ${args.langue}`,
    ``,
    `= BIEN =`,
    `Type        : ${args.type ?? ""}`,
    `Commune     : ${args.commune ?? ""}`,
    `Surface     : ${args.surfaceLiving ? formatSurface(args.surfaceLiving, "fr") : ""}`,
    ``,
    ...(args.visite ? lignesParcours(args.raison, args.visite) : []),
    `= CALCUL INTERNE (${args.engine}), JAMAIS MONTRÉ AU CLIENT =`,
  ];
  if (args.range.mid > 0) {
    lines.push(`Low         : ${fmtEur(args.range.low, "fr")}`, `Mid         : ${fmtEur(args.range.mid, "fr")}`, `High        : ${fmtEur(args.range.high, "fr")}`, ``);
  } else {
    lines.push(`Aucun chiffre automatique pour ce bien.`, ``);
  }
  if (args.contactEmail && !args.repere && args.type !== "immeuble") lines.push(`ATTENTION : le document des prix de la commune n'a pas pu être créé. Le client n'a pas reçu l'e-mail immédiat.`, ``);
  if (args.message) {
    lines.push(`= MESSAGE DU PROSPECT =`, args.message, ``);
  }
  if (args.estimationId) {
    lines.push(`= AVIS DE VALEUR À FAIRE =`, `https://mapaproperty.lu/admin/estimations/${args.estimationId}`);
  }
  return lines.join("\n");
}

/**
 * Envoie en parallèle l'e-mail au client et l'e-mail interne. Ne throw jamais.
 * Rend le résultat de chaque envoi (client : null si aucun e-mail à lui écrire).
 */
export async function sendEstimationEmails(args: SendEstimationEmailsArgs): Promise<{ interne: SendMailResult; client: SendMailResult | null }> {
  const receivedLine = await receivedAtLine();
  let client: Promise<SendMailResult> | null = null;
  if (args.contactEmail && args.type === "immeuble") {
    client = sendMail(mailClientImmeuble({ contactEmail: args.contactEmail, langue: args.langue, parcours: args.visite?.parcours ?? null })).catch(echecInattendu);
  } else if (args.contactEmail && args.repere) {
    client = sendMail(mailClientEstimation({ contactEmail: args.contactEmail, langue: args.langue, repere: args.repere })).catch(echecInattendu);
  }
  const interne = sendMail({
    to: INTERNAL_NOTIFICATION_RECIPIENTS,
    // Ni commune ni type de bien dans l'objet (G26) : ils sont dans le texte.
    subject: "Nouveau lead estimation",
    text: internalBody(args, receivedLine),
    kind: "estimation_internal",
  }).catch(echecInattendu);
  return { interne: await interne, client: await client };
}

// ============================================================================
// Mail d'affinage déclenché manuellement par l'admin depuis
// /admin/estimations/[id]. Proposition d'une visite : gratuite pour une
// vente, payante sans projet de vente (27 dec. 2026). Uniquement au
// client (pas de copie interne, l'admin sait déjà qu'il l'envoie).
// Signature de Julien par le modele unique (lib/email/layout.ts), pas de
// mention Frédéric Mannis.
// ============================================================================

interface SendRefinementArgs {
  contactEmail: string;
  locale?: Locale | string;
  inputs?: Record<string, unknown>;
  /** Tarifs du jour ; null : illisibles. */
  tarifs: TarifsVisite | null;
}

function refinementSubject(locale: Locale): string {
  switch (locale) {
    case "en":
      return "Your MAPA Property valuation, let's go further together";
    case "de":
      return "Ihre MAPA Property-Schätzung, gehen wir gemeinsam weiter";
    default:
      return "Votre estimation MAPA Property, allons plus loin ensemble";
  }
}

// Etape 11 : contenu seul, la signature de Julien vient du modele unique.
// La phrase sur la visite suit le parcours : gratuite pour une vente, payante sinon.
function refinementBody(locale: Locale, visite: string): string {
  switch (locale) {
    case "en":
      return [
        `Thank you for requesting a valuation on our website. An online valuation is indicative: it relies on official market data and on your answers. It does not capture everything that makes your property valuable, such as its precise condition, its strengths and its exact location.`,
        visite,
        `To arrange an appointment, simply reply to this e-mail or call me.`,
      ].join("\n\n");
    case "de":
      return [
        `Vielen Dank für Ihre Anfrage zur Werteinschätzung auf unserer Website. Eine Online-Werteinschätzung ist unverbindlich: Sie stützt sich auf amtliche Marktdaten und auf Ihre Antworten. Sie berücksichtigt nicht alles, was den Wert Ihrer Immobilie ausmacht, etwa den genauen Zustand, die Vorzüge und die exakte Lage.`,
        visite,
        `Für einen Termin antworten Sie einfach auf diese E-Mail oder rufen Sie mich an.`,
      ].join("\n\n");
    default:
      return [
        `Merci pour votre demande d'avis de valeur sur notre site. Un avis en ligne est indicatif\u00a0: il s'appuie sur les données officielles du marché et sur vos réponses. Il ne tient pas compte de tout ce qui fait la valeur de votre bien, comme son état précis, ses atouts et son emplacement exact.`,
        visite,
        `Pour fixer un rendez-vous, il vous suffit de répondre à cet e-mail ou de m'appeler.`,
      ].join("\n\n");
  }
}

/** Mail d'affinage (sans envoi) : passe par le modele unique. null : il contient un prix et les tarifs sont illisibles, il ne part pas. */
export function mailAffinageEstimation(args: SendRefinementArgs): SendMailArgs | null {
  const locale = pickLocale(args.locale);
  const visite = phraseVisite(locale, args.inputs ?? {}, args.tarifs);
  if (visite === null) return null;
  const corps = refinementBody(locale, visite);
  return {
    to: args.contactEmail,
    subject: refinementSubject(locale),
    text: emailClient({ lang: locale, corps }).text,
    corpsClient: corps,
    kind: "estimation_refinement",
    locale,
    unique: true,
  };
}
