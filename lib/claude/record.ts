// Enregistrement d'un appel a Claude cote serveur, hors session admin
// (etape 0, dec. 2026) : Elena et la recherche intelligente sont appelees
// par les visiteurs, l'import par l'admin. Cle de service ; jamais le
// contenu du message : usage, modele, jetons, cout en dollars et en euros.
// Best effort : n'echoue jamais, ne bloque jamais la reponse.
import { randomUUID } from "node:crypto";
import { supabaseService } from "@/lib/supabase-service";
import { lireLignesUsage, recordClaudeCall } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import { claudeCostUsd, type ClaudeModel } from "@/lib/claude/pricing";
import { luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import type { ClaudeUsage } from "@/lib/claude/client";
import { maybeSendOveruseAlert } from "@/lib/claude/overuse-alert";

/** Usages comptes separement sur l'accueil de l'admin. */
export type ClaudeUsageKind = "elena" | "traduction" | "import" | "recherche";

export async function recordClaudeUsage(kind: ClaudeUsageKind, model: ClaudeModel, usage: ClaudeUsage, opts: { propertyId?: string | null; requestId?: string; champs?: readonly string[] } = {}): Promise<void> {
  if (!usage.inputTokens && !usage.outputTokens) return;
  let garde = false;
  try {
    const usdPerEur = await getUsdPerEur();
    garde = await recordClaudeCall(supabaseService(), {
      usage: kind,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      usdPerEur,
      propertyId: opts.propertyId ?? null,
      requestId: opts.requestId ?? randomUUID(),
      champs: opts.champs,
    });
    await maybeSendOveruseAlert();
  } catch {
    console.warn("[claude/record] enregistrement impossible");
  }
  if (!garde) nonGarde.push({ kind, jour: luxembourgIsoDate(), usd: claudeCostUsd(usage.inputTokens, usage.outputTokens, model) });
}

/** Couts que la base n'a pas pu enregistrer : ils comptent quand meme dans le plafond de cette instance. */
let nonGarde: { kind: ClaudeUsageKind; jour: string; usd: number }[] = [];

/** Depense du jour (Europe/Luxembourg) pour ces usages, en dollars ; null si elle ne peut pas etre lue. */
export async function spentTodayUsd(kinds: readonly ClaudeUsageKind[], now: Date = new Date()): Promise<number | null> {
  try {
    const jour = luxembourgIsoDate(now);
    const { lignes, error } = await lireLignesUsage(supabaseService(), { depuis: luxembourgInstant(jour), usages: kinds });
    if (!error) {
      nonGarde = nonGarde.filter((x) => x.jour === jour);
      return [...lignes.map((l) => Number(l.cost_usd) || 0), ...nonGarde.filter((x) => kinds.includes(x.kind)).map((x) => x.usd)].reduce((a, b) => a + b, 0);
    }
    console.error("[claude/record] depense du jour illisible, IA des visiteurs arretee", { code: error.code });
  } catch {
    console.error("[claude/record] depense du jour illisible, IA des visiteurs arretee");
  }
  return null;
}
