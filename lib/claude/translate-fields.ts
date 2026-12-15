// Traduction de champs libres par Claude (etape 0, dec. 2026), remplace
// lib/translate.ts (Mistral, offre gratuite fermee le 01/01/2027). Utilisee
// par l'enregistrement d'un bien off-market (titre, description, accroche,
// points forts) et par l'import d'une annonce. Modele de traduction :
// claude-sonnet-5-5 (CLAUDE_MODEL), un appel par langue cible, reponse JSON
// avec les memes cles. Seul le texte a traduire est envoye : aucun nom de
// personne ni de societe ajoute par le code.
import { CLAUDE_MODEL } from "@/lib/claude/pricing";
import { callClaudeMessages, parseJsonObject, type ClaudeUsage, type Fetcher } from "@/lib/claude/client";
import { champsAnnonceVersIA } from "@/lib/conformite/versia";

const LANG_NAME = { en: "English", de: "German" } as const;
export type TargetLang = keyof typeof LANG_NAME;

export type FieldsTranslation = { ok: true; values: Record<string, string>; usage: ClaudeUsage } | { ok: false; code: string; usage: ClaudeUsage };

export function fieldsSystem(target: TargetLang, extraRules = ""): string {
  return `You translate real estate texts from French into ${LANG_NAME[target]} for a real estate agency in Luxembourg.
- Translate everything, sentence by sentence. Never summarise, never add information.
- Keep every number, unit, amount, date, proper noun, address and URL exactly as written.
- Keep HTML tags exactly as they are and translate only the text between them. Keep line breaks and "- " list lines.
${extraRules}
Return only one JSON object with exactly the same keys as the input, each value translated. No text before or after it, no Markdown fence.`;
}

/** Traduit les champs non vides ; les cles vides n'apparaissent pas dans le resultat. */
export async function translateFields(
  fields: Record<string, string | null | undefined>,
  target: TargetLang,
  opts: { apiKey?: string | null; fetcher?: Fetcher; extraRules?: string } = {},
): Promise<FieldsTranslation> {
  // Chantier 2A : seules les cles de texte d'annonce sortent (versIA).
  const source = Object.fromEntries(Object.entries(champsAnnonceVersIA(fields)).filter(([, v]) => typeof v === "string" && v.trim().length > 0)) as Record<string, string>;
  if (Object.keys(source).length === 0) return { ok: true, values: {}, usage: { inputTokens: 0, outputTokens: 0 } };
  const user = JSON.stringify(source);
  const maxTokens = Math.min(32000, Math.max(1024, Math.ceil((user.length / 3) * 1.6) + 512));
  const call = await callClaudeMessages(
    { model: CLAUDE_MODEL, system: fieldsSystem(target, opts.extraRules ?? ""), messages: [{ role: "user", content: user }], maxTokens, effort: "low", usage: "traduction" },
    { apiKey: opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "", fetcher: opts.fetcher },
  );
  if (!call.ok) return { ok: false, code: call.code, usage: call.usage };
  const o = parseJsonObject(call.text);
  if (!o) return { ok: false, code: "incomplete", usage: call.usage };
  const values: Record<string, string> = {};
  for (const k of Object.keys(source)) if (typeof o[k] === "string" && (o[k] as string).trim()) values[k] = (o[k] as string).trim();
  return { ok: true, values, usage: call.usage };
}
