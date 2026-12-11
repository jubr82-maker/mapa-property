// Documents exacts (11 dec. 2026) : details d'une affaire utiles aux
// documents (SQL 55, colonnes de crm_affaires, table reservee a l'admin).
//   - adresse exacte du bien en 4 champs chiffres (f1:) : numero et rue,
//     code postal, localite, pays ;
//   - compromis (ou bail) « signe le » ou « prevu le », date existante
//     date_compromis_prevue ;
//   - acte notarie (ou entree dans les lieux) « le » ou « au plus tard le » ;
//   - champs coches « inconnu pour l'instant » (le document ecrit « a preciser »).
// Fonctions pures : sans acces base, utilisables par les tests.
import { adresseEnLigne, type Adresse } from "@/lib/crm/fiche";
import { nomPays } from "@/lib/geo/pays";
import { luxembourgIsoDate } from "@/lib/datetime";
import type { TypeAffaire } from "@/lib/conformite/listes";

export const ETATS_COMPROMIS = ["signe", "prevu"] as const;
export type EtatCompromis = (typeof ETATS_COMPROMIS)[number];

export const PRECISIONS_ACTE = ["le", "au_plus_tard"] as const;
export type PrecisionActe = (typeof PRECISIONS_ACTE)[number];

/** Champs utiles avant de creer un document (fenetre des champs manquants). */
export const CHAMPS_UTILES = ["adresse", "date_compromis", "date_acte", "prix", "notaire"] as const;
export type ChampUtile = (typeof CHAMPS_UTILES)[number];

/** Notaire demande seulement si l'acte est dans moins de 60 jours. */
export const JOURS_NOTAIRE = 60;

export type DetailsAffaire = {
  /** Colonnes du SQL 55 presentes. */
  sql55: boolean;
  adresse: Adresse;
  compromisEtat: EtatCompromis | null;
  acteDate: string | null;
  actePrecision: PrecisionActe | null;
  inconnus: ChampUtile[];
};

export const DETAILS_VIDES: DetailsAffaire = {
  sql55: false,
  adresse: { rue: null, code_postal: null, ville: null, pays: null },
  compromisEtat: null,
  acteDate: null,
  actePrecision: null,
  inconnus: [],
};

const est = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === "string" && (liste as readonly string[]).includes(v);

/** Ligne lue (deja dechiffree) -> details ; valeurs hors liste ignorees. */
export function detailsDepuisLigne(r: Record<string, unknown> | null | undefined, sql55 = true): DetailsAffaire {
  if (!r) return { ...DETAILS_VIDES, sql55 };
  const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const inconnus = Array.isArray(r.champs_inconnus) ? (r.champs_inconnus as unknown[]).filter((x): x is ChampUtile => est(CHAMPS_UTILES, x)) : [];
  return {
    sql55,
    adresse: { rue: texte(r.bien_rue), code_postal: texte(r.bien_code_postal), ville: texte(r.bien_localite), pays: texte(r.bien_pays) },
    compromisEtat: est(ETATS_COMPROMIS, r.compromis_etat) ? r.compromis_etat : null,
    acteDate: typeof r.date_acte_prevue === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.date_acte_prevue) ? r.date_acte_prevue.slice(0, 10) : null,
    actePrecision: est(PRECISIONS_ACTE, r.acte_precision) ? r.acte_precision : null,
    inconnus: [...new Set(inconnus)],
  };
}

/** L'adresse exacte est-elle complete (rue, code postal, localite, pays) ? */
export function adresseRemplie(a: Adresse): boolean {
  return !!(a.rue && a.code_postal && a.ville && a.pays);
}

/**
 * « 12 rue de l'Exemple, L-1234 Mamer, Luxembourg ». Jamais la commune
 * seule : sans numero et rue, pas d'adresse (null).
 */
export function adresseCompleteBien(a: Adresse, langue: "fr" | "en" | "de" = "fr"): string | null {
  if (!a.rue) return null;
  return adresseEnLigne(a, (code) => nomPays(code, langue));
}

/** "2026-12-09" -> "09/12/2026". */
function jj(v: string | null): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

export type MotsLignes = { signeLe: string; prevuLe: string; le: string; auPlusTard: string; aPreciser: string };

/**
 * « signe le 09/12/2026 », « prevu le 09/12/2026 » ; inconnu : « a preciser » ; vide : null.
 * Affaire ancienne (etat jamais choisi) dont la date est passee : on ne sait
 * pas si le compromis est signe, donc « a preciser » (jamais « prevu le » une date passee).
 */
export function ligneCompromis(m: MotsLignes, etat: EtatCompromis | null, date: string | null, inconnu: boolean, aujourdhui?: string): string | null {
  const d = jj(date);
  if (!d) return inconnu ? m.aPreciser : null;
  if (etat === null && aujourdhui && String(date).slice(0, 10) < aujourdhui) return m.aPreciser;
  return `${etat === "signe" ? m.signeLe : m.prevuLe} ${d}`;
}

/** « le 29/01/2027 », « au plus tard le 29/01/2027 » ; inconnu : « a preciser » ; vide : null. */
export function ligneActe(m: MotsLignes, precision: PrecisionActe | null, date: string | null, inconnu: boolean): string | null {
  const d = jj(date);
  if (!d) return inconnu ? m.aPreciser : null;
  return `${precision === "le" ? m.le : m.auPlusTard} ${d}`;
}

/** Nombre de jours entiers de `de` a la date ISO `a` (jour de Luxembourg). */
export function joursAvant(a: string, de: Date): number {
  const jour = luxembourgIsoDate(de);
  return Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${jour}T00:00:00Z`)) / 86_400_000);
}

/**
 * Champs utiles qui manquent avant de creer un document ou un pack :
 * adresse exacte, date du compromis (ou du bail), date de l'acte (ou de
 * l'entree), prix ou loyer, notaire si l'acte (vente) est dans moins de
 * 60 jours. Un champ coche « inconnu pour l'instant » ne manque pas.
 */
export function champsManquants(a: { type_affaire: TypeAffaire; prix: number | null; date_compromis_prevue: string | null; notaire: string | null }, d: DetailsAffaire, maintenant = new Date()): ChampUtile[] {
  const inconnu = new Set(d.inconnus);
  const manque: ChampUtile[] = [];
  if (!adresseRemplie(d.adresse) && !inconnu.has("adresse")) manque.push("adresse");
  if (!a.date_compromis_prevue && !inconnu.has("date_compromis")) manque.push("date_compromis");
  if (!d.acteDate && !inconnu.has("date_acte")) manque.push("date_acte");
  if (a.prix === null && !inconnu.has("prix")) manque.push("prix");
  if (a.type_affaire === "vente" && !a.notaire && !inconnu.has("notaire") && d.acteDate && joursAvant(d.acteDate, maintenant) < JOURS_NOTAIRE) manque.push("notaire");
  return manque;
}
