// Audit A44 (28 dec. 2026) : un document qui contient encore un texte a valider
// (phrase entre crochets, « a valider », « base de travail »...) n'est JAMAIS
// cree. La garde est appelee par ce qui fabrique les fichiers : rendrePdf et
// rendreDocx (documents client et conformite), value-opinion-pdf (avis de
// valeur et repere de la commune). Envoi, pack, telechargement et tout chemin
// futur passent donc par elle. Un nouveau createur de document doit l'appeler.
// Volontairement stricte : un mot isole (« draft », « a preciser »,
// « to be confirmed ») ne bloque pas, une marque de brouillon bloque.

const mot = (motif: string) => `(?<!\\p{L})(?:${motif})(?!\\p{L})`;
/** Marque placee au debut d'un texte ou apres « : » ou « ( » : « les documents a completer » reste permis. */
const marque = (motif: string) => `(?:^|[:(])\\s*(?:${motif})(?!\\p{L})`;

const MOTIFS = new RegExp(
  [
    // Phrase entre crochets ; une case vide « [ ] » ou « [x] » n'en est pas une.
    "\\[[^\\[\\]]*\\p{L}{3}[^\\[\\]]*\\]",
    mot("[àa]\\s+valider|base\\s+de\\s+travail|(?:texte|phrase|version)s?\\s+provisoires?"),
    marque("[àa]\\s+compl[ée]ter"),
    mot("to\\s+be\\s+validated|working\\s+draft|placeholder|(?:draft|provisional)\\s+(?:text|wording|version)"),
    marque("to\\s+be\\s+completed"),
    mot("zu\\s+validieren|noch\\s+zu\\s+(?:ergänzen|bestätigen|prüfen)|arbeitsvorlage|arbeitsfassung|textentwurf|platzhalter|vorläufige[rs]?\\s+(?:text|fassung|version)"),
    mot("ze\\s+validéieren"),
  ].join("|"),
  "iu",
);
const estProvisoire = (s: string) => MOTIFS.test(s) || /\bTODO\b/.test(s);

/** Tous les textes provisoires trouves dans des valeurs (textes, listes, objets), sans doublon. */
export function textesProvisoires(...sources: unknown[]): string[] {
  const vus = new Set<string>();
  const lire = (x: unknown): void => {
    if (typeof x === "string") {
      if (estProvisoire(x.normalize("NFC"))) vus.add(x);
    } else if (x && typeof x === "object") Object.values(x).forEach(lire);
  };
  sources.forEach(lire);
  return [...vus];
}

/** Document refuse : il contient un texte a valider. `texte` : a montrer a l'admin. */
export class TexteProvisoire extends Error {
  readonly texte: string;
  constructor(readonly textes: string[]) {
    const texte = textes.map((t) => (t.length > 300 ? `${t.slice(0, 300)}...` : t)).join(" / ");
    super(`texte provisoire : ${texte}`);
    this.name = "TexteProvisoire";
    this.texte = texte;
  }
}

/** Arrete la creation du document si un de ses textes est provisoire. */
export function exigerTexteDefinitif(...sources: unknown[]): void {
  const textes = textesProvisoires(...sources);
  if (textes.length) throw new TexteProvisoire(textes);
}

/** Resultat de `creer`, ou le texte provisoire qui l'a arrete. Toute autre erreur continue. */
export async function siDefinitif<T>(creer: () => Promise<T>): Promise<{ ok: true; valeur: T } | { ok: false; erreur: "texte_provisoire"; texte: string }> {
  try {
    return { ok: true, valeur: await creer() };
  } catch (e) {
    if (e instanceof TexteProvisoire) return { ok: false, erreur: "texte_provisoire", texte: e.texte };
    throw e;
  }
}
