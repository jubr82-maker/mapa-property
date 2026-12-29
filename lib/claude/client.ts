// Appel a l'API Claude (Messages), partage par tous les usages (etape 0,
// dec. 2026) : traduction (Sonnet), Elena, import d'une annonce et
// recherche intelligente (Haiku).
//
// Appel direct (fetch) a POST /v1/messages, comme depuis nov. 2026 : le
// projet n'embarque pas la bibliotheque officielle et aucun paquet ne peut
// etre ajoute dans ce chantier.
//   - en-tetes : content-type, x-api-key, anthropic-version ; AUCUN autre
//     (ni nom, ni e-mail, ni identifiant de l'agence) ;
//   - pas de "temperature" (refusee par la version 2026-10-21 de l'API) ;
//   - cle : ANTHROPIC_API_KEY, lue par l'appelant, jamais journalisee.
// Ne leve jamais : renvoie un code d'erreur.
//
// 25 dec. 2026 : RESERVE a lib/ia/passerelle.ts (appelerIA), point de passage
// unique. Tout autre appel fait echouer scripts/test-passerelle-ia.mts.
import { estimateTokens, type ClaudeModel } from "@/lib/claude/pricing";
import { controlerSortieIA, retirerValeursChiffrees, type RaisonBlocageIA, type ValeurConnue } from "@/lib/conformite/versia";

export const CLAUDE_ENDPOINT = "https://api.anthropic.com/v1/messages";
/** Version de l'API Messages (valeur fixe envoyee dans anthropic-version). */
export const CLAUDE_API_VERSION = "2026-10-21";
const DEFAULT_TIMEOUT_MS = 170_000;

export type ClaudeErrorCode = "no_key" | "credit" | "key_refused" | "rate" | "overloaded" | "refusal" | "incomplete" | "http" | "network" | "blocked" | "doubt";
export type ClaudeUsage = { inputTokens: number; outputTokens: number };
export type ClaudeCall = { ok: true; text: string; usage: ClaudeUsage } | { ok: false; code: ClaudeErrorCode; status?: number; usage: ClaudeUsage };
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type ClaudeTurn = { role: "user" | "assistant"; content: string };

const NO_USAGE: ClaudeUsage = { inputTokens: 0, outputTokens: 0 };

export type ClaudeRequest = {
  model: ClaudeModel;
  system: string;
  messages: ClaudeTurn[];
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  /** Haiku : reflexion coupee (acceptee jusqu'a l'effort "high"), reponses courtes. */
  noThinking?: boolean;
  /** Met en cache la consigne (contenu valide d'Elena, identique d'un appel a l'autre). */
  cacheSystem?: boolean;
  timeoutMs?: number;
  /** Barriere IA : valeurs connues du CRM qui ne doivent jamais partir (garde de sortie). */
  valeursConnues?: readonly ValeurConnue[];
  /** Usage (elena, traduction, import, recherche) : note dans l'alerte si l'appel est bloque. */
  usage?: string;
};

export function claudeRequestBody(r: ClaudeRequest): Record<string, unknown> {
  // Chantier 2A : derniere barriere avant toute IA (lib/conformite/versia.ts).
  r = { ...r, system: retirerValeursChiffrees(r.system), messages: r.messages.map((m) => ({ role: m.role, content: retirerValeursChiffrees(m.content) })) };
  return {
    model: r.model,
    max_tokens: r.maxTokens,
    output_config: { effort: r.effort ?? "low" },
    ...(r.noThinking ? { thinking: { type: "disabled" } } : {}),
    system: r.cacheSystem ? [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }] : r.system,
    messages: r.messages.map((m) => ({ role: m.role, content: m.content })),
  };
}

/**
 * Garde de sortie (barriere IA, 15 dec. 2026) : APRES le masquage, si le
 * texte envoye contient encore un texte chiffre (« f1: »), une empreinte
 * (« h1: »), la fiche piege ou une valeur connue du CRM, l'appel est bloque.
 */
export function controlerRequeteIA(r: ClaudeRequest): RaisonBlocageIA | null {
  const body = claudeRequestBody(r);
  const textes = [typeof body.system === "string" ? body.system : JSON.stringify(body.system), ...(body.messages as { content: string }[]).map((m) => m.content)];
  for (const t of textes) {
    const raison = controlerSortieIA(t, r.valeursConnues ?? []);
    if (raison) return raison;
  }
  return null;
}

export async function callClaudeMessages(r: ClaudeRequest, opts: { apiKey?: string | null; fetcher?: Fetcher } = {}): Promise<ClaudeCall> {
  const apiKey = (opts.apiKey ?? "").trim();
  if (!apiKey) return { ok: false, code: "no_key", usage: NO_USAGE };
  const bloque = controlerRequeteIA(r);
  if (bloque) {
    // Rien ne part : evenement rouge et alerte immediate (raison seulement).
    const { signalerSortieIABloquee } = await import("@/lib/security/alertes-securite");
    await signalerSortieIABloquee(bloque, r.usage ?? null);
    if (bloque === "piege") {
      const { signalerPiege } = await import("@/lib/security/alertes-securite");
      await signalerPiege("piege_ia", r.usage ?? "ia");
    }
    return { ok: false, code: "blocked", usage: NO_USAGE };
  }
  const fetcher = opts.fetcher ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), r.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetcher(CLAUDE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": CLAUDE_API_VERSION },
      body: JSON.stringify(claudeRequestBody(r)),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as {
      content?: { type?: string; text?: string }[];
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      error?: { type?: string; message?: string };
    } | null;
    // Jetons lus : non caches + lus en cache + ecrits en cache (estimation
    // haute du cout : le cache est compte au plein tarif).
    const usage: ClaudeUsage = {
      inputTokens: (Number(body?.usage?.input_tokens) || 0) + (Number(body?.usage?.cache_read_input_tokens) || 0) + (Number(body?.usage?.cache_creation_input_tokens) || 0),
      outputTokens: Number(body?.usage?.output_tokens) || 0,
    };
    if (!res.ok) {
      const msg = `${body?.error?.type ?? ""} ${body?.error?.message ?? ""}`;
      if (/credit|billing|balance/i.test(msg) || res.status === 402) return { ok: false, code: "credit", status: res.status, usage };
      if (res.status === 401 || res.status === 403) return { ok: false, code: "key_refused", status: res.status, usage };
      if (res.status === 429) return { ok: false, code: "rate", status: res.status, usage };
      if (res.status === 529 || res.status === 503) return { ok: false, code: "overloaded", status: res.status, usage };
      return { ok: false, code: "http", status: res.status, usage };
    }
    if (body?.stop_reason === "refusal") return { ok: false, code: "refusal", usage };
    const text = (body?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    if (!text.trim() || body?.stop_reason === "max_tokens") return { ok: false, code: "incomplete", usage };
    return { ok: true, text, usage };
  } catch {
    // Delai depasse (29 dec. 2026) : la demande est partie et peut etre
    // facturee, mais Claude n'a pas rendu le nombre de jetons. Le texte envoye
    // est compte par estimation, pour que l'appel apparaisse dans le compteur
    // et dans le plafond du jour. Connexion impossible : rien a compter.
    if (ctrl.signal.aborted) return { ok: false, code: "network", usage: { inputTokens: estimateTokens(JSON.stringify(claudeRequestBody(r))), outputTokens: 0 } };
    return { ok: false, code: "network", usage: NO_USAGE };
  } finally {
    clearTimeout(timer);
  }
}

/** Premier objet JSON d'une reponse (tolere un texte autour). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(text.slice(start, end + 1));
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
