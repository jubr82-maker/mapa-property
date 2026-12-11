// Espace conformite (dec. 2026) : lecture d'un modele texte de
// docs/conformite/modeles (format texte simple : titres numerotes,
// paragraphes, puces « • », cases « ☐ », tableaux encadres de tirets) et
// conversion en blocs (lib/conformite/documents/modele.ts), rendus ensuite en
// PDF a remplir et en Word par les memes moteurs que les documents client.
//
// Pre-remplissage : `valeurs` donne la valeur d'un champ d'apres son libelle
// (« Approuvee par » -> nom du gerant), et d'une cellule a remplir d'apres le
// libelle de sa ligne (« Nombre de ventes » -> 14). Fichier pur.
import type { Bloc, Champ, Colonne, Document } from "@/lib/conformite/documents/modele";

export type Valeurs = Record<string, string | null | undefined>;

/** Libelle normalise : minuscules, sans accent, espaces resserres, sans « : » final. */
export function cleLibelle(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[:\s]+$/g, "").replace(/\s+/g, " ").trim();
}

const CASE = "☐";
const LIGNE_TIRETS = /^\s*-{3,}(\s+-{3,})*\s*$/;
const SECTION = /^(\d{1,2}|[A-H]|Annexe|Sources)\.\s+\S/;

/** Debut de chaque colonne d'apres une ligne de tirets segmentee. */
function colonnesDe(ligne: string): number[] {
  return [...ligne.matchAll(/-{3,}/g)].map((m) => m.index!);
}

function cellules(ligne: string, debuts: number[]): string[] {
  return debuts.map((d, k) => ligne.slice(d, k + 1 < debuts.length ? debuts[k + 1] : undefined).trim());
}

type TableauLu = { entete: string[] | null; lignes: string[][]; largeurs: number[] };

/** Tableau entre deux lignes de tirets ; renvoie aussi l'indice de la ligne suivante. */
function lireTableau(l: string[], i: number): { t: TableauLu; suite: number } {
  const premiere = l[i];
  let j = i + 1;
  let enteteBrut: string[] = [];
  let debuts: number[];
  let fin: number;
  if (colonnesDe(premiere).length > 1) {
    debuts = colonnesDe(premiere);
  } else {
    // Ligne continue : entete jusqu'a la ligne segmentee (ou fin du tableau).
    while (j < l.length && !LIGNE_TIRETS.test(l[j])) enteteBrut.push(l[j++]);
    if (j < l.length && colonnesDe(l[j]).length > 1) {
      debuts = colonnesDe(l[j]);
      j++;
    } else {
      // Tableau a une colonne sans separateur : tout est corps.
      debuts = [colonnesDe(premiere)[0] ?? 0];
      const corps = enteteBrut;
      enteteBrut = [];
      return { t: { entete: null, lignes: corps.filter((x) => x.trim()).map((x) => [x.trim()]), largeurs: [1] }, suite: j + 1 };
    }
  }
  const largeurs = debuts.map((d, k) => (k + 1 < debuts.length ? debuts[k + 1] - d : Math.max(10, (l[j - 1] ?? "").length - d)));
  const corps: string[] = [];
  while (j < l.length && !LIGNE_TIRETS.test(l[j])) corps.push(l[j++]);
  fin = j + 1;
  const fusionner = (bloc: string[]): string[] => {
    const parties = bloc.map((x) => cellules(x, debuts));
    return debuts.map((_, k) => parties.map((p) => p[k]).filter(Boolean).join(" ").replace(/\s+/g, " ").trim());
  };
  const lignes: string[][] = [];
  let courant: string[] = [];
  for (const x of corps) {
    if (!x.trim()) {
      if (courant.length) lignes.push(fusionner(courant));
      courant = [];
    } else courant.push(x);
  }
  if (courant.length) lignes.push(fusionner(courant));
  const entete = enteteBrut.some((x) => x.trim()) ? fusionner(enteteBrut) : null;
  return { t: { entete, lignes, largeurs }, suite: fin };
}

/** Options d'une ligne « ☐ A ☐ B ☐ C » (question eventuelle avant la premiere case). */
function lireChoix(texte: string): { question: string | null; options: string[] } | null {
  const i = texte.indexOf(CASE);
  if (i < 0) return null;
  const question = texte.slice(0, i).trim() || null;
  const options = texte.slice(i).split(CASE).map((x) => x.trim()).filter(Boolean);
  return options.length ? { question, options } : null;
}

const code = (s: string, k: number) => `${cleLibelle(s).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "o"}_${k}`;

/** Cellule fixe : les cases deviennent « [ ] » (lisibles dans toutes les polices). */
const fixe = (s: string) => s.replaceAll(CASE, "[ ]").replace(/\s+/g, " ").trim();

export type OptionsLecture = {
  valeurs?: Valeurs;
  /** Identifiant de depart des champs (unique dans le document). */
  prefixe?: string;
};

/** Convertit le texte d'un modele en blocs. */
export function blocsDepuisTexte(texte: string, opts: OptionsLecture = {}): { blocs: Bloc[]; interne: boolean } {
  const v = new Map(Object.entries(opts.valeurs ?? {}).map(([k, x]) => [cleLibelle(k), x ?? null]));
  const val = (libelle: string) => v.get(cleLibelle(libelle)) ?? null;
  const pre = opts.prefixe ?? "m";
  const l = texte.replace(/\r\n/g, "\n").split("\n");
  const blocs: Bloc[] = [];
  let interne = false;
  let n = 0;
  let paragraphes = 0;
  let encadreSuivant = false;
  let i = 0;
  while (i < l.length) {
    if (!l[i].trim()) {
      i++;
      continue;
    }
    if (LIGNE_TIRETS.test(l[i])) {
      const { t, suite } = lireTableau(l, i);
      i = suite;
      blocs.push(tableauEnBloc(t, `${pre}${++n}`, val));
      continue;
    }
    const morceaux: string[] = [];
    while (i < l.length && l[i].trim() && !LIGNE_TIRETS.test(l[i])) morceaux.push(l[i++].trim());
    const p = morceaux.join(" ").replace(/\s+/g, " ").trim();
    paragraphes++;

    if (paragraphes === 1) {
      blocs.push({ t: "titre", texte: p });
      continue;
    }
    if (p === "DOCUMENT INTERNE CONFIDENTIEL") {
      interne = true;
      encadreSuivant = true;
      continue;
    }
    if (encadreSuivant) {
      encadreSuivant = false;
      blocs.push({ t: "encadre", texte: p });
      continue;
    }
    if (paragraphes === 2 && !SECTION.test(p)) {
      blocs.push({ t: "sous_titre", texte: p });
      continue;
    }
    if (SECTION.test(p) && morceaux.length === 1 && p.length <= 90 && !/[.;]$/.test(p.replace(/^\S+\.\s+/, ""))) {
      blocs.push({ t: "section", texte: p });
      continue;
    }
    if (p.startsWith("• ")) {
      const items = p.split(/(?:^|\s)•\s+/).map((x) => x.trim()).filter(Boolean);
      const dernier = blocs[blocs.length - 1];
      if (dernier?.t === "liste" && !dernier.numerotee) dernier.items.push(...items);
      else blocs.push({ t: "liste", items });
      continue;
    }
    const choix = lireChoix(p);
    if (choix) {
      let question = choix.question;
      const dernier = blocs[blocs.length - 1];
      // « Activites exercees : » suivi d'une ligne de cases : une seule question.
      if (!question && dernier?.t === "champs" && dernier.champs.length === 1 && dernier.champs[0].lignes === 3) {
        question = dernier.champs[0].libelle;
        blocs.pop();
      }
      const id = `${pre}${++n}`;
      blocs.push({ t: "choix", id, question: question ?? undefined, options: choix.options.map((o, k) => ({ code: code(o, k), libelle: o })) });
      continue;
    }
    if (/\s:$/.test(p) && p.length <= 80) {
      // « Justification : » : zone a remplir.
      const libelle = p.replace(/\s*:$/, "");
      blocs.push({ t: "champs", colonnes: 1, champs: [{ id: `${pre}${++n}`, libelle, valeur: val(libelle), lignes: 3 }] });
      continue;
    }
    blocs.push({ t: "paragraphe", texte: p });
  }
  return { blocs, interne };
}

/**
 * Tableau du modele en bloc :
 *  - 4 colonnes libelle / valeur / libelle / valeur (entete compris) : champs ;
 *  - sinon tableau : colonne vide -> a remplir, colonne de cases -> cases,
 *    sinon texte fixe.
 */
function tableauEnBloc(t: TableauLu, id: string, val: (libelle: string) => string | null): Bloc {
  const toutes = [...(t.entete ? [t.entete] : []), ...t.lignes];
  const nb = t.largeurs.length;
  const estPaires = nb === 4 && toutes.every((r) => r[0] && r[2] !== undefined) && toutes.every((r) => !r[1].includes(CASE) && !(r[3] ?? "").includes(CASE));
  if (estPaires) {
    const champs: Champ[] = [];
    let k = 0;
    for (const r of toutes) {
      for (const [lib, valeur] of [[r[0], r[1]], [r[2], r[3]]] as const) {
        if (!lib) continue;
        champs.push({ id: `${id}_${k++}`, libelle: lib, valeur: val(lib) ?? (valeur || null) });
      }
    }
    return { t: "champs", colonnes: 2, champs };
  }
  if (nb === 2 && !t.entete && t.lignes.every((r) => r[0])) {
    // Deux colonnes sans entete : libelle et valeur.
    return { t: "champs", colonnes: 1, champs: t.lignes.map((r, k) => ({ id: `${id}_${k}`, libelle: r[0], valeur: val(r[0]) ?? (r[1] || null) })) };
  }
  const corps = t.lignes;
  const colonnes: Colonne[] = t.largeurs.map((largeur, k) => {
    const vals = corps.map((r) => r[k] ?? "");
    const type: Colonne["type"] = vals.every((x) => x === "") ? "texte" : vals.every((x) => x === CASE) ? "case" : "fixe";
    return { libelle: t.entete?.[k] ?? "", largeur, type };
  });
  const lignes = corps.map((r) =>
    colonnes.map((c, k) => {
      if (c.type === "case") return "";
      if (c.type === "texte") return val(r[0] ?? "");
      return fixe(r[k] ?? "");
    }),
  );
  return { t: "tableau", id, colonnes, lignes };
}

/** Morceau du texte entre deux titres de section (le premier inclus, le second exclu). */
export function extraitEntre(texte: string, debut: RegExp, fin: RegExp): string {
  const l = texte.split("\n");
  const a = l.findIndex((x) => debut.test(x));
  if (a < 0) return "";
  const b = l.findIndex((x, k) => k > a && fin.test(x));
  return l.slice(a, b < 0 ? undefined : b).join("\n");
}

export function documentDepuisTexte(titre: string, texte: string, opts: OptionsLecture = {}): Document {
  const { blocs, interne } = blocsDepuisTexte(texte, opts);
  return { titre, langue: "fr", blocs, interne };
}
