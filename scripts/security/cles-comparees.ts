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

/** Textes a chercher pour chaque nom. Reste en memoire : ne jamais l'afficher. */
type Secrets = Map<string, string[]>;

/** Valeur entre guillemets, sur une ou plusieurs lignes ; null si elle n'est pas fermee. */
function entreGuillemets(brut: string, suivantes: string[]): string | null {
  const fin = brut[0] === '"' ? /^((?:\\[\s\S]|[^\\])*?)"[ \t]*(?:#.*)?(?:\n|$)/ : /^([\s\S]*?)'[ \t]*(?:#.*)?(?:\n|$)/;
  const valeur = [brut.slice(1), ...suivantes].join("\n").match(fin)?.[1];
  // Une autre variable au milieu : le guillemet fermant est le sien.
  const autre = valeur?.split("\n").slice(1).some((l) => /^\s*(?:export\s+)?[A-Z0-9_]+\s*=(?!=|\s*$)/.test(l));
  return valeur === undefined || autre ? null : valeur;
}

/** Formes sous lesquelles une valeur peut etre recopiee ; vide si rien n'est assez long. */
function formes(valeurs: string[]): string[] {
  const toutes = valeurs.flatMap((v) => {
    // Cle privee (seule ou dans un JSON) : chaque ligne de son contenu, sauf la
    // premiere, dont le debut est commun a toutes les cles.
    const cle = v.replace(/(?:\\+r)?\\+n/g, "\n").match(/-----BEGIN [A-Z ]*PRIVATE KEY-----([\s\S]*?)-----END/)?.[1];
    return [v, v.replace(/\\(["'\\$])/g, "$1"), ...(cle?.split(/\s+/).filter((l) => l.length >= 40).slice(1) ?? [])];
  });
  return [...new Set(toutes)].filter((v) => v.length >= 12 && !/^-----BEGIN [A-Z ]+-----$/.test(v));
}

function lireTexte(texte: string): { secrets: Secrets; nonComparees: string[] } {
  const secrets: Secrets = new Map();
  const nonComparees = new Set<string>();
  const lignes = texte.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const m = lignes[i].match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const [nom, brut] = [m[1], m[2].trim()];
    const guillemet = /^["']/.test(brut);
    const complete = guillemet ? entreGuillemets(brut, lignes.slice(i + 1)) : null;
    // Les lignes d'une longue valeur ne sont pas des variables.
    if (complete) i += complete.split("\n").length - 1;
    // Liste commune (lib/security/motifs-cles.mjs), plus toute terminaison de
    // cle : SALT et les identifiants R2 etaient oublies (H13).
    const secrete = NOMS_CLES_SECRETES.includes(nom) || /(SECRET|KEY|KEY_ID|TOKEN|PASSWORD|PASS|SALT|DB_URL|DATABASE_URL)$/.test(nom);
    if (nom.startsWith("NEXT_PUBLIC_") || !secrete || /^(?:""|'')?\s*(?:#(?:\s.*)?)?$/.test(brut)) continue;
    // Un « nom » long sans « _ », inconnu du projet, peut etre un morceau de cle.
    const affiche = NOMS_CLES_SECRETES.includes(nom) || nom.includes("_") || nom.length <= 16 ? nom : "une variable au nom inhabituel (nom cache)";
    // Toutes les lectures possibles de la ligne : dans le doute, tout est cherche.
    const lues = [brut.replace(/^["']|["']$/g, ""), brut.replace(/\s+#.*$/, "").replace(/^["']|["']$/g, ""), brut.match(/^(["'])(.*?)\1/)?.[2] ?? ""];
    const textes = formes(complete === null ? lues : [complete, ...lues]);
    // Valeur etalee sur plusieurs lignes sans guillemets, ou jamais fermee.
    const incomplete = guillemet ? complete === null : (/^[{[]/.test(brut) && !/[}\]]\s*(?:#.*)?$/.test(brut)) || (brut.includes("-----BEGIN") && !brut.includes("-----END"));
    if (textes.length) secrets.set(affiche, [...(secrets.get(affiche) ?? []), ...textes]);
    // La vraie valeur, sans son commentaire, est-elle assez longue pour etre cherchee ?
    if (!formes([complete ?? lues[1]]).length || incomplete) nonComparees.add(affiche);
  }
  return { secrets, nonComparees: [...nonComparees] };
}

/** `nonComparees` : noms dont la valeur est trop courte (moins de 12 caracteres) ou incomplete. */
export type ClesChargees = { secrets: Secrets; nonComparees: string[]; probleme: string | null };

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
    return { secrets: new Map(), nonComparees: [], probleme: `fichier de cles ${absent ? "absent" : "illisible"} (${ou}) : ${suite}. Donner le bon chemin dans MAPA_FICHIER_CLES` };
  }
  const { secrets, nonComparees } = lireTexte(texte);
  return { secrets, nonComparees, probleme: secrets.size ? null : `aucune cle reconnue dans le fichier (${ou}) : ${suite}. Une ligne par cle attendue : NOM=valeur` };
}

/** NOMS des variables dont la valeur est dans ce texte, jamais la valeur. */
export function nomsTrouves(secrets: Secrets, texte: string): string[] {
  return [...secrets].filter(([, textes]) => textes.some((t) => texte.includes(t))).map(([nom]) => nom);
}

/** Nom de fichier a afficher : cache si une valeur en fait partie. */
export function fichierAffichable(secrets: Secrets, fichier: string): string {
  return nomsTrouves(secrets, fichier).length ? "un fichier dont le nom contient une valeur (nom cache)" : fichier;
}
