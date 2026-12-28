// Recherche des appels a une IA qui n'utilisent pas le point de passage
// unique (25 dec. 2026). Fonction pure, utilisee par
// scripts/test-passerelle-ia.mts sur tout le code du depot : le test echoue
// si une seule ligne sort de lib/ia/passerelle.ts.
//
// Audit du 28 dec. 2026 (B22) : le client est reconnu quel que soit le chemin
// ecrit (relatif, avec extension, reexporte), le code place apres un
// commentaire n'est plus ignore, et les scripts Python, shell, JSX et SQL sont
// lus aussi.

export type Fichier = { chemin: string; contenu: string };
export type Contournement = { chemin: string; regle: string };

/** Adresses d'IA et de traduction connues, chemins et en-tete propres a ces services. */
const HOTES = new RegExp(
  [
    // Domaine seul ou avec « api. » : « "https://api." + "openai.com" » est trouve aussi. Pages d'aide et de compte : permises.
    String.raw`(?<![\w.-])(?:(?!(?:console|platform|docs|www|support|status|trust|privacy)\.)[\w-]+\.)*(?:anthropic\.com|openai\.com|mistral\.ai|groq\.com|cohere\.(?:com|ai)|perplexity\.ai|together\.(?:ai|xyz)|replicate\.com|deepseek\.com|x\.ai|openrouter\.ai|voyageai\.com|ai21\.com|stability\.ai|fireworks\.ai)(?![\w-])`,
    String.raw`api(?:-free)?\.deepl\.com|generativelanguage\.googleapis|aiplatform\.googleapis|translat(?:e|ion)\.googleapis|cognitiveservices\.azure|microsofttranslator|openai\.azure|bedrock-runtime|dashscope|ai-gateway\.vercel|gateway\.ai\.cloudflare|(?:api-inference|router)\.huggingface|libretranslate`,
    String.raw`\/v1\/(?:messages|chat\/completions|responses|embeddings)\b|["']anthropic-version["']|localhost:11434|127\.0\.0\.1:11434`,
  ].join("|"),
  "i",
);
const NOMS_PAQUETS = String.raw`(?:@anthropic-ai\/|openai(?=["'\/])|@azure\/openai|@azure-rest\/ai|@mistralai\/|@ai-sdk\/|ai["'\/]|@vercel\/ai|groq-sdk|cohere-ai|@google\/(?:genai|generative-ai)|@google-cloud\/(?:vertexai|aiplatform|translate)|@aws-sdk\/client-(?:bedrock|translate)|@huggingface\/|deepl-node|langchain|@langchain\/|llamaindex|ollama|replicate["'\/]|together-ai|@openrouter\/|voyageai)`;
const PAQUETS = new RegExp(String.raw`(?:from\s*|import\s*\(?\s*|require(?:\.resolve)?\s*\(\s*)["']${NOMS_PAQUETS}`);
const DEPENDANCES = new RegExp(String.raw`^\s*["']${NOMS_PAQUETS.replace(/\["'\\\/\]/g, `["'/]`)}`, "m");
const PAQUETS_PYTHON = /^\s*(?:import|from)\s+(?:openai|anthropic|mistralai|groq|cohere|deepl|langchain\w*|ollama|google\.(?:genai|generativeai)|transformers|litellm)\b/m;
const CLES = /\b(?:(?:OPENAI|MISTRAL|GROQ|DEEPL|COHERE|GEMINI|GOOGLE_AI|PERPLEXITY|OPENROUTER|AI_GATEWAY|DEEPSEEK|XAI|TOGETHER|REPLICATE|HUGGINGFACE|VOYAGE)_(?:API_)?(?:KEY|TOKEN)|(?:ANTHROPIC|OPENAI)_BASE_URL)\b/;

/** Importation ou reexport : debut de l'instruction (1), chemin (2) ; import() et require() : chemin (3). */
const INSTRUCTIONS = /\b((?:import|export)\s[^;"'`]*?\bfrom\s*|import\s*)["']([^"']+)["']|\b(?:import|require(?:\.resolve)?)\s*\(\s*["'`]([^"'`]+)["'`]/g;
/** Seuls noms que l'on peut prendre au client : types et lecture d'une reponse. */
const PERMIS = /^(?:type\s+\w+(?:\s+as\s+\w+)?|parseJsonObject|CLAUDE_ENDPOINT|CLAUDE_API_VERSION)$/;

export const FICHIER_CLIENT = "lib/claude/client.ts";
export const FICHIER_PASSERELLE = "lib/ia/passerelle.ts";

/** Texte sans les lignes qui ne sont qu'un commentaire. Du code place apres un commentaire est garde. */
function sansLignesDeCommentaire(f: Fichier): string {
  const debut = /\.(?:py|sh)$/.test(f.chemin) ? /^\s*#/ : /\.sql$/.test(f.chemin) ? /^\s*--/ : /^\s*(?:\/\/|\*(?!\/)|\/\*(?!.*\*\/))/;
  return f.contenu
    .split("\n")
    .map((l) => l.replace(/^(?:\s*\/\*.*?\*\/)+/, ""))
    .filter((l) => !debut.test(l))
    .join("\n");
}

/** Chemin du depot vise par une importation (« ../claude/client.js » -> « lib/claude/client »). */
function cible(depuis: string, chemin: string): string {
  const parts = chemin.startsWith("@/") ? chemin.slice(2).split("/") : chemin.startsWith(".") ? [...depuis.split("/").slice(0, -1), ...chemin.split("/")] : [chemin];
  const out: string[] = [];
  for (const p of parts) if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p);
  return out.join("/").replace(/\.[mc]?[jt]sx?$/, "");
}

export function trouverContournements(fichiers: readonly Fichier[]): Contournement[] {
  const out: Contournement[] = [];
  for (const f of fichiers) {
    if (f.chemin === "lib/ia/contournements.ts") continue;
    const ajouter = (regle: string) => {
      if (!out.some((c) => c.chemin === f.chemin && c.regle === regle)) out.push({ chemin: f.chemin, regle });
    };
    if (f.chemin === "package.json") {
      if (DEPENDANCES.test(f.contenu)) ajouter("bibliotheque_ia");
      continue;
    }
    const code = sansLignesDeCommentaire(f);
    if (f.chemin !== FICHIER_CLIENT && HOTES.test(code)) ajouter("adresse_ia");
    if (PAQUETS.test(code) || (f.chemin.endsWith(".py") && PAQUETS_PYTHON.test(code))) ajouter("bibliotheque_ia");
    if (CLES.test(code)) ajouter("cle_ia");
    if (f.chemin === FICHIER_CLIENT) continue;
    if (f.chemin === FICHIER_PASSERELLE) {
      // La passerelle appelle le client, elle ne le donne a personne.
      if (/\bexport\s*(?:\{[^}]*\bcallClaudeMessages\b|\*|(?:const|let|default)\b[^;\n]*\bcallClaudeMessages\b(?!\s*\())/.test(code)) ajouter("client_direct");
      continue;
    }
    if (/\bcallClaudeMessages\b/.test(code)) ajouter("client_direct");
    for (const m of code.matchAll(INSTRUCTIONS)) {
      if (cible(f.chemin, m[2] ?? m[3]) !== "lib/claude/client") continue;
      const debut = m[1]?.trim() ?? "";
      if (/^(?:import|export)\s+type\b/.test(debut)) continue;
      const noms = /^(?:import|export)\s*\{([^}]*)\}\s*from$/.exec(debut)?.[1].split(",").map((x) => x.trim()).filter(Boolean);
      if (!noms?.every((n) => PERMIS.test(n))) ajouter("client_direct");
    }
  }
  return out;
}
