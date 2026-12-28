import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/validators/input";
import { fetchAllPropertiesWithCover } from "@/lib/data";
import { foreignCityPlaces } from "@/lib/search/places";
import { parseQuery } from "@/lib/search/parse-query";
import { claudeSearchFallback } from "@/lib/search/claude-fallback";
import { recordClaudeUsage, spentTodayUsd } from "@/lib/claude/record";
import { overDailyBudget, USAGES_VISITEURS } from "@/lib/elena/limits";
import { CLAUDE_FAST_MODEL } from "@/lib/claude/pricing";
import { paramsFromParsed } from "@/lib/search/url";

// Recherche en texte libre (nov. 2026), entierement remplacee : analyse
// COTE SERVEUR par l'analyseur unique (lib/search/parse-query.ts) sur le
// referentiel officiel des lieux (lib/search/places.ts) ; Claude Haiku
// seulement en dernier recours, si rien d'utile n'est reconnu, texte masque
// (lib/search/claude-fallback.ts, valeurs reverifiees ; etape 0, dec. 2026). Renvoie l'adresse de la liste des
// biens (sans la langue) qui applique les regles d'affichage
// (lib/search/engine.ts) ; "off-market" renvoie vers sa page.
export async function POST(req: Request) {
  // Audit oct. 2026 : limite par IP et longueur bornee (ASVS 11.1.4, 5.1.3).
  const limit = await rateLimit(req, { windowMs: 60_000, max: 30, namespace: "search-ia" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const { query } = (await readJsonBody<{ query?: string }>(req, 8192)) ?? {};
  if (!query || typeof query !== "string" || query.length > 500) {
    return NextResponse.json({ error: "missing_query" }, { status: 400 });
  }

  const extra = foreignCityPlaces(await fetchAllPropertiesWithCover());
  let parsed = parseQuery(query, extra);
  let engine: "parser" | "claude" | "none" = parsed.understood ? "parser" : "none";
  // Plafond du jour commun avec Elena (audit F13, B21) ; atteint ou illisible :
  // la recherche continue sans IA.
  if (!parsed.understood && process.env.ANTHROPIC_API_KEY && !overDailyBudget(await spentTodayUsd(USAGES_VISITEURS))) {
    const fromClaude = await claudeSearchFallback(query, extra);
    await recordClaudeUsage("recherche", CLAUDE_FAST_MODEL, fromClaude.usage, { champs: fromClaude.champs });
    if (fromClaude.parsed) {
      parsed = fromClaude.parsed;
      engine = "claude";
    }
  }
  if (parsed.offmarket) return NextResponse.json({ url: "/off-market", understood: true, engine });
  const sp = paramsFromParsed(parsed, query);
  return NextResponse.json({ url: `/biens?${sp.toString()}`, understood: parsed.understood, engine });
}

export const dynamic = "force-dynamic";
