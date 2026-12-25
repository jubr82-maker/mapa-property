// Recherche des appels a une IA qui n'utilisent pas le point de passage
// unique (25 dec. 2026). Fonction pure, utilisee par
// scripts/test-passerelle-ia.mts sur tout le code du depot : le test echoue
// si une seule ligne sort de lib/ia/passerelle.ts.

export type Fichier = { chemin: string; contenu: string };
export type Contournement = { chemin: string; regle: string };

/** Adresses et bibliotheques d'IA connues. */
const HOTES = /api\.(?:anthropic|openai|mistral|deepl|groq|cohere|perplexity|together|replicate|x)\.(?:com|ai|xyz)|api-free\.deepl\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|openrouter\.ai|ai-gateway\.vercel\.sh|api-inference\.huggingface\.co|translation\.googleapis\.com|cognitiveservices\.azure\.com|openai\.azure\.com|bedrock-runtime/i;
const PAQUETS = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](?:@anthropic-ai\/|openai|@mistralai\/|@ai-sdk\/|ai["']|ai\/|groq-sdk|cohere-ai|@google\/(?:genai|generative-ai)|deepl-node|langchain|@langchain\/|ollama)/;
const CLES = /\b(?:OPENAI|MISTRAL|GROQ|DEEPL|COHERE|GEMINI|GOOGLE_AI|PERPLEXITY|OPENROUTER|AI_GATEWAY)_(?:API_)?KEY\b/;
const CLIENT = /["'](?:@\/|(?:\.{1,2}\/)+)(?:lib\/)?(?:claude\/)?client["']/;

const sansCommentaire = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

export const FICHIER_CLIENT = "lib/claude/client.ts";
export const FICHIER_PASSERELLE = "lib/ia/passerelle.ts";

export function trouverContournements(fichiers: readonly Fichier[]): Contournement[] {
  const out: Contournement[] = [];
  for (const f of fichiers) {
    if (f.chemin === "lib/ia/contournements.ts") continue;
    const code = sansCommentaire(f.contenu);
    // Les adresses sont cherchees dans le texte complet : une adresse « https://... » ressemble a un commentaire.
    const lignes = f.contenu.split("\n").filter((l) => !/^\s*(?:\/\/|\*|\/\*|#)/.test(l)).join("\n");
    if (f.chemin !== FICHIER_CLIENT && HOTES.test(lignes)) out.push({ chemin: f.chemin, regle: "adresse_ia" });
    if (PAQUETS.test(code)) out.push({ chemin: f.chemin, regle: "bibliotheque_ia" });
    if (CLES.test(code)) out.push({ chemin: f.chemin, regle: "cle_ia" });
    if (f.chemin !== FICHIER_CLIENT && f.chemin !== FICHIER_PASSERELLE) {
      if (/\bcallClaudeMessages\b/.test(code)) out.push({ chemin: f.chemin, regle: "client_direct" });
      else if (/lib\/claude\/client["']/.test(code) || (f.chemin.startsWith("lib/claude/") && CLIENT.test(code))) {
        // Les types et la lecture d'une reponse restent permis ; rien d'autre.
        for (const m of code.matchAll(/import\s+(type\s+)?(?:\{([^}]*)\}|\*\s+as\s+\w+|\w+)\s+from\s+["'][^"']*client["']/g)) {
          const noms = (m[2] ?? "*").split(",").map((x) => x.trim()).filter(Boolean);
          if (!m[1] && !noms.every((n) => n.startsWith("type ") || /^(?:parseJsonObject|CLAUDE_ENDPOINT|CLAUDE_API_VERSION)$/.test(n))) out.push({ chemin: f.chemin, regle: "client_direct" });
        }
        if (/import\s*\(\s*["'][^"']*claude\/client["']/.test(code)) out.push({ chemin: f.chemin, regle: "client_direct" });
      }
    }
  }
  return out;
}
