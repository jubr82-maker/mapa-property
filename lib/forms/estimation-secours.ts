// Demande d'estimation qui n'a pas pu etre enregistree (audit du 28 dec. 2026,
// F1 et A23) : e-mail interne de secours avec TOUTE la demande, pour la
// ressaisir a la main. Serveur seulement. Le visiteur ne lit « envoye » que
// si cet e-mail est accepte par la messagerie.
import type { ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { formatDateTime } from "@/lib/datetime";
import { INTERNAL_NOTIFICATION_RECIPIENTS, sendMail, type SendMailArgs } from "@/lib/email/smtp";
import { ficheDuBien, tEstimation } from "@/lib/estimation/avis-textes";
import { formatDecimal, formatPercent, formatPrice } from "@/lib/format/numbers";
import { safeError } from "@/lib/security/safe-log";

export interface DemandeSecours {
  /** Pourquoi la demande n'est pas dans la base, en clair. */
  raison: string;
  recuLe: Date;
  nom: string;
  email: string;
  telephone: string;
  message?: string;
  langue: ReplyLang;
  commune: string;
  type: string;
  inputs: Record<string, unknown>;
  calcul: unknown;
}

/** L'e-mail interne (sans envoi). */
export function mailSecours(d: DemandeSecours): SendMailArgs {
  const nombres = { prix: (n: number) => formatPrice(n, "fr"), decimal: (n: number) => formatDecimal(n, "fr"), pourcent: (n: number) => formatPercent(n, "fr") };
  return {
    to: INTERNAL_NOTIFICATION_RECIPIENTS,
    subject: `ATTENTION, demande d'estimation NON ENREGISTRÉE : ${d.commune}, ${d.type}`,
    text: [
      `ATTENTION : cette demande d'estimation est NON ENREGISTRÉE dans l'admin. Cet e-mail est sa seule trace : gardez-le et ressaisissez la demande.`,
      `Raison      : ${d.raison}`,
      `Reçue le    : ${formatDateTime(d.recuLe, "fr")} (heure de Luxembourg)`,
      `Accord RGPD : donné le ${d.recuLe.toISOString()}`,
      ``,
      `= PROSPECT =`,
      `Nom         : ${d.nom}`,
      `Email       : ${d.email}`,
      `Téléphone   : ${d.telephone}`,
      `Réponse en  : ${d.langue}`,
      ``,
      `= BIEN =`,
      `Lieu        : ${d.commune}`,
      ...ficheDuBien(d.inputs, tEstimation("fr"), nombres, true).map(([cle, valeur]) => `${cle} : ${valeur}`),
      ``,
      ...(d.message ? [`= MESSAGE DU PROSPECT =`, d.message, ``] : []),
      `= TOUTES LES RÉPONSES, POUR LA RESSAISIE (calcul interne compris, jamais montré au client) =`,
      JSON.stringify({ inputs: d.inputs, calcul: d.calcul }, null, 1),
    ].join("\n"),
    kind: "estimation_internal",
  };
}

/** Vrai seulement si la messagerie a accepte l'e-mail. Ne throw jamais. */
export async function envoyerSecours(d: DemandeSecours): Promise<boolean> {
  try {
    return (await sendMail(mailSecours(d))).ok;
  } catch (err) {
    console.error("[estimation-secours] e-mail interne impossible", safeError(err));
    return false;
  }
}
