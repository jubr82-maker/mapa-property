// Chantier 2A (dec. 2026) : normalisation et ressemblance des noms, pour la
// detection des doublons du CRM et le filtrage des listes de sanctions.
// Fonctions pures, sans reseau : le nom compare ne sort jamais du serveur.
//
// Normalisation : accents retires (y compris ß, æ, ø, ł), majuscules, traits
// d'union, apostrophes et ponctuation remplaces par des espaces, mots tries
// (l'ordre « nom prenom » ou « prenom nom » ne compte plus), particules
// courtes gardees (elles font partie du nom : « VAN », « DE »).

const SPECIAUX: Record<string, string> = {
  ß: "ss", ẞ: "SS", æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", ø: "o", Ø: "O", ł: "l", Ł: "L", đ: "d", Đ: "D", þ: "th", Þ: "TH", ı: "i",
};

/** Texte en majuscules sans accent, mots separes par une espace. */
export function sansAccents(s: string): string {
  return String(s ?? "")
    .replace(/[ßẞæÆœŒøØłŁđĐþÞı]/g, (c) => SPECIAUX[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/** Mots du nom normalises (ordre d'origine). */
export function motsDuNom(s: string): string[] {
  return sansAccents(s).split(" ").filter(Boolean);
}

/**
 * Audit I197 (28 dec. 2026) : le nom peut-il etre compare aux listes de
 * sanctions ? Faux si une lettre n'est pas latine (cyrillique, arabe, grec,
 * chinois...) ou n'a pas d'equivalent A-Z connu, ou s'il ne reste aucun mot de
 * deux signes (vide, initiales seules) : la comparaison ne trouverait jamais
 * rien, et « aucune correspondance » serait faux.
 */
export function nomLisible(s: string): boolean {
  const lettres = String(s ?? "")
    .replace(/[ßẞæÆœŒøØłŁđĐþÞı]/g, (c) => SPECIAUX[c] ?? c)
    .normalize("NFKD")
    // Signes qui accompagnent une lettre (accents, apostrophe modificative).
    .replace(/[\p{M}\p{Lm}]/gu, "");
  if (/[^A-Za-z]/.test(lettres.replace(/[^\p{L}]/gu, ""))) return false;
  return motsDuNom(s).some((m) => m.length > 1);
}

/** Forme normalisee : mots tries, separes par une espace. */
export function normaliserNom(s: string): string {
  return motsDuNom(s).sort().join(" ");
}

/**
 * Variantes normalisees d'un nom : forme triee, forme sans espace (noms
 * colles « VANDERBERG » / « VAN DER BERG »), et forme sans les mots d'une
 * lettre (initiales).
 */
export function variantesNom(s: string): string[] {
  const mots = motsDuNom(s);
  if (!mots.length) return [];
  const out = new Set<string>();
  out.add([...mots].sort().join(" "));
  out.add(mots.join(""));
  const sansInitiales = mots.filter((m) => m.length > 1);
  if (sansInitiales.length && sansInitiales.length !== mots.length) out.add(sansInitiales.sort().join(" "));
  return [...out];
}

/** Distance de Jaro-Winkler (0 a 1). */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return a.length ? 1 : 0;
  if (!a.length || !b.length) return 0;
  const fenetre = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aVu = new Array<boolean>(a.length).fill(false);
  const bVu = new Array<boolean>(b.length).fill(false);
  let communs = 0;
  for (let i = 0; i < a.length; i++) {
    const debut = Math.max(0, i - fenetre);
    const fin = Math.min(i + fenetre + 1, b.length);
    for (let j = debut; j < fin; j++) {
      if (bVu[j] || a[i] !== b[j]) continue;
      aVu[i] = true;
      bVu[j] = true;
      communs++;
      break;
    }
  }
  if (!communs) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aVu[i]) continue;
    while (!bVu[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const jaro = (communs / a.length + communs / b.length + (communs - transpositions / 2) / communs) / 3;
  let prefixe = 0;
  while (prefixe < 4 && prefixe < a.length && prefixe < b.length && a[prefixe] === b[prefixe]) prefixe++;
  return jaro + prefixe * 0.1 * (1 - jaro);
}

/**
 * Ressemblance de deux noms (0 a 1), insensible aux accents, a la casse, a
 * l'ordre des mots et aux traits d'union. Combine la comparaison des formes
 * triees (egalite) et la meilleure association mot a mot : un mot trop
 * different ne compte pas, un prenom en plus ou en moins penalise peu.
 */
export function ressemblance(a: string, b: string): number {
  const ma = motsDuNom(a);
  const mb = motsDuNom(b);
  if (!ma.length || !mb.length) return 0;
  const ta = [...ma].sort().join(" ");
  const tb = [...mb].sort().join(" ");
  if (ta === tb || ma.join("") === mb.join("")) return 1;
  // Association mot a mot : chaque mot du nom le plus court avec son meilleur
  // correspondant dans l'autre nom.
  const [court, long] = ma.length <= mb.length ? [ma, mb] : [mb, ma];
  const restants = [...long];
  let total = 0;
  for (const m of court) {
    let meilleur = 0;
    let idx = -1;
    restants.forEach((r, i) => {
      const s = jaroWinkler(m, r);
      if (s > meilleur) {
        meilleur = s;
        idx = i;
      }
    });
    // Mot trop different : ne compte pas (deux noms sans rapport restent bas).
    total += meilleur >= 0.75 ? meilleur : 0;
    if (idx >= 0) restants.splice(idx, 1);
  }
  const motAMot = total / court.length;
  // Mots manquants : legere penalite (3 % par mot).
  const penalite = Math.min(0.15, (long.length - court.length) * 0.03);
  return Math.max(0, Math.min(1, motAMot - penalite));
}

/** Meilleure ressemblance entre un nom et une liste de variantes deja normalisees. */
export function meilleureRessemblance(nom: string, variantes: readonly string[]): number {
  let max = 0;
  for (const v of variantes) {
    const s = ressemblance(nom, v);
    if (s > max) max = s;
    if (max === 1) break;
  }
  return max;
}
