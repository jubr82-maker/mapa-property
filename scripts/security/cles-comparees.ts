// Comparaison des cles de Julien avec le depot et le build (28 dec. 2026).
// Employe par test-security.ts, lance par Julien seulement. Importer ce module
// ne lit rien.
//
// REGLE : aucune valeur ne sort d'ici, meme en partie, meme dans une erreur.
// Les fonctions ne rendent que des NOMS de variables, des noms de fichiers du
// depot et des phrases fixes. Preuve, avec des cles inventees et un faux
// fichier temporaire : scripts/test-cles-comparees.mts.
import fs from "node:fs";
import path from "node:path";
import { NOMS_CLES_SECRETES } from "../../lib/security/motifs-cles.mjs";

export const AUCUNE_VALEUR = "aucune valeur trouvée dans le dépôt ni le build";
type Env = Record<string, string | undefined>;

/** Fichier donne par MAPA_FICHIER_CLES, sinon celui du coffre de Julien. */
export function cheminDesCles(env: Env = process.env): string {
  return env.MAPA_FICHIER_CLES?.trim() || path.join(env.HOME ?? "", "Coffre-MAPA", "mapa.env");
}

/** Noms et valeurs secretes. Le resultat reste en memoire : ne jamais l'afficher. */
function secretsDuTexte(texte: string): Map<string, string> {
  const secrets = new Map<string, string>();
  for (const ligne of texte.split(/\r?\n/)) {
    const m = ligne.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m || m[1].startsWith("NEXT_PUBLIC_")) continue;
    // Liste commune (lib/security/motifs-cles.mjs), plus toute terminaison de
    // cle : SALT et les identifiants R2 etaient oublies (H13).
    if (!NOMS_CLES_SECRETES.includes(m[1]) && !/(?:^|_)(SECRET|KEY|KEY_ID|TOKEN|PASSWORD|PASS|SALT|DB_URL|DATABASE_URL)$/.test(m[1])) continue;
    const brut = m[2].trim();
    const entreGuillemets = brut.match(/^(["'])(.*?)\1/);
    const valeur = entreGuillemets ? entreGuillemets[2] : brut.replace(/\s+#.*$/, "");
    if (valeur.length >= 12) secrets.set(m[1], valeur);
  }
  return secrets;
}

export type ClesChargees = { secrets: Map<string, string>; probleme: string | null };

/** Lit le fichier de cles. `probleme` : phrase fixe, sans chemin ni contenu. */
export function chargerCles(env: Env = process.env): ClesChargees {
  // Le chemin donne n'est pas affiche : une cle collee la par erreur ne sort pas.
  const ou = env.MAPA_FICHIER_CLES?.trim() ? "le chemin donne par MAPA_FICHIER_CLES" : "le chemin par defaut, $HOME/Coffre-MAPA/mapa.env";
  const suite = "la comparaison n'a pas eu lieu, seuls les motifs de cles sont verifies";
  let texte: string;
  try {
    texte = fs.readFileSync(cheminDesCles(env), "utf8");
  } catch (e) {
    const absent = (e as { code?: string } | null)?.code === "ENOENT";
    return { secrets: new Map(), probleme: `fichier de cles ${absent ? "absent" : "illisible"} (${ou}) : ${suite}. Donner le bon chemin dans MAPA_FICHIER_CLES` };
  }
  const secrets = secretsDuTexte(texte);
  return { secrets, probleme: secrets.size ? null : `aucune cle reconnue dans le fichier (${ou}) : ${suite}. Une ligne par cle attendue : NOM=valeur` };
}

/** NOMS des variables dont la valeur est dans ce texte, jamais la valeur. */
export function nomsTrouves(secrets: Map<string, string>, texte: string): string[] {
  return [...secrets].filter(([, valeur]) => texte.includes(valeur)).map(([nom]) => nom);
}
