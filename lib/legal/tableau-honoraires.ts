// Tarifs de la page Honoraires en tableau (27 dec. 2026). Les lignes sont
// DEDUITES des phrases de lib/legal/honoraires.ts, seule source des montants :
// « Mandat Simple : 5 % HT du prix net vendeur. » donne le libelle « Mandat
// Simple » et le montant « 5 % HT du prix net vendeur ». Rien n'est recopie.
export interface LigneTarif {
  libelle: string;
  montant: string;
  note?: string;
}

/** Phrases a mettre en tableau : rang de la section, puis rangs de ses phrases (memes rangs en fr, en, de). */
export const TARIFS_EN_TABLEAU: Readonly<Record<number, readonly number[]>> = {
  0: [0, 1, 2, 3],
  1: [0, 1, 2],
  2: [1],
  3: [0, 1],
  4: [1, 2, 3, 4],
};

/** Points et parentheses des abreviations : jamais une fin de phrase ni un debut de note. */
const PROTEGER: [RegExp, string][] = [
  [/\(excl\. VAT\)/g, "\u0001excl\u0002 VAT\u0003"],
  [/excl\.(?=\sVAT)/g, "excl\u0002"],
  [/zzgl\. /g, "zzgl\u0002 "],
  [/(\d)\. /g, "$1\u0002 "],
];
const proteger = (s: string) => PROTEGER.reduce((t, [de, vers]) => t.replace(de, vers), s);
const rendre = (s: string) => s.replace(/\u0001/g, "(").replace(/\u0002/g, ".").replace(/\u0003/g, ")").trim();
const sansPoint = (s: string) => (/MwSt\.$/.test(s) ? s : s.replace(/\.$/, ""));
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function lignesTarif(paragraphe: string): LigneTarif[] {
  const lignes: LigneTarif[] = [];
  for (const phrase of proteger(paragraphe).split(/(?<=\.)\s+(?=\p{Lu})/u)) {
    const m = phrase.match(/^(.+?)\s?:\s+(.+)$/);
    const derniere = lignes[lignes.length - 1];
    if (!m) {
      if (derniere) derniere.note = [derniere.note, rendre(phrase)].filter(Boolean).join(" ");
      continue;
    }
    // Le montant s'arrete a la premiere precision : virgule, parenthese ou deux-points.
    const [, montant, reste = ""] = m[2].match(/^(.+?)(?:(?:,\s|\s?:\s|\s(?=\())(.+))?$/)!;
    const note = rendre(reste).replace(/^\((.+)\)\.?$/, "$1.");
    lignes.push({ libelle: rendre(m[1]), montant: majuscule(sansPoint(rendre(montant))), ...(note ? { note: majuscule(note) } : {}) });
  }
  return lignes;
}
