// Traduction d'une annonce par l'API Claude (nov. 2026). Appelee UNIQUEMENT
// par l'action du bouton "Traduire maintenant avec Claude API" : rien ne
// l'appelle a l'enregistrement, a l'import ni par une tache planifiee.
//
// Appel direct (fetch, sans bibliotheque) a POST /v1/messages :
//   - en-tetes : content-type, x-api-key, anthropic-version ; AUCUN autre
//     (ni nom, ni e-mail, ni identifiant de l'agence) ;
//   - modele : CLAUDE_MODEL (lib/claude/pricing.ts) ;
//   - pas de "temperature" : la version 2026-10-21 de l'API et ce modele la
//     refusent (erreur 400) ; reponse stable par une consigne stricte et un
//     effort de reflexion "low" ;
//   - le prompt ne contient que les regles de redaction et le texte de
//     l'annonce : aucun nom de personne ni de societe ajoute par le code.
// Le resultat passe ensuite par la correction automatique de la forme
// (lib/listing/writing-autofix.ts).
import { CLAUDE_MODEL } from "@/lib/claude/pricing";
import { listingWritingPrompt } from "@/lib/listing/writing-rules";
import { autoFixHtml, autoFixText } from "@/lib/listing/writing-autofix";
import type { ListingLang } from "@/lib/listing/listing-data";

// Appel generique : lib/claude/client.ts (etape 0, dec. 2026), partage par
// la traduction, Elena, l'import et la recherche.
export { CLAUDE_ENDPOINT, CLAUDE_API_VERSION, type ClaudeErrorCode, type ClaudeUsage, type ClaudeCall, type Fetcher } from "@/lib/claude/client";
import type { ClaudeCall, Fetcher } from "@/lib/claude/client";
import { appelerIA, type ReponseIA } from "@/lib/ia/passerelle";
import { champsAnnonceVersIA } from "@/lib/conformite/versia";

/** Une traduction par le point de passage unique (lib/ia/passerelle.ts). Ne leve jamais. */
export async function callClaude(
  input: { system: string; champs: Record<string, string>; maxTokens: number },
  opts: { apiKey?: string | null; fetcher?: Fetcher; accord?: string | null; masques?: readonly string[] } = {},
): Promise<ReponseIA> {
  return appelerIA(
    {
      fonction: "traduction",
      champs: input.champs,
      composer: (propres) => ({ consigne: input.system, messages: [{ role: "user", content: JSON.stringify(propres) }] }),
      maxTokens: input.maxTokens,
      reperesObligatoires: true,
      accord: opts.accord,
      masques: opts.masques,
    },
    { apiKey: opts.apiKey, fetcher: opts.fetcher },
  );
}

const LANG_NAME: Record<ListingLang, string> = { fr: "French", en: "English", de: "German" };

/** Termes immobiliers usuels au Luxembourg, par langue cible. */
const TERMS: Record<"en" | "de", string> = {
  en: `- "surface pondérée" = "weighted area"; "surface habitable" = "living area"; "surface utile" = "usable area"; "terrain" = "plot"; "emplacement" = "parking space"; "passeport énergétique" = "energy performance certificate"; "compromis de vente" = "preliminary sales agreement"; "rez-de-chaussée" = "ground floor"; "frais d'agence" = "agency fees"; "charges" = "service charges".`,
  de: `- "surface pondérée" = "gewichtete Fläche"; "surface habitable" = "Wohnfläche"; "surface utile" = "Nutzfläche"; "terrain" = "Grundstück"; "emplacement" = "Stellplatz"; "passeport énergétique" = "Energiepass"; "compromis de vente" = "Vorvertrag (Compromis)"; "rez-de-chaussée" = "Erdgeschoss"; "frais d'agence" = "Maklerprovision"; "charges" = "Nebenkosten".`,
};

/** Consigne de traduction (sans aucun nom de personne ni de societe). */
export function translationSystem(target: "en" | "de"): string {
  return `You translate property listings from French into ${LANG_NAME[target]} for a high-end real estate agency in Luxembourg.

STYLE
- Write as a high-end agency would: precise, sober, natural ${LANG_NAME[target]}. No word-for-word calques of French phrasing.
- Use the usual real estate terms of the Luxembourg market:
${TERMS[target]}

FIDELITY
- Translate everything, sentence by sentence. Never summarise, never add information.
- Keep every number, unit, amount, date, proper noun, address, phone number, e-mail address and URL exactly as written.
- Keep every marker such as [[R1]] exactly as written, at the right place in the sentence: it replaces an address, a name or a number.
- Keep exactly the same line breaks, paragraphs and lists as the French: each "- " list line stays a "- " list line.
- The description is HTML: keep every tag exactly as it is (<p>, <br>, <strong>, <em>, <ul>, <li>...), translate only the text between tags.
${listingWritingPrompt(target)}

OUTPUT
Return only one JSON object, with no text before or after it and no Markdown fence:
{"title": "...", "description": "...", "short": "..."}
Use an empty string for a field whose French text is empty.`;
}

export type ListingSource = { title: string; description: string; short: string };
export type ListingTranslation = { title: string; description: string; short: string };

/** Lecture tolerante de l'objet JSON renvoye. */
export function parseTranslation(text: string): ListingTranslation | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim() : "");
    return { title: s("title"), description: s("description"), short: s("short") };
  } catch {
    return null;
  }
}

/** Correction automatique de la forme (meme code que l'enregistrement). */
export function fixTranslation(t: ListingTranslation, lang: "en" | "de"): ListingTranslation {
  return {
    // Pas de regle "titre" ici : elle mettrait en minuscules les noms de
    // lieux ("Luxembourg City") ; la consigne demande deja la casse de phrase.
    title: t.title ? autoFixText(t.title, lang).text : "",
    description: t.description ? autoFixHtml(t.description, lang).text : "",
    short: t.short ? autoFixText(t.short, lang).text : "",
  };
}

export type LangOutcome = { lang: "en" | "de"; call: ClaudeCall & { raison?: string }; translation: ListingTranslation | null };

/** Traduction anglaise et allemande (deux appels en parallele). */
/** Champs d'une annonce qui partent vers l'IA (meme liste pour l'apercu et l'envoi). */
export const champsTraduction = (source: ListingSource): Record<string, string> => champsAnnonceVersIA({ title: source.title, description: source.description, short: source.short }) as Record<string, string>;

export async function translateListing(source: ListingSource, opts: { apiKey?: string | null; fetcher?: Fetcher; accord?: string | null; masques?: readonly string[] } = {}): Promise<LangOutcome[]> {
  // Chantier 2A : seules les cles de texte d'annonce sortent (versIA).
  const champs = champsTraduction(source);
  // Sortie : environ 1,2 fois le texte source, plus la marge du JSON.
  const maxTokens = Math.min(32000, Math.max(1024, Math.ceil((JSON.stringify(champs).length / 3) * 1.6) + 512));
  return Promise.all(
    (["en", "de"] as const).map(async (lang) => {
      const call = await callClaude({ system: translationSystem(lang), champs, maxTokens }, opts);
      if (!call.ok) return { lang, call, translation: null };
      const parsed = parseTranslation(call.text);
      if (!parsed) return { lang, call: { ok: false as const, code: "incomplete" as const, usage: call.usage }, translation: null };
      return { lang, call, translation: fixTranslation(parsed, lang) };
    }),
  );
}
