// Note de qualite d'une annonce (janv. 2027). Module pur : regles fixes, sans
// IA. Chaque point vaut pareil ; la note est « points remplis sur points
// demandes ». Un champ que la famille du bien n'utilise pas (chambres d'un
// terrain) n'est pas demande. Chaque point manquant donne une proposition et
// l'endroit exact ou le corriger.
import { familyOf, fieldVisible, isEnergyClass } from "@/lib/listing/families";
import { mainSurfaceValue } from "@/lib/listing/main-surface";
import { htmlToText } from "@/lib/listing/template-engine";
import { selectPublicImages } from "@/lib/property-images";

/** Photos demandees : bien bati, et terrain ou parking. */
export const PHOTOS_MIN = 10;
export const PHOTOS_MIN_SIMPLE = 3;
/** Mots demandes par description : la limite que la fiche signale deja. */
export const MOTS_MIN = 150;

export const LANGUES_ANNONCE = ["fr", "en", "de"] as const;
export type LangueAnnonce = (typeof LANGUES_ANNONCE)[number];
export const POINTS = ["type", "pays", "ville", "prix", "surface", "chambres", "energie", "photos", "plan", "video", "titre", "description"] as const;
export type NomPoint = (typeof POINTS)[number];

export type PhotoBien = { url: string; sort?: number | null; alt_fr?: string | null; alt_en?: string | null; alt_de?: string | null };
export type AnnonceANoter = {
  property_type?: string | null; country?: string | null; city?: string | null;
  price?: number | null; price_on_demand?: boolean | null;
  surface?: number | null; living_surface?: number | null; usable_surface?: number | null; land_surface?: number | null;
  bedrooms?: number | null; energy?: string | null; video_url?: string | null;
  title_fr?: string | null; title_en?: string | null; title_de?: string | null;
  description_fr?: string | null; description_en?: string | null; description_de?: string | null;
  photos: readonly PhotoBien[];
  /** Les textes des photos ont pu etre lus : sans eux, le plan n'est pas demande. */
  textesPhotos: boolean;
};
export type Point = { nom: NomPoint; langue: LangueAnnonce | null; ok: boolean; n: number | null; min: number | null; ancre: string };
export type Qualite = { remplis: number; demandes: number; points: Point[] };

const rempli = (v: string | null | undefined): boolean => !!v && v.trim() !== "";
const positif = (v: number | null | undefined): boolean => typeof v === "number" && v > 0;
export const mots = (html: string | null | undefined): number => htmlToText(html ?? "").split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;

/** Plan reconnu a son texte de photo : « Plan du premier etage », « Floor plan », « Grundriss ». Pas « plan de travail ». */
export const estPlan = (p: PhotoBien): boolean =>
  /^\s*plans?(?![\p{L}])(?!\s+(de\s+travail|d['’]eau))/iu.test(p.alt_fr ?? "") || /\bfloor\s?plans?\b/i.test(p.alt_en ?? "") || /grundriss/i.test(p.alt_de ?? "");

export function noterAnnonce(a: AnnonceANoter): Qualite {
  const famille = familyOf(a.property_type);
  const simple = famille === "terrain" || famille === "parking";
  const photos = selectPublicImages(a.photos);
  const points: Point[] = [];
  const point = (nom: NomPoint, ok: boolean, ancre: string, x: Partial<Point> = {}) => void points.push({ nom, langue: null, ok, n: null, min: null, ancre, ...x });

  point("type", famille !== null, "champ-property_type");
  point("pays", rempli(a.country), "champ-country");
  point("ville", rempli(a.city), "champ-city");
  point("prix", a.price_on_demand === true || positif(a.price), "champ-price");
  point("surface", positif(mainSurfaceValue(a)), "champ-surface");
  // Un studio a 0 chambre : le champ rempli suffit.
  if (fieldVisible("bedrooms", famille)) point("chambres", typeof a.bedrooms === "number", "champ-bedrooms");
  if (fieldVisible("energy", famille)) point("energie", isEnergyClass(a.energy), "champ-energy");
  const min = simple ? PHOTOS_MIN_SIMPLE : PHOTOS_MIN;
  point("photos", photos.length >= min, "champ-photos", { n: photos.length, min });
  if (!simple && a.textesPhotos) point("plan", photos.some(estPlan), "champ-photos");
  point("video", rempli(a.video_url), "champ-video");
  for (const l of LANGUES_ANNONCE) point("titre", rempli(a[`title_${l}`]), `champ-title_${l}`, { langue: l });
  for (const l of LANGUES_ANNONCE) {
    const n = mots(a[`description_${l}`]);
    point("description", n >= MOTS_MIN, `champ-description_${l}`, { langue: l, n, min: MOTS_MIN });
  }
  return { remplis: points.filter((p) => p.ok).length, demandes: points.length, points };
}
export const aCorriger = (q: Qualite): Point[] => q.points.filter((p) => !p.ok);
