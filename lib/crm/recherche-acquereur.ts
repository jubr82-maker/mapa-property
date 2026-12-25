// Recherche d'un acquereur, formulaire « avant-premiere » (25 dec. 2026) :
// valeurs a choix ferme, gardees dans le message de l'inscription (table
// leads, message chiffre), relues pour creer le contact. Module pur.
import { LU_COMMUNES } from "@/lib/geo/lu-localities";
import { placeKey, type LuPlace } from "@/lib/geo/lu-place-match";
import { CHAMBRES_MAX, DELAIS_ACQUEREUR, LIEUX_MAX, PROJETS_ACQUEREUR, TYPES_ACQUEREUR } from "@/lib/crm/recherche-choix";


export type RechercheAcquereur = {
  projet: (typeof PROJETS_ACQUEREUR)[number];
  types: (typeof TYPES_ACQUEREUR)[number][];
  lieux: { name: string; commune: string }[];
  budget: number;
  chambres: number;
  delai: (typeof DELAIS_ACQUEREUR)[number];
};

const dans = <T extends string>(l: readonly T[], v: unknown): v is T => (l as readonly unknown[]).includes(v);

/** Tout est controle cote serveur : lieux du registre officiel seulement (`places`). Null : refuse. */
export function lireRecherche(v: unknown, places: readonly LuPlace[]): RechercheAcquereur | null {
  const x = (v ?? {}) as Record<string, unknown>;
  if (!dans(PROJETS_ACQUEREUR, x.projet) || !dans(DELAIS_ACQUEREUR, x.delai)) return null;
  if (!Array.isArray(x.types) || !x.types.length || !x.types.every((t) => dans(TYPES_ACQUEREUR, t))) return null;
  if (!Array.isArray(x.lieux) || !x.lieux.length || x.lieux.length > LIEUX_MAX) return null;
  const lieux: RechercheAcquereur["lieux"] = [];
  for (const l of x.lieux as { name?: unknown; commune?: unknown }[]) {
    const p = places.find((q) => q.name === l?.name && q.commune === l?.commune);
    if (!p) return null;
    if (!lieux.some((q) => q.name === p.name && q.commune === p.commune)) lieux.push({ name: p.name, commune: p.commune });
  }
  const entier = (n: unknown, min: number, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
  if (!entier(x.budget, x.projet === "achat" ? 10_000 : 100, 50_000_000) || !entier(x.chambres, 0, CHAMBRES_MAX)) return null;
  return { projet: x.projet, types: [...new Set(x.types as RechercheAcquereur["types"])], lieux, budget: x.budget, chambres: x.chambres, delai: x.delai };
}

const MARQUE = "[CRITERES] ";
export const ligneCriteres = (r: RechercheAcquereur) => `${MARQUE}${JSON.stringify(r)}`;

/** Criteres relus dans le message d'une inscription ; null pour les anciennes (texte libre). */
export function criteresDuMessage(message: string | null | undefined, places: readonly LuPlace[]): RechercheAcquereur | null {
  const l = String(message ?? "").split("\n").find((x) => x.startsWith(MARQUE));
  if (!l) return null;
  try { return lireRecherche(JSON.parse(l.slice(MARQUE.length)), places); } catch { return null; }
}

const COMMUNES = new Map(LU_COMMUNES.map((c) => [placeKey(c.name), c.name]));
/** Communes de la fiche contact (liste fermee de l'admin) ; quartier de la Ville : Luxembourg. */
export function communesDe(r: RechercheAcquereur): string[] {
  return [...new Set(r.lieux.map((l) => COMMUNES.get(placeKey(l.commune))).filter((c): c is string => Boolean(c)))];
}
