// Enregistrement d'un appel a Claude cote serveur, hors session admin
// (etape 0, dec. 2026) : Elena et la recherche intelligente sont appelees
// par les visiteurs, l'import par l'admin. Cle de service ; jamais le
// contenu du message : usage, modele, jetons, cout en dollars et en euros.
// Best effort : n'echoue jamais, ne bloque jamais la reponse.
import { randomUUID } from "node:crypto";
import { supabaseService } from "@/lib/supabase-service";
import { recordClaudeCall } from "@/lib/claude/usage";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import type { ClaudeModel } from "@/lib/claude/pricing";
import type { ClaudeUsage } from "@/lib/claude/client";
import { maybeSendOveruseAlert } from "@/lib/claude/overuse-alert";

/** Usages comptes separement sur l'accueil de l'admin. */
export type ClaudeUsageKind = "elena" | "traduction" | "import" | "recherche";

export async function recordClaudeUsage(kind: ClaudeUsageKind, model: ClaudeModel, usage: ClaudeUsage, opts: { propertyId?: string | null; requestId?: string; champs?: readonly string[] } = {}): Promise<void> {
  if (!usage.inputTokens && !usage.outputTokens) return;
  try {
    const usdPerEur = await getUsdPerEur();
    await recordClaudeCall(supabaseService(), {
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
}

/** Depense du jour (Europe/Luxembourg) pour un usage, en dollars. */
export async function spentTodayUsd(kind: ClaudeUsageKind, now: Date = new Date()): Promise<number | null> {
  try {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg" }).format(now);
    // Minuit a Luxembourg : au plus 2 h avant minuit UTC ; on lit depuis
    // la veille 22 h UTC puis on filtre par jour local.
    const from = new Date(`${day}T00:00:00Z`).getTime() - 2 * 3_600_000;
    const { data, error } = await supabaseService()
      .from("claude_usage")
      .select("created_at,cost_usd")
      .eq("usage", kind)
      .gte("created_at", new Date(from).toISOString())
      .limit(20_000);
    if (error) return null;
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg" });
    return ((data ?? []) as { created_at: string; cost_usd: number | string | null }[])
      .filter((r) => fmt.format(new Date(r.created_at)) === day)
      .reduce((n, r) => n + (Number(r.cost_usd) || 0), 0);
  } catch {
    return null;
  }
}
