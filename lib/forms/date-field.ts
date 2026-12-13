// Logique pure du champ de date de l'admin (components/ui/DateField.tsx,
// 13 dec. 2026) : trois cases JJ, MM, AAAA, valeur AAAA-MM-JJ.

export type PartiesDate = { j: string; m: string; a: string };

const VIDE: PartiesDate = { j: "", m: "", a: "" };

/** « 1980-03-12 » -> cases ; toute autre valeur -> cases vides. */
export function depuisIso(v: string | null | undefined): PartiesDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? "").trim());
  return m ? { j: m[3], m: m[2], a: m[1] } : { ...VIDE };
}

/** Date reelle du calendrier (31/02 refuse, annees bissextiles comprises). */
export function dateExiste(a: number, m: number, j: number): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(m) || !Number.isInteger(j)) return false;
  if (a < 1000 || a > 9999 || m < 1 || m > 12 || j < 1) return false;
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

/** Cases -> « AAAA-MM-JJ », ou vide si incomplete ou impossible. */
export function versIso(p: PartiesDate): string {
  if (p.j.length < 1 || p.m.length < 1 || p.a.length !== 4) return "";
  const j = Number(p.j);
  const m = Number(p.m);
  const a = Number(p.a);
  if (!dateExiste(a, m, j)) return "";
  return `${p.a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
}

export type EtatDate = "vide" | "incomplete" | "impossible" | "avant_min" | "apres_max" | "ok";

/** Etat de la saisie, avec les regles min et max (AAAA-MM-JJ) du champ. */
export function controleDate(p: PartiesDate, regles: { min?: string; max?: string } = {}): EtatDate {
  if (!p.j && !p.m && !p.a) return "vide";
  if (!p.j || !p.m || p.a.length !== 4) return "incomplete";
  const iso = versIso(p);
  if (!iso) return "impossible";
  if (regles.min && iso < regles.min) return "avant_min";
  if (regles.max && iso > regles.max) return "apres_max";
  return "ok";
}

/**
 * Frappe dans une case : chiffres seulement, longueur bornee, et passage a
 * la case suivante apres 2 chiffres (jour, mois), ou des un premier
 * chiffre qui ne peut pas commencer un nombre a deux chiffres : 4 a 9 pour
 * le jour, 2 a 9 pour le mois (complete par un zero).
 */
export function avancer(cle: keyof PartiesDate, brut: string): { valeur: string; suivante: boolean } {
  const chiffres = brut.replace(/\D/g, "");
  if (cle === "a") return { valeur: chiffres.slice(0, 4), suivante: false };
  const v = chiffres.slice(0, 2);
  const seuil = cle === "j" ? 4 : 2;
  if (v.length === 1 && Number(v) >= seuil) return { valeur: `0${v}`, suivante: true };
  return { valeur: v, suivante: v.length === 2 };
}

/** Texte colle : « 12/03/1980 », « 12.03.1980 », « 12-03-1980 », « 1980-03-12 ». Sinon null. */
export function lireCollage(texte: string): PartiesDate | null {
  const s = String(texte ?? "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return { j: m[3].padStart(2, "0"), m: m[2].padStart(2, "0"), a: m[1] };
  m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(s);
  if (m) return { j: m[1].padStart(2, "0"), m: m[2].padStart(2, "0"), a: m[3] };
  return null;
}

/**
 * Touche dans une case (0 jour, 1 mois, 2 annee) : case a rejoindre, ou
 * null. Effacer dans une case vide revient a la precedente ; les fleches
 * passent d'une case a l'autre aux extremites.
 */
export function toucheCase(i: number, touche: string, valeur: string, curseur: number | null): number | null {
  if (touche === "Backspace" && valeur === "" && i > 0) return i - 1;
  if (touche === "ArrowLeft" && curseur === 0 && i > 0) return i - 1;
  if (touche === "ArrowRight" && curseur === valeur.length && i < 2) return i + 1;
  return null;
}

/** Ouvre le selecteur de date du navigateur (showPicker), sinon clic sur le champ. */
export function ouvrirSelecteur(el: { showPicker?: () => void; click: () => void }): "showPicker" | "click" {
  try {
    if (typeof el.showPicker === "function") {
      el.showPicker();
      return "showPicker";
    }
  } catch {
    // showPicker refuse (navigateur ancien, champ masque) : clic.
  }
  el.click();
  return "click";
}
