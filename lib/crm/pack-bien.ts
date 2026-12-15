// Finitions du 15 dec. 2026 : pack cree depuis une fiche contact SANS
// affaire liee. Les champs du bien (adresse exacte en 4 champs, compromis
// ou bail, acte ou entree, prix ou loyer) sont proposes dans la fenetre des
// champs manquants, comme pour un pack avec affaire. Rien n'est enregistre
// en base : la saisie sert seulement aux documents de ce pack.
//   - lireSaisieBienPack : controle serveur (listes fermees, dates, montant,
//     adresse verifiee comme celle d'une affaire) ;
//   - lignesBienSansAffaire : lignes ecrites dans les documents. Ce qui est
//     saisi est repris ; sinon « a preciser ». Jamais un champ vide, jamais
//     une valeur inventee (type d'affaire non devine, notaire « a preciser »).
// Fonctions pures : sans acces base, utilisables par les tests.
import { adresseCompleteBien, ETATS_COMPROMIS, ligneActe, ligneCompromis, PRECISIONS_ACTE, type EtatCompromis, type MotsLignes, type PrecisionActe } from "@/lib/crm/affaire-details";
import { dateValide } from "@/lib/crm/affaires-calculs";
import { codePostalLu, type Adresse } from "@/lib/crm/fiche";
import { validerAdresse } from "@/lib/crm/fiche-adresse";

/** Champs du bien proposes pour un pack sans affaire (pas de notaire). */
export const CHAMPS_PACK_SANS_AFFAIRE = ["adresse", "date_compromis", "date_acte", "prix"] as const;

export type SaisieBienPack = {
  adresse: Adresse;
  compromisEtat: EtatCompromis | null;
  dateCompromis: string | null;
  actePrecision: PrecisionActe | null;
  dateActe: string | null;
  prix: number | null;
};

export type RefusSaisieBien = "saisie" | "date" | "prix" | "adresse_rue" | "adresse_code_postal" | "adresse_ville" | "adresse_pays";

const PRIX_MAX = 1_000_000_000;

/** Montant saisi : "1 490 000", "1490000,50" ; vide : null ; invalide : NaN. */
function lireMontant(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  if (typeof v !== "string" && typeof v !== "number") return NaN;
  const n = Number(String(v).replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= PRIX_MAX ? n : NaN;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Saisie envoyee par la fenetre (non fiable) -> saisie controlee.
 * `undefined` ou `null` : aucune saisie (tout sera « a preciser »).
 */
export function lireSaisieBienPack(x: unknown): { ok: true; valeur: SaisieBienPack | null } | { ok: false; raison: RefusSaisieBien } {
  if (x === undefined || x === null) return { ok: true, valeur: null };
  if (typeof x !== "object" || Array.isArray(x)) return { ok: false, raison: "saisie" };
  const s = x as Record<string, unknown>;
  const a = s.adresse ?? null;
  if (a !== null && (typeof a !== "object" || Array.isArray(a))) return { ok: false, raison: "saisie" };
  const ar = (a ?? {}) as Record<string, unknown>;
  for (const k of ["rue", "code_postal", "ville", "pays"]) if (ar[k] !== undefined && ar[k] !== null && typeof ar[k] !== "string") return { ok: false, raison: "saisie" };
  const adresse: Adresse = { rue: texte(ar.rue), code_postal: texte(ar.code_postal), ville: texte(ar.ville), pays: texte(ar.pays) };
  if (adresse.pays === "LU" && adresse.code_postal) adresse.code_postal = codePostalLu(adresse.code_postal) ?? adresse.code_postal;
  const e = validerAdresse(adresse);
  if (e) return { ok: false, raison: e as RefusSaisieBien };

  const date = (v: unknown): string | null | false => (v === undefined || v === null || v === "" ? null : typeof v === "string" && dateValide(v) ? v : false);
  const dateCompromis = date(s.dateCompromis);
  const dateActe = date(s.dateActe);
  if (dateCompromis === false || dateActe === false) return { ok: false, raison: "date" };
  const dans = <T extends string>(liste: readonly T[], v: unknown): T | null | false => (v === undefined || v === null || v === "" ? null : (liste as readonly unknown[]).includes(v) ? (v as T) : false);
  const compromisEtat = dans(ETATS_COMPROMIS, s.compromisEtat);
  const actePrecision = dans(PRECISIONS_ACTE, s.actePrecision);
  if (compromisEtat === false || actePrecision === false) return { ok: false, raison: "saisie" };
  const prix = lireMontant(s.prix);
  if (Number.isNaN(prix)) return { ok: false, raison: "prix" };
  return {
    ok: true,
    valeur: {
      adresse,
      // Etat et precision seulement avec une date (comme pour une affaire).
      compromisEtat: dateCompromis ? compromisEtat || "prevu" : null,
      dateCompromis,
      actePrecision: dateActe ? actePrecision || "au_plus_tard" : null,
      dateActe,
      prix,
    },
  };
}

/** "1490000" -> "1 490 000" (meme ecriture que les documents d'une affaire). */
function montant(n: number | null): string | null {
  if (n === null || !Number.isFinite(n)) return null;
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export type LignesBien = { adresse: string; prix: string; compromis: string; acte: string; notaire: string };

/**
 * Lignes du bien d'un pack sans affaire : la saisie, sinon « a preciser ».
 * Adresse : seulement complete (rue, code postal, localite, pays), jamais
 * une partie seule. Type d'affaire non fourni : le document le deduit du role.
 */
export function lignesBienSansAffaire(m: MotsLignes, s: SaisieBienPack | null, langue: "fr" | "en" | "de", aujourdhui?: string): LignesBien {
  const a = s?.adresse;
  const complete = !!(a && a.rue && a.code_postal && a.ville && a.pays);
  return {
    adresse: (complete && adresseCompleteBien(a!, langue)) || m.aPreciser,
    prix: montant(s?.prix ?? null) ?? m.aPreciser,
    compromis: ligneCompromis(m, s?.compromisEtat ?? null, s?.dateCompromis ?? null, true, aujourdhui) ?? m.aPreciser,
    acte: ligneActe(m, s?.actePrecision ?? null, s?.dateActe ?? null, true) ?? m.aPreciser,
    notaire: m.aPreciser,
  };
}
