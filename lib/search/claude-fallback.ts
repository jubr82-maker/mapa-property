// Dernier recours de la recherche (etape 0, dec. 2026 ; remplace Mistral,
// offre gratuite fermee le 01/01/2027) : SEULEMENT si l'analyseur n'a rien
// reconnu d'utile. Claude (claude-haiku-5-5) propose des valeurs ; CHACUNE
// est reverifiee contre le referentiel par l'analyseur lui-meme (lieux,
// types) ou bornee (nombres) : jamais inventee. Le texte est MASQUE avant
// l'envoi (meme masquage qu'Elena). Sans reponse : on continue sans lui.
import { parseJsonObject, type ClaudeUsage, type Fetcher } from "@/lib/claude/client";
import { appelerIA } from "@/lib/ia/passerelle";
import { KNOWN_TYPES, parseQuery, type ParsedQuery } from "./parse-query";
import { isPropertyType, PROPERTY_TYPE_SLUGS } from "@/lib/taxonomy/property-types";
import type { Place } from "./places";

export const SEARCH_SYSTEM = `You extract the criteria of a real estate search written in French, English or German.
Return only one JSON object with these keys, null when absent, never inventing anything:
{"place": string|null, "type": string|null, "transaction": "sale"|"rent"|null, "budget_max": number|null, "bedrooms_min": number|null, "surface_min": number|null}
"place" = a town, district or country name as written by the user. "luxe" is never a place.
"type" = the most precise property type named, one of: ${PROPERTY_TYPE_SLUGS.join(", ")}.`;

const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null);

/** Criteres relus par l'analyseur (pur, teste). */
export function parsedFromClaude(r: Record<string, unknown> | null, text: string, extraPlaces?: Map<string, Place[]>): ParsedQuery | null {
  if (!r) return null;
  const place = typeof r.place === "string" ? parseQuery(r.place, extraPlaces).places : [];
  // Type : un slug de la liste unique, ou un mot relu par l'analyseur.
  const typeWord = typeof r.type !== "string" ? [] : isPropertyType(r.type) ? [r.type] : parseQuery(r.type).types.filter((t) => KNOWN_TYPES.has(t));
  // Nombres : seulement si le texte en contient (jamais un budget invente).
  const hasNumber = /\d|million|mille|thousand|tausend|hundert|cent/i.test(text);
  const out: ParsedQuery = {
    places: place,
    near: false,
    zones: [],
    types: typeWord,
    transaction: r.transaction === "sale" || r.transaction === "rent" ? r.transaction : null,
    offmarket: false,
    budgetMin: null,
    budgetMax: hasNumber ? num(r.budget_max, 100, 100_000_000) : null,
    bedroomsMin: hasNumber ? num(r.bedrooms_min, 1, 20) : null,
    surfaceMin: hasNumber ? num(r.surface_min, 5, 100_000) : null,
    amenities: [],
    luxury: false,
    understood: false,
  };
  out.understood = out.places.length > 0 || out.types.length > 0 || out.transaction !== null || out.budgetMax !== null || out.bedroomsMin !== null || out.surfaceMin !== null;
  return out.understood ? out : null;
}

export async function claudeSearchFallback(
  text: string,
  extraPlaces?: Map<string, Place[]>,
  opts: { apiKey?: string | null; fetcher?: Fetcher } = {},
): Promise<{ parsed: ParsedQuery | null; usage: ClaudeUsage; champs: string[] }> {
  // 25 dec. 2026 : point de passage unique (masquage, puis mots connus du site).
  let masked = "";
  const call = await appelerIA(
    {
      fonction: "recherche",
      champs: { phrase: text },
      composer: (propres) => {
        masked = propres.phrase.slice(0, 300);
        return { consigne: SEARCH_SYSTEM, messages: [{ role: "user", content: masked }] };
      },
      maxTokens: 200,
      noThinking: true,
      timeoutMs: 8000,
    },
    { apiKey: opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "", fetcher: opts.fetcher },
  );
  if (!call.ok) return { parsed: null, usage: call.usage, champs: call.champs };
  return { parsed: parsedFromClaude(parseJsonObject(call.text), masked, extraPlaces), usage: call.usage, champs: call.champs };
}
