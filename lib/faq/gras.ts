// Gras dans les reponses (29 dec. 2026) : un passage entre deux doubles
// etoiles (**ainsi**) s'affiche en gras. C'est la seule mise en forme admise.
// Google, l'IA et les e-mails recoivent le texte sans les etoiles.
export type Morceau = { texte: string; gras: boolean };

const GRAS = /\*\*([^*]+)\*\*/g;

/** Coupe un texte en morceaux normaux et gras. Une etoile seule reste telle quelle. */
export function morceauxGras(texte: string): Morceau[] {
  const out: Morceau[] = [];
  let fin = 0;
  for (const m of texte.matchAll(GRAS)) {
    if (m.index > fin) out.push({ texte: texte.slice(fin, m.index), gras: false });
    out.push({ texte: m[1], gras: true });
    fin = m.index + m[0].length;
  }
  if (fin < texte.length) out.push({ texte: texte.slice(fin), gras: false });
  return out;
}

/** Le meme texte, sans les etoiles. */
export function sansGras(texte: string): string {
  return texte.replace(GRAS, "$1");
}

/** Texte continu pour Google (FAQPage) : sans etoiles ni retours a la ligne. */
export function reponsePourGoogle(texte: string): string {
  return sansGras(texte).replace(/\s*\n+\s*/g, " ");
}
