// MAPA Property : emails du formulaire d'estimation public (/api/estimate).
//
// Deux emails envoyés en parallèle via lib/email/smtp.ts (IONOS) :
//   1. CLIENT (A3, 27 dec. 2026) : un seul e-mail immédiat, dans la langue de
//      réponse choisie (fr, en, de, lb), avec le PDF « Le repère de votre
//      commune ». Aucune fourchette de prix du bien.
//   2. INTERNE : notification complète aux destinataires configurés via
//      MAPA_NOTIFICATION_EMAILS (cf. lib/email/smtp.ts).
//
// Best effort : ne throw jamais, ne bloque jamais la réponse au visiteur.

import { sendMail, INTERNAL_NOTIFICATION_RECIPIENTS, type SendMailArgs } from "./smtp";
import { emailClient } from "@/lib/email/layout";
import { receivedAtLine } from "@/lib/email/received-at";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { textesEstimation } from "@/lib/estimation/avis-textes";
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
  /** PDF « Le repère de votre commune » ; absent : l'e-mail au client ne part pas (il l'annonce). */
  repere: Buffer | null;
  estimationId?: string | null;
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

function internalSubject(args: { commune?: string; type?: string }): string {
  const c = args.commune ?? "";
  const t = args.type ?? "";
  return `Nouveau lead estimation, ${c}, ${t}`;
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
    `= CALCUL INTERNE (${args.engine}), JAMAIS MONTRÉ AU CLIENT =`,
  ];
  if (args.range.mid > 0) {
    lines.push(`Low         : ${fmtEur(args.range.low, "fr")}`, `Mid         : ${fmtEur(args.range.mid, "fr")}`, `High        : ${fmtEur(args.range.high, "fr")}`, ``);
  } else {
    lines.push(`Aucun chiffre automatique pour ce bien.`, ``);
  }
  if (args.contactEmail && !args.repere) lines.push(`ATTENTION : le document des prix de la commune n'a pas pu être créé. Le client n'a pas reçu l'e-mail immédiat.`, ``);
  if (args.message) {
    lines.push(`= MESSAGE DU PROSPECT =`, args.message, ``);
  }
  if (args.estimationId) {
    lines.push(`= AVIS DE VALEUR À FAIRE =`, `https://mapaproperty.lu/admin/estimations/${args.estimationId}`);
  }
  return lines.join("\n");
}

/** Envoie en parallèle l'e-mail au client et l'e-mail interne. Ne throw jamais. */
export async function sendEstimationEmails(args: SendEstimationEmailsArgs): Promise<void> {
  const tasks: Promise<{ ok: boolean; error?: string }>[] = [];
  if (args.contactEmail && args.repere) {
    tasks.push(sendMail(mailClientEstimation({ contactEmail: args.contactEmail, langue: args.langue, repere: args.repere })));
  }
  tasks.push(
    sendMail({
      to: INTERNAL_NOTIFICATION_RECIPIENTS,
      subject: internalSubject({ commune: args.commune, type: args.type }),
      text: internalBody(args, await receivedAtLine()),
      kind: "estimation_internal",
    }),
  );
  await Promise.allSettled(tasks);
}

// ============================================================================
// Mail d'affinage déclenché manuellement par l'admin depuis
// /admin/estimations/[id]. Proposition d'un Avis de Valeur détaillé offert
// dans le cadre d'un mandat exclusif ou semi-exclusif. Uniquement au
// client (pas de copie interne, l'admin sait déjà qu'il l'envoie).
// Signature de Julien par le modele unique (lib/email/layout.ts), pas de
// mention Frédéric Mannis.
// ============================================================================

interface SendRefinementArgs {
  contactEmail: string;
  contactName?: string;
  locale?: Locale | string;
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
function refinementBody(locale: Locale): string {
  switch (locale) {
    case "en":
      return [
        `You recently valued your property on our website, thank you. The`,
        `estimate you received is indicative: it relies on market data and our`,
        `algorithm, but it does not capture everything that makes your`,
        `property truly valuable, its precise condition, its strengths, its`,
        `exact location, the context of your neighbourhood.`,
        ``,
        `I would like to take this further: a detailed Valuation Report, drawn`,
        `up personally by me, which refines this initial estimate and gives`,
        `you a reliable, argued, actionable price range to sell at the right`,
        `value. This Valuation Report is offered free of charge as part of an`,
        `exclusive or semi-exclusive mandate.`,
        ``,
        `If you would like to discuss it, simply reply to this email or call me.`,
      ].join("\n");
    case "de":
      return [
        `Sie haben kürzlich Ihre Immobilie auf unserer Website bewertet,`,
        `ich danke Ihnen. Die erhaltene Schätzung ist indikativ: sie stützt`,
        `sich auf Marktdaten und unseren Algorithmus, berücksichtigt aber`,
        `nicht alles, was den wahren Wert Ihrer Immobilie ausmacht, den`,
        `genauen Zustand, die Vorzüge, die exakte Lage, das Umfeld Ihres`,
        `Stadtteils.`,
        ``,
        `Ich schlage Ihnen vor, weiterzugehen: eine ausführliche`,
        `Wertermittlung (Avis de Valeur), persönlich von mir erstellt, die`,
        `diese erste Schätzung verfeinert und Ihnen eine verlässliche,`,
        `begründete, verwendbare Preisspanne liefert, um zum richtigen Preis`,
        `zu verkaufen. Diese Wertermittlung ist kostenlos im Rahmen eines`,
        `exklusiven oder semi-exklusiven Mandats.`,
        ``,
        `Wenn Sie möchten, melden Sie sich einfach, per E-Mail oder`,
        `Telefon, und wir sprechen darüber.`,
      ].join("\n");
    default:
      return [
        `Vous avez récemment estimé votre bien sur notre site, et je vous en`,
        `remercie. L'estimation que vous avez reçue est indicative : elle`,
        `s'appuie sur les données de marché et notre algorithme, mais elle ne`,
        `tient pas compte de tout ce qui fait la vraie valeur de votre bien,`,
        `son état précis, ses atouts, son emplacement exact, le contexte de`,
        `votre quartier.`,
        ``,
        `Je vous propose d'aller plus loin : un Avis de Valeur détaillé,`,
        `établi par mes soins, qui affine cette première estimation et vous`,
        `donne une fourchette fiable, argumentée, exploitable pour vendre au`,
        `juste prix. Cet Avis de Valeur est offert dans le cadre d'un mandat`,
        `exclusif ou semi-exclusif.`,
        ``,
        `Si vous le souhaitez, recontactez-moi simplement, par retour de`,
        `mail ou par téléphone, et nous en parlons.`,
      ].join("\n");
  }
}

/** Mail d'affinage (sans envoi) : passe par le modele unique. */
export function mailAffinageEstimation(args: { contactEmail: string; locale?: string }): SendMailArgs {
  const locale = pickLocale(args.locale);
  const corps = refinementBody(locale);
  return {
    to: args.contactEmail,
    subject: refinementSubject(locale),
    text: emailClient({ lang: locale, corps }).text,
    corpsClient: corps,
    kind: "estimation_refinement",
    locale,
  };
}

/**
 * Envoie UN mail au client (pas de copie interne) proposant un Avis de
 * Valeur détaillé. Best effort : ne throw jamais.
 */
export async function sendEstimationRefinementEmail(
  args: SendRefinementArgs,
): Promise<void> {
  await sendMail(mailAffinageEstimation({ contactEmail: args.contactEmail, locale: args.locale }));
}
