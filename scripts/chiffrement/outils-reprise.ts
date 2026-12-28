// Partie commune des quatre scripts scripts/chiffrer-*.mts (28 dec. 2026) :
//   - verifierCle : la cle chargee est-elle celle du site ? Elle doit ouvrir les
//     valeurs deja chiffrees de la base. Sinon, tout ce que le script ecrirait
//     deviendrait illisible pour le site ;
//   - ecrireSiInchangee : une ligne modifiee depuis sa lecture n'est jamais
//     ecrasee.
// Lit et ecrit avec le client recu, n'ouvre aucun fichier, n'affiche que des
// noms de colonnes et des nombres.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAMPS_CHIFFRES, contexte, type TableChiffree } from "../../lib/conformite/chiffrement";
import { CONTEXTE_ADRESSE } from "../../lib/email/preferences";
import { decryptField } from "../../lib/security/field-crypto";
import { CHAMPS_FORMULAIRES, TABLES_FORMULAIRES } from "../../lib/security/formulaires-crypto";

export type Sortie = { info: (l: string) => void; erreur: (l: string) => void };
export type Ligne = Record<string, unknown>;

/** Forme exacte d'une valeur chiffree : « f1: bonjour », tape par un visiteur, n'en est pas une. */
export const FORMAT_CHIFFRE = /^f1:[A-Za-z0-9_-]{38,}$/;

/** Options communes, ou null si la commande est mal ecrite. */
export function lireOptions(args: string[]): { appliquer: boolean; sansTemoin: boolean } | null {
  if (args.some((a) => !["--essai", "--appliquer", "--sans-temoin"].includes(a)) || new Set(args).size !== args.length) return null;
  if (args.includes("--essai") && args.includes("--appliquer")) return null;
  return { appliquer: args.includes("--appliquer"), sansTemoin: args.includes("--sans-temoin") };
}
export const USAGE = "[--essai | --appliquer] [--sans-temoin]";

const TEMOINS: { table: string; colonne: string; contexte: string }[] = [
  ...TABLES_FORMULAIRES.flatMap((table) => CHAMPS_FORMULAIRES[table].map((colonne) => ({ table, colonne, contexte: `${table}.${colonne}` }))),
  ...(Object.keys(CHAMPS_CHIFFRES) as TableChiffree[]).flatMap((table) => CHAMPS_CHIFFRES[table].map((colonne) => ({ table, colonne, contexte: contexte(table, colonne) }))),
  { table: "email_preferences", colonne: "email_chiffre", contexte: CONTEXTE_ADRESSE },
];
/** Valeurs essayees par colonne. */
const PAR_COLONNE = 20;
/** Table ou colonne pas encore creee par son SQL : rien a y lire. */
const ABSENT = ["42P01", "PGRST205", "42703", "PGRST204"];

/**
 * A appeler avant toute ecriture, a l'essai comme en vrai. Rend vrai si le
 * script peut continuer ; sinon le message est deja affiche. Une seule valeur
 * qui ne s'ouvre pas arrete tout : la cle est fausse, ou la base contient deja
 * des valeurs de deux cles.
 */
export async function verifierCle(svc: SupabaseClient, key: Buffer, sansTemoin: boolean, sortie: Sortie): Promise<boolean> {
  let ouvertes = 0;
  const fermees: string[] = [];
  for (const t of TEMOINS) {
    const { data, error } = await svc.from(t.table).select(t.colonne).like(t.colonne, "f1:%").limit(PAR_COLONNE);
    if (error) {
      if (ABSENT.includes(error.code)) continue;
      sortie.erreur(`Verification de la cle impossible : ${t.table}.${t.colonne} illisible. Rien n'a ete ecrit. Relancer.`);
      return false;
    }
    for (const l of (data ?? []) as unknown as Ligne[]) {
      const v = l[t.colonne];
      if (typeof v !== "string" || !FORMAT_CHIFFRE.test(v)) continue;
      try {
        decryptField(v, { key, context: t.contexte });
        ouvertes++;
      } catch {
        fermees.push(`${t.table}.${t.colonne}`);
      }
    }
  }
  if (fermees.length && !ouvertes) {
    sortie.erreur("ARRET : cette FIELD_ENCRYPTION_KEY n'est pas celle du site, elle n'ouvre aucune valeur deja chiffree de la base. Rien n'a ete ecrit. Charger la cle du site (celle de Vercel, Production), puis relancer.");
    return false;
  }
  if (fermees.length) {
    sortie.erreur(`ARRET : la cle ouvre ${ouvertes} valeur(s) mais pas ${fermees.length} autre(s) (${[...new Set(fermees)].join(", ")}). Soit cette cle n'est pas celle du site, soit la base contient des valeurs de deux cles. Rien n'a ete ecrit. Faire verifier ces colonnes avant de relancer.`);
    return false;
  }
  if (ouvertes) {
    sortie.info(`Cle verifiee : elle ouvre ${ouvertes} valeur(s) deja chiffree(s) de la base.`);
    return true;
  }
  if (sansTemoin) {
    sortie.info("ATTENTION : aucune valeur deja chiffree dans la base, la cle n'est pas verifiee (option --sans-temoin).");
    return true;
  }
  sortie.erreur(
    "ARRET : aucune valeur deja chiffree dans la base, donc rien ne prouve que cette cle est celle du site. Rien n'a ete ecrit.\n" +
      "Le plus sur : envoyer une demande d'essai par le formulaire de contact du site en ligne (le site la chiffre avec sa cle), puis relancer la meme commande.\n" +
      "Sinon, apres avoir compare soi-meme la cle avec celle de Vercel : ajouter --sans-temoin a la commande.",
  );
  return false;
}

/** Au-dela, une valeur ne va plus dans l'adresse de la requete (longueur limitee). */
const PLACE_ADRESSE = 3000;

/** Conditions courtes qui prouvent qu'une colonne n'a pas change. */
function conditions(colonne: string, v: unknown): [string, string | null][] {
  if (v === null || v === undefined) return [[colonne, null]];
  if (typeof v === "string") return [[colonne, v]];
  // Journal de suivi : une entree s'ajoute a la fin, la place suivante doit etre vide.
  if (Array.isArray(v)) return [[`${colonne}->${v.length}`, null]];
  if (typeof v === "object") return Object.entries(v).flatMap(([k, x]): [string, string][] => (typeof x === "string" && /^\w+$/.test(k) ? [[`${colonne}->>${k}`, x]] : []));
  return [];
}

/**
 * Ecrit `patch` seulement si les colonnes `surveillees` ont encore les valeurs
 * lues. La ligne est relue juste avant, puis la base compare elle-meme pendant
 * l'ecriture. Un texte trop long pour la requete n'a que la relecture (quelques
 * millisecondes). Rend faux si rien n'est ecrit : a compter comme un echec.
 */
export async function ecrireSiInchangee(svc: SupabaseClient, o: { table: string; cle: string; lue: Ligne; patch: Ligne; surveillees: readonly string[] }): Promise<boolean> {
  const id = o.lue[o.cle] as string;
  const { data, error } = await svc.from(o.table).select(o.surveillees.join(",")).eq(o.cle, id).limit(1);
  const maintenant = (data as unknown as Ligne[] | null)?.[0];
  if (error || !maintenant) return false;
  if (o.surveillees.some((c) => JSON.stringify(maintenant[c] ?? null) !== JSON.stringify(o.lue[c] ?? null))) return false;
  let q = svc.from(o.table).update(o.patch).eq(o.cle, id);
  let place = PLACE_ADRESSE;
  for (const [chemin, v] of o.surveillees.flatMap((c) => conditions(c, o.lue[c]))) {
    const taille = encodeURIComponent(v ?? "").length;
    if (taille > place) continue;
    place -= taille;
    q = v === null ? q.is(chemin, null) : q.eq(chemin, v);
  }
  const { data: ecrite, error: e } = await q.select(o.cle);
  return !e && !!ecrite?.length;
}

/** Phrase affichee quand des lignes n'ont pas ete ecrites. */
export const phraseEchecs = (n: number) => `${n} ligne(s) non ecrite(s) : modifiee(s) pendant la reprise, ou base en panne. Rien n'a ete ecrase. Relancer la meme commande.`;
