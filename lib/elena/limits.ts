// Limites d'Elena (etape 0, dec. 2026). Au-dela, message poli qui renvoie
// vers le formulaire de contact (messages chatbot.limit_*).
//   - 500 caracteres par message ;
//   - 20 messages du visiteur par conversation ;
//   - 40 messages par jour et par visiteur (journal chatbot_logs, empreinte
//     salee de l'adresse IP, jamais l'adresse en clair) ;
//   - 3 dollars par jour pour tout ce que les visiteurs declenchent, Elena et
//     la recherche en texte libre (claude_usage) : au-dela, plus aucun appel a
//     Claude ce jour-la, le site repond sans lui (audit F13).
// Une limite qui ne peut pas etre lue arrete l'IA, jamais le site (audit F14).
export const ELENA_MAX_MESSAGE_CHARS = 500;
export const ELENA_MAX_CONVERSATION_MESSAGES = 20;
export const ELENA_DAILY_MESSAGES_PER_VISITOR = 40;
export const ELENA_DAILY_BUDGET_USD = 3;

export type ElenaLimit = "message_too_long" | "conversation_full" | null;

/** Limites lisibles sans base : longueur du message, nombre de messages. */
export function conversationLimit(lastUserMessage: string, userMessageCount: number): ElenaLimit {
  if (lastUserMessage.length > ELENA_MAX_MESSAGE_CHARS) return "message_too_long";
  if (userMessageCount > ELENA_MAX_CONVERSATION_MESSAGES) return "conversation_full";
  return null;
}

/** Usages declenches par les visiteurs, comptes ensemble dans le plafond du jour. */
export const USAGES_VISITEURS = ["elena", "recherche"] as const;

/** Plafond du jour atteint ? Depense inconnue : oui, aucun appel. */
export function overDailyBudget(spentUsd: number | null): boolean {
  return spentUsd === null || spentUsd >= ELENA_DAILY_BUDGET_USD;
}
