// Ressemblance entre les pages villes (etape 1B, dec. 2026). Module pur,
// utilise par l'admin « Pages villes » et par le script de mesure
// scripts/seo/mesure-unicite-villes.mts.
//
// Methode : le texte de chaque page est coupe en groupes de 5 mots qui se
// suivent. Le nom de la ville est remplace par un repere, les nombres aussi :
// deux pages qui ne different que par le nom ou par un prix sont comptees
// comme identiques. Pour chaque page :
//   - ressemblance : part de ses groupes retrouves sur LA page la plus proche ;
//   - unicite : part de ses groupes absents de TOUTES les autres pages villes
//     de la meme langue.
// Menus, boutons et pied de page ne sont pas comptes (identiques partout).

export const GROUP_SIZE = 5;
/** Sous ce score, la page est affichee en rouge dans l'admin. */
export const LOW_UNIQUENESS = 75;
/** Sous ce nombre de mots, une page est signalee comme courte. */
export const SHORT_PAGE_WORDS = 200;

export type CityText = { slug: string; names: string[]; lines: string[] };
export type Uniqueness = {
  slug: string;
  /** Mots du texte propre de la page. */
  words: number;
  /** 0 a 100 : part du texte qu'aucune autre page ville ne contient. */
  score: number;
  /** 0 a 100 : part du texte retrouvee sur la page la plus proche. */
  resemblance: number;
  closest: string | null;
};

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const tokens = (s: string) => fold(s).match(/[a-z]+|\d+(?:[\s.,]\d+)*/g) ?? [];

/** Mots d'une ligne : nom de la ville et nombres remplaces par un repere. */
export function neutralWords(line: string, names: string[]): string[] {
  const words = tokens(line).map((w) => (/^\d/.test(w) ? "#nombre" : w));
  const keys = names.map(tokens).filter((k) => k.length > 0).sort((a, b) => b.length - a.length);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const hit = keys.find((k) => k.every((w, j) => words[i + j] === w));
    if (hit) {
      out.push("#ville");
      i += hit.length;
    } else out.push(words[i++]);
  }
  return out;
}

/** Groupes de 5 mots d'une page ; une ligne plus courte compte comme un groupe. */
export function wordGroups(page: CityText): Set<string> {
  const out = new Set<string>();
  for (const line of page.lines) {
    const w = neutralWords(line, page.names);
    if (w.length === 0) continue;
    if (w.length <= GROUP_SIZE) out.add(w.join(" "));
    else for (let i = 0; i + GROUP_SIZE <= w.length; i++) out.add(w.slice(i, i + GROUP_SIZE).join(" "));
  }
  return out;
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

/** Unicite et ressemblance de chaque page parmi les pages d'UNE langue. */
export function measureUniqueness(pages: CityText[]): Uniqueness[] {
  const groups = pages.map(wordGroups);
  const owners = new Map<string, number>();
  for (const g of groups) for (const k of g) owners.set(k, (owners.get(k) ?? 0) + 1);
  return pages.map((p, i) => {
    const mine = groups[i];
    let alone = 0;
    for (const k of mine) if (owners.get(k) === 1) alone++;
    let best = 0;
    let closest: string | null = null;
    groups.forEach((g, j) => {
      if (i === j) return;
      let same = 0;
      for (const k of mine) if (g.has(k)) same++;
      if (same > best) {
        best = same;
        closest = pages[j].slug;
      }
    });
    return { slug: p.slug, words: p.lines.reduce((n, l) => n + tokens(l).length, 0), score: pct(alone, mine.size), resemblance: pct(best, mine.size), closest };
  });
}

export type CityRank = { slug: string; score: number; words: number };
/** Les moins uniques d'abord ; a score egal, les plus courtes d'abord. */
export function leastUniqueFirst<T extends CityRank>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.score - b.score || a.words - b.words || a.slug.localeCompare(b.slug));
}
