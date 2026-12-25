// Traduction de champs libres par Claude (etape 0, dec. 2026), remplace
// lib/translate.ts (Mistral, offre gratuite fermee le 01/01/2027). Utilisee
// par l'enregistrement d'un bien off-market (titre, description, accroche,
// points forts) et par l'import d'une annonce. Modele de traduction :
// claude-sonnet-5-5 (CLAUDE_MODEL), un appel par langue cible, reponse JSON
// avec les memes cles. Seul le texte a traduire est envoye : aucun nom de
// personne ni de societe ajoute par le code.
import { parseJsonObject, type ClaudeUsage, type Fetcher } from "@/lib/claude/client";
import { appelerIA } from "@/lib/ia/passerelle";
import { champsAnnonceVersIA } from "@/lib/conformite/versia";

const LANG_NAME = { en: "English", de: "German" } as const;
export type TargetLang = keyof typeof LANG_NAME;

export type FieldsTranslation = { ok: true; values: Record<string, string>; usage: ClaudeUsage; champs: string[] } | { ok: false; code: string; usage: ClaudeUsage; champs: string[]; raison?: string };

export function fieldsSystem(target: TargetLang, extraRules = ""): string {
  return `You translate real estate texts from French into ${LANG_NAME[target]} for a real estate agency in Luxembourg.
- Translate everything, sentence by sentence. Never summarise, never add information.
- Keep every number, unit, amount, date, proper noun, address and URL exactly as written.
- Keep every marker such as [[R1]] exactly as written, at the right place in the sentence.
- Keep HTML tags exactly as they are and translate only the text between them. Keep line breaks and "- " list lines.
${extraRules}
Return only one JSON object with exactly the same keys as the input, each value translated. No text before or after it, no Markdown fence.`;
}

/** Traduit les champs non vides ; les cles vides n'apparaissent pas dans le resultat. */
export async function translateFields(
  fields: Record<string, string | null | undefined>,
  target: TargetLang,
  opts: { apiKey?: string | null; fetcher?: Fetcher; extraRules?: string; accord?: string | null; masques?: readonly string[] } = {},
): Promise<FieldsTranslation> {
  // Chantier 2A : seules les cles de texte d'annonce sortent (versIA).
  const source = Object.fromEntries(Object.entries(champsAnnonceVersIA(fields)).filter(([, v]) => typeof v === "string" && v.trim().length > 0)) as Record<string, string>;
  if (Object.keys(source).length === 0) return { ok: true, values: {}, usage: { inputTokens: 0, outputTokens: 0 }, champs: [] };
  const maxTokens = Math.min(32000, Math.max(1024, Math.ceil((JSON.stringify(source).length / 3) * 1.6) + 512));
  const call = await appelerIA(
    {
      fonction: "traduction",
      champs: source,
      composer: (propres) => ({ consigne: fieldsSystem(target, opts.extraRules ?? ""), messages: [{ role: "user", content: JSON.stringify(propres) }] }),
      maxTokens,
      reperesObligatoires: true,
      // Sans accord de Julien pour CE texte, la passerelle refuse (A2, 26 dec.).
      accord: opts.accord,
      masques: opts.masques,
    },
    { apiKey: opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "", fetcher: opts.fetcher },
  );
  if (!call.ok) return { ok: false, code: call.code, usage: call.usage, champs: call.champs, raison: call.raison };
  const o = parseJsonObject(call.text);
  if (!o) return { ok: false, code: "incomplete", usage: call.usage, champs: call.champs };
  const values: Record<string, string> = {};
  for (const k of Object.keys(source)) if (typeof o[k] === "string" && (o[k] as string).trim()) values[k] = (o[k] as string).trim();
  return { ok: true, values, usage: call.usage, champs: call.champs };
}
