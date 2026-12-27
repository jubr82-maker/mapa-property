// Fichier de prix par commune de l'Observatoire de l'Habitat, telecharge a la
// main par Julien (A4, 27 dec. 2026). Lecture seulement : le resultat est
// montre avant d'etre enregistre. Module pur, sans reseau.
import { nomOfficiel, normaliserCommune } from "@/lib/data/observatoire-appartements";
import { findOfficialCommune } from "@/lib/estimation/coverage";
import type { GenrePrix } from "@/lib/estimation/prix-reference";
import { lireNombre } from "@/lib/pilotage/prix-annonces";

export type LigneOfficielle = { commune: string; prix: number };
export type LectureOfficielle =
  | { ok: true; lignes: LigneOfficielle[]; inconnues: string[]; sansPrix: number; colonne: string }
  | { ok: false; erreur: "colonnes" | "aucune_commune" };

/** Bornes de vraisemblance : au m2, ou a l'are pour un terrain. */
const BORNES: Record<GenrePrix, [number, number]> = { appartement: [1000, 40_000], vefa: [1000, 40_000], maison: [1000, 40_000], terrain: [1000, 1_000_000] };

const estNeuf = (c: string) => /vefa|futur|achevement|construction|neuf/.test(c);

/** `tableau` : toutes les lignes de la feuille, titres compris. */
export function lirePrixOfficiels(tableau: readonly string[][], genre: GenrePrix): LectureOfficielle {
  const net = (c: unknown) => normaliserCommune(String(c ?? "")).replace(/²/g, "2");
  const estPrix = (c: string) => /prix/.test(c) && (genre === "terrain" ? /\bares?\b/.test(c) : /m ?2|metre carre/.test(c));
  for (let i = 0; i < Math.min(40, tableau.length); i++) {
    const titres = tableau[i].map(net);
    const cCommune = titres.findIndex((c) => /^communes?$/.test(c));
    const prix = titres.map((c, k) => ({ c, k })).filter((x) => estPrix(x.c));
    if (cCommune < 0 || !prix.length) continue;
    // Deux colonnes de prix (existants et neufs) : celle du genre choisi.
    const choix = genre === "vefa" ? prix.find((x) => estNeuf(x.c)) : genre === "appartement" ? prix.find((x) => !estNeuf(x.c)) : prix[0];
    if (!choix) return { ok: false, erreur: "colonnes" };
    const lignes = new Map<string, number>();
    const inconnues: string[] = [];
    let sansPrix = 0;
    for (const l of tableau.slice(i + 1)) {
      const brut = String(l[cCommune] ?? "").trim();
      if (!brut) continue;
      const commune = findOfficialCommune(brut) ?? findOfficialCommune(nomOfficiel(brut));
      if (!commune) {
        if (inconnues.length < 30 && brut.length <= 80) inconnues.push(brut);
        continue;
      }
      const p = lireNombre(String(l[choix.k] ?? ""));
      if (p === null || p < BORNES[genre][0] || p > BORNES[genre][1]) sansPrix++;
      else if (!lignes.has(commune)) lignes.set(commune, Math.round(p));
    }
    if (!lignes.size) return { ok: false, erreur: "aucune_commune" };
    return { ok: true, lignes: [...lignes].map(([commune, p]) => ({ commune, prix: p })), inconnues, sansPrix, colonne: String(tableau[i][choix.k]).replace(/\s+/g, " ").trim().slice(0, 120) };
  }
  return { ok: false, erreur: "colonnes" };
}
