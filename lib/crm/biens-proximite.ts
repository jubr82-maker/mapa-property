// Biens qui correspondent a une recherche : lieu d'abord (13 dec. 2026).
// Une recherche par communes ou localites ne propose QUE les biens situes a
// RAYON_RECHERCHE_KM au plus de l'une d'elles, ou dans une commune cherchee
// (une localite appartient a sa commune : « Steinfort » trouve Hagen,
// Kleinbettingen et Grass). Un bien sans coordonnees connues est exclu et
// compte a part. Le score sur 100 (lib/crm/contacts-outils.ts, scoreBien)
// classe ensuite les biens retenus. Serveur seulement (referentiels lourds) :
// importe par lib/crm/contacts.ts et des composants serveur, jamais client.
import { haversineKm, LOCALITIES } from "@/lib/geo/luxembourg-communes";
import { LU_COMMUNES, LU_LOCALITIES, LU_QUARTIERS } from "@/lib/geo/lu-localities";
import { INTL_CITY_CENTROIDS } from "@/lib/communes-lu-centroids";
import { codePaysDepuisNom } from "@/lib/geo/pays";

/** Rayon de recherche autour de chaque commune ou localite cherchee, en km. Seul reglage. */
export const RAYON_RECHERCHE_KM = 8;

export type Point = { lat: number; lng: number };

const cle = (s: string | null | undefined) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-_'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Index construits une fois : coordonnees des localites (GeoNames), commune
// officielle de chaque localite (CACLR), communes, quartiers de la Ville.
let index: {
  coords: Map<string, Point>;
  communeDe: Map<string, string>;
  communes: Map<string, string>;
  centreCommune: Map<string, Point>;
  intl: Map<string, Point>;
} | null = null;

function idx() {
  if (index) return index;
  const coords = new Map<string, Point>();
  // Nom exact, sans recherche par debut de nom (jamais un faux lieu proche).
  const pop = new Map<string, number>();
  for (const l of LOCALITIES) {
    for (const n of new Set([l.name, l.asciiname, ...l.alternateNames])) {
      const k = cle(n);
      if (!k) continue;
      // Nom principal prioritaire ; a nom egal, la localite la plus peuplee.
      const principal = cle(l.name) === k || cle(l.asciiname) === k;
      const score = (principal ? 1e9 : 0) + l.population;
      if ((pop.get(k) ?? -1) < score) {
        pop.set(k, score);
        coords.set(k, { lat: l.lat, lng: l.lng });
      }
    }
  }
  const communes = new Map(LU_COMMUNES.map((c) => [cle(c.name), c.name]));
  const communeDe = new Map<string, string>();
  for (const l of LU_LOCALITIES) if (!communeDe.has(cle(l.name))) communeDe.set(cle(l.name), l.commune);
  for (const q of LU_QUARTIERS) if (!communeDe.has(cle(q.name))) communeDe.set(cle(q.name), q.commune);
  for (const [k, name] of communes) communeDe.set(k, name);
  // Centre d'une commune : sa localite du meme nom, sinon la moyenne de ses localites situees.
  const centreCommune = new Map<string, Point>();
  for (const [k, name] of communes) {
    const meme = coords.get(k);
    if (meme) {
      centreCommune.set(cle(name), meme);
      continue;
    }
    const pts = LU_LOCALITIES.filter((l) => l.commune === name).map((l) => coords.get(cle(l.name))).filter((p): p is Point => !!p);
    if (pts.length) centreCommune.set(cle(name), { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length });
  }
  const intl = new Map(Object.entries(INTL_CITY_CENTROIDS).map(([k, v]) => [cle(k), { lat: v.lat, lng: v.lon }]));
  index = { coords, communeDe, communes, centreCommune, intl };
  return index;
}

/** Code pays ISO d'un bien ou d'un lieu (« LU », « Luxembourg », « France »...), inconnu : null. */
export function codePays(v: string | null | undefined): string | null {
  return codePaysDepuisNom(v);
}

/** Lieu cherche : commune officielle (si c'est une commune ou une localite du Luxembourg) et point. */
export type LieuCherche = { nom: string; commune: string | null; estCommune: boolean; point: Point | null; pays: string | null };

export function lieuCherche(nom: string): LieuCherche {
  const I = idx();
  const k = cle(nom);
  const estCommune = I.communes.has(k);
  const commune = I.communeDe.get(k) ?? null;
  const point = I.coords.get(k) ?? (estCommune ? I.centreCommune.get(k) ?? null : null) ?? (commune ? I.centreCommune.get(cle(commune)) ?? null : null);
  if (commune || point) return { nom, commune, estCommune, point, pays: "LU" };
  const intl = I.intl.get(k) ?? null;
  return { nom, commune: null, estCommune: false, point: intl, pays: null };
}

/**
 * Localite dont le nom existe dans deux communes (Hostert, a Niederanven et a
 * Rambrouch) : celle qui est la plus proche du centre de la commune du bien
 * (2 janv. 2027). Nom unique ou commune inconnue : null.
 */
function pointHomonyme(ville: string, commune: string | null): Point | null {
  const centre = commune ? idx().centreCommune.get(cle(commune)) : undefined;
  if (!centre || new Set(LU_LOCALITIES.filter((l) => cle(l.name) === ville).map((l) => l.commune)).size < 2) return null;
  const km = (p: Point) => haversineKm(centre.lat, centre.lng, p.lat, p.lng);
  const memes = LOCALITIES.filter((l) => cle(l.name) === ville || cle(l.asciiname) === ville).sort((a, b) => km(a) - km(b));
  return memes.length ? { lat: memes[0].lat, lng: memes[0].lng } : null;
}

export type BienSitue = { pays: string | null; commune: string | null; point: Point | null };

/**
 * Situe un bien : par sa localite, sinon par sa commune. Un bien d'un autre
 * pays n'est situe que par une ville connue de ce pays (jamais par un nom
 * luxembourgeois homonyme).
 */
export function situerBien(b: { ville: string | null; commune: string | null; pays?: string | null }): BienSitue {
  const I = idx();
  const pays = codePays(b.pays ?? null);
  if (pays && pays !== "LU") {
    return { pays, commune: null, point: I.intl.get(cle(b.ville)) ?? I.intl.get(cle(b.commune)) ?? null };
  }
  const kv = cle(b.ville);
  const kc = cle(b.commune);
  const commune = (kc && I.communeDe.get(kc)) || (kv && I.communeDe.get(kv)) || null;
  const point = (kv && (pointHomonyme(kv, commune) ?? I.coords.get(kv))) || (kc && (I.coords.get(kc) ?? I.centreCommune.get(kc))) || (commune ? I.centreCommune.get(cle(commune)) : undefined) || null;
  return { pays: pays ?? (commune || point ? "LU" : null), commune, point };
}

export type VerdictLieu = { retenu: true; distance_km: number | null } | { retenu: false; motif: "loin" | "non_situe" | "autre_pays" };

/**
 * Verdict de lieu d'un bien pour une recherche. Sans lieu cherche : retenu
 * (seul le pays compte). memePays (coche par defaut) : un bien d'un autre
 * pays que ceux de la recherche (Luxembourg par defaut) est exclu.
 */
export function verdictLieu(lieux: readonly LieuCherche[], bien: BienSitue, opts: { memePays: boolean; rayonKm?: number }): VerdictLieu {
  const rayon = opts.rayonKm ?? RAYON_RECHERCHE_KM;
  if (opts.memePays) {
    const paysRecherche = new Set(lieux.map((l) => l.pays).filter((p): p is string => !!p));
    if (!paysRecherche.size) paysRecherche.add("LU");
    if (bien.pays && !paysRecherche.has(bien.pays)) return { retenu: false, motif: "autre_pays" };
  }
  if (!lieux.length) return { retenu: true, distance_km: null };
  const distances = bien.point ? lieux.filter((l) => l.point).map((l) => haversineKm(l.point!.lat, l.point!.lng, bien.point!.lat, bien.point!.lng)) : [];
  const plusPres = distances.length ? Math.min(...distances) : null;
  const arrondi = plusPres === null ? null : Math.round(plusPres * 10) / 10;
  // Une localite appartient a sa commune : retenue quelle que soit la distance.
  if (bien.commune && lieux.some((l) => l.estCommune && l.commune === bien.commune)) return { retenu: true, distance_km: arrondi };
  if (!bien.point) return { retenu: false, motif: "non_situe" };
  if (plusPres !== null && plusPres <= rayon) return { retenu: true, distance_km: arrondi };
  return { retenu: false, motif: "loin" };
}
