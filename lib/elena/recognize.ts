// Reconnaissance de la question du visiteur (dec. 2026, etape 0). Mistral
// est retire (offre gratuite fermee le 01/01/2027). Choix le plus simple
// sans perte de qualite : des REGLES simples reconnaissent les questions
// posees presque mot pour mot (question de l'entree ou une de ses autres
// formulations) ; tout le reste part a Claude (lib/elena/claude-answer.ts),
// qui ne repond qu'a partir du contenu valide. Aucun appel reseau ici.
import { normText } from "@/lib/search/parse-query";
import type { ElenaEntry } from "./qa";

/** Liste lisible des entrees (identifiant | questions | formulations). */
export function recognitionList(entries: ElenaEntry[]): string {
  return entries
    .filter((e) => !e.isTemplate)
    .map((e) => [e.id, e.question.fr, e.question.en, e.question.de, e.variants.join(" ; ")].filter(Boolean).join(" | "))
    .join("\n");
}

/** Identifiant valide (entree existante, hors modele), sinon null. */
export function validRecognizedId(raw: unknown, entries: ElenaEntry[]): string | null {
  const id = raw && typeof raw === "object" ? (raw as { id?: unknown }).id : undefined;
  if (typeof id !== "string" || !/^E\d{3}$/.test(id)) return null;
  return entries.some((e) => e.id === id && !e.isTemplate) ? id : null;
}

const STOP = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "et", "a", "au", "aux", "en", "est", "je", "vous", "il", "on", "ce", "ca", "que", "qui", "quoi", "pour", "sur", "dans", "avec", "par", "mon", "ma", "mes", "votre", "vos",
  "the", "a", "an", "is", "are", "do", "does", "i", "you", "to", "of", "in", "on", "for", "with", "my", "your", "can", "what", "how",
  "der", "die", "das", "ein", "eine", "und", "ist", "ich", "sie", "zu", "von", "mit", "fur", "mein", "ihr", "ihre", "wie", "was",
]);

const words = (s: string) => normText(s).replace(/[^a-z0-9]+/g, " ").trim();
const tokens = (s: string) => new Set(words(s).split(" ").filter((w) => w.length >= 2 && !STOP.has(w)));

/** Part des mots utiles communs (0 a 1), mesuree sur la formulation la plus longue. */
function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.max(a.size, b.size);
}

/** Seuil : question reconnue presque mot pour mot. */
export const RULE_MATCH_THRESHOLD = 0.75;

/**
 * Entree reconnue par regles : formulation identique, ou au moins 75 % de
 * mots utiles en commun avec une question ou une autre formulation. Sinon
 * null (la question part a Claude).
 */
export function recognizeByRules(text: string, entries: ElenaEntry[]): string | null {
  const msg = words(text);
  if (!msg) return null;
  const msgTokens = tokens(text);
  let best: { id: string; score: number } | null = null;
  for (const e of entries) {
    if (e.isTemplate) continue;
    const forms = [e.question.fr, e.question.en, e.question.de, ...e.variants].filter(Boolean);
    for (const f of forms) {
      const w = words(f);
      if (!w) continue;
      if (w === msg) return e.id;
      const score = overlap(msgTokens, tokens(f));
      if (score >= RULE_MATCH_THRESHOLD && (!best || score > best.score)) best = { id: e.id, score };
    }
  }
  return best?.id ?? null;
}

/** Meme signature qu'avant (lib/elena/respond.ts) : identifiant ou null. */
export async function recognizeEntry(text: string, entries: ElenaEntry[]): Promise<string | null> {
  return validRecognizedId({ id: recognizeByRules(text, entries) }, entries);
}
