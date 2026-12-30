// Date du dernier enregistrement git qui a modifie le contenu de chaque page
// juridique (30 dec. 2026). Appele une fois au build par next.config.ts, jamais
// par une page. Si git manque, ou si l'historique est coupe avant la derniere
// modification (copie partielle de l'hebergeur), la page est absente du
// resultat : elle affiche alors la date fixe de son fichier de contenu.
//
// Un enregistrement qui touche un de ces fichiers sans changer le texte lu par
// le visiteur porte « [texte inchangé] » dans son message : il est ignore.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PageJuridique } from "./date-mise-a-jour";

export const TEXTE_INCHANGE = "[texte inchangé]";

/** Fichiers du texte de chaque page. Le simulateur a son texte dans un bloc des messages. */
export const SOURCES: Record<Exclude<PageJuridique, "mentions-acquisition">, string[]> = {
  mentions: ["lib/legal/mentions.ts"],
  cgu: ["lib/legal/cgu.ts", "lib/legal/protection-donnees.ts"],
  cgv: ["lib/legal/cgv.ts", "lib/legal/protection-donnees.ts"],
  rgpd: ["lib/legal/rgpd.ts", "lib/legal/protection-donnees.ts"],
  honoraires: ["lib/legal/honoraires.ts"],
  "intelligence-artificielle": ["lib/legal/intelligence-artificielle.ts"],
};
const BLOC_SIMULATEUR = ["fr", "en", "de"].map((l) => `/"mentions_acquisition": {/,/^  },/:messages/${l}.json`);

export function datesLegales(racine: string): Partial<Record<PageJuridique, string>> {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: racine, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000, maxBuffer: 64 * 1024 * 1024 }).trim();
  let coupures = new Set<string>();
  try {
    if (git("rev-parse", "--is-shallow-repository") === "true")
      coupures = new Set(readFileSync(resolve(racine, git("rev-parse", "--git-path", "shallow")), "utf8").split("\n"));
  } catch {
    return {};
  }
  const derniere = (...cible: string[]): string | null => {
    try {
      const sortie = git("log", "-1", "--no-patch", "--fixed-strings", "--invert-grep", `--grep=${TEXTE_INCHANGE}`, "--format=%H %cs", ...cible);
      const m = /^([0-9a-f]+) (\d{4}-\d{2}-\d{2})/.exec(sortie);
      // Premier enregistrement d'un historique coupe : il semble tout creer, sa date ne dit rien.
      return m && !coupures.has(m[1]) ? m[2] : null;
    } catch {
      return null;
    }
  };
  const dates: Partial<Record<PageJuridique, string>> = {};
  for (const [page, fichiers] of Object.entries(SOURCES)) {
    const d = derniere("--", ...fichiers);
    if (d) dates[page as PageJuridique] = d;
  }
  const simulateur = BLOC_SIMULATEUR.map((bloc) => derniere(`-L${bloc}`));
  if (simulateur.every((d) => d !== null)) dates["mentions-acquisition"] = simulateur.sort().at(-1)!;
  return dates;
}
