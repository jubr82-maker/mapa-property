// POINT DE PASSAGE UNIQUE vers une IA (25 dec. 2026). Aucun autre fichier ne
// peut appeler lib/claude/client.ts : le test scripts/test-passerelle-ia.mts
// echoue sinon (trouverContournements, lib/ia/contournements.ts).
//
//   1. liste fermee : chaque fonction declare ses champs et leur famille ; un
//      champ non declare fait refuser TOUT l'appel ;
//   2. nettoyage selon la famille (lib/ia/nettoyage.ts) ;
//   3. controle final : au moindre doute, rien ne part (code « doubt ») ;
//   4. au retour, les reperes [[R1]] sont remplaces chez nous par le texte
//      d'origine ;
//   5. journal : date, fonction, liste des CHAMPS et cout, jamais le contenu
//      (`champs` du resultat, enregistre par lib/claude/record.ts).
// Serveur seulement.
import { callClaudeMessages, type ClaudeCall, type ClaudeTurn, type Fetcher } from "@/lib/claude/client";
import { CLAUDE_FAST_MODEL, CLAUDE_MODEL, type ClaudeModel } from "@/lib/claude/pricing";
import type { ValeurConnue } from "@/lib/conformite/versia";
import { mettreReperes, nettoyerTexteVisiteur, normaliser, remettreReperes, resteDouteux, type Reperes } from "@/lib/ia/nettoyage";
import { vocabulaireDuSite } from "@/lib/ia/vocabulaire";

/**
 * Famille d'un champ :
 *   - publie   : texte deja en ligne sur le site, envoye tel quel ;
 *   - visiteur : tape par un visiteur, reduit aux mots connus du site ;
 *   - annonce  : texte d'annonce, donnees personnelles remplacees par des reperes ;
 *   - code     : valeur courte (langue), lettres minuscules seulement.
 */
export type FamilleChamp = "publie" | "visiteur" | "annonce" | "code";

type Regle = { modele: ClaudeModel; champs: Record<string, FamilleChamp>; champsNumerotes?: Record<string, FamilleChamp> };

/** Liste FERMEE des fonctions et de leurs champs. Rien d'autre ne peut sortir. */
export const FONCTIONS_IA = {
  elena: { modele: CLAUDE_FAST_MODEL, champs: { langue: "code", contenu_publie: "publie", question: "visiteur" }, champsNumerotes: { historique_visiteur: "visiteur", historique_elena: "visiteur" } },
  recherche: { modele: CLAUDE_FAST_MODEL, champs: { phrase: "visiteur" } },
  traduction: { modele: CLAUDE_MODEL, champs: { langue: "code", title: "annonce", description: "annonce", short: "annonce", short_pitch: "annonce" }, champsNumerotes: { hl: "annonce" } },
  import: { modele: CLAUDE_FAST_MODEL, champs: { texte_annonce: "annonce" } },
} as const satisfies Record<string, Regle>;
export type FonctionIA = keyof typeof FONCTIONS_IA;

/** Regle d'un champ : declare tel quel, ou numerote (« hl_3 » pour « hl »). */
export function familleDe(fonction: FonctionIA, champ: string): FamilleChamp | null {
  const r = FONCTIONS_IA[fonction] as Regle | undefined;
  if (!r) return null;
  if (Object.hasOwn(r.champs, champ)) return r.champs[champ];
  const m = /^([a-z_]+)_(\d{1,3})$/.exec(champ);
  return m && r.champsNumerotes && Object.hasOwn(r.champsNumerotes, m[1]) ? r.champsNumerotes[m[1]] : null;
}

/** Noms de champs pour le journal : numeros retires, sans doublon, dans l'ordre. */
export const champsJournal = (champs: readonly string[]): string[] => [...new Set(champs.map((c) => c.replace(/_\d{1,3}$/, "")))];

export type DemandeIA = {
  fonction: FonctionIA;
  /** Champs a envoyer, par nom declare dans FONCTIONS_IA. */
  champs: Record<string, string>;
  /** Compose la consigne et les messages a partir des champs NETTOYES, et d'eux seuls. */
  composer: (propres: Readonly<Record<string, string>>) => { consigne: string; messages: ClaudeTurn[] };
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  noThinking?: boolean;
  cacheSystem?: boolean;
  timeoutMs?: number;
  /** Traduction : un repere perdu par l'IA rend la reponse incomplete. */
  reperesObligatoires?: boolean;
  valeursConnues?: readonly ValeurConnue[];
};

export type ReponseIA = ClaudeCall & { champs: string[]; raison?: string };

export async function appelerIA(d: DemandeIA, opts: { apiKey?: string | null; fetcher?: Fetcher } = {}): Promise<ReponseIA> {
  const champs = champsJournal(Object.keys(d.champs));
  const refus = (raison: string): ReponseIA => {
    // Noms de champs et code seulement, jamais le texte.
    console.warn("[ia/passerelle] appel bloque", { fonction: d.fonction, raison });
    return { ok: false, code: "doubt", usage: { inputTokens: 0, outputTokens: 0 }, champs, raison };
  };
  const regle = FONCTIONS_IA[d.fonction] as Regle | undefined;
  if (!regle) return refus("fonction_inconnue");
  const reperes: Reperes = new Map();
  const propres: Record<string, string> = {};
  try {
    for (const [nom, valeur] of Object.entries(d.champs)) {
      const famille = familleDe(d.fonction, nom);
      if (!famille) return refus("champ_interdit");
      const brut = String(valeur ?? "");
      if (famille === "publie") propres[nom] = brut;
      else if (famille === "code") {
        if (!/^[a-z]{2,20}$/.test(brut)) return refus("code_invalide");
        propres[nom] = brut;
      } else {
        propres[nom] = famille === "visiteur" ? nettoyerTexteVisiteur(brut, await vocabulaireDuSite(), d.valeursConnues) : mettreReperes(brut, reperes).texte;
        const doute = resteDouteux(propres[nom], famille);
        if (doute) return refus(doute);
      }
    }
  } catch {
    // Nettoyage impossible : jamais d'envoi dans le doute.
    return refus("nettoyage_impossible");
  }
  const { consigne, messages } = d.composer(Object.freeze(propres));
  // Un texte brut glisse dans composer (sans passer par les champs) est reconnu ici.
  const envoye = normaliser(messages.map((m) => m.content).join("\n"));
  for (const v of reperes.values()) if (v.length >= 5 && envoye.includes(v)) return refus("texte_brut");
  const call = await callClaudeMessages(
    { model: regle.modele, system: consigne, messages, maxTokens: d.maxTokens, effort: d.effort ?? "low", noThinking: d.noThinking, cacheSystem: d.cacheSystem, timeoutMs: d.timeoutMs, valeursConnues: d.valeursConnues, usage: d.fonction },
    opts,
  );
  if (!call.ok) return { ...call, champs };
  if (d.reperesObligatoires && [...reperes.keys()].some((r) => envoye.includes(r) && !call.text.includes(r))) return { ok: false, code: "incomplete", usage: call.usage, champs };
  return { ...call, text: remettreReperes(call.text, reperes), champs };
}
