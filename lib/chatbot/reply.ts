// Texte affiche dans la bulle d'Elena (etape 0, dec. 2026). Jamais vide :
// une reponse d'erreur sans texte (limite de debit 429, requete refusee,
// erreur serveur) affiche un message clair au lieu d'une bulle vide.
export function replyText(reply: unknown, status: number, texts: { rate: string; error: string }): string {
  if (typeof reply === "string" && reply.trim()) return reply;
  if (status === 429) return texts.rate;
  return texts.error;
}
