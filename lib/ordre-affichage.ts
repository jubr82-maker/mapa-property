// Ordre d'affichage des biens (21 dec. 2026, table public.ordre_affichage,
// supabase/migrations/20261221_ordre_affichage.sql). Module PUR, partage par
// le site public (lib/data.ts), l'ecran admin et son action serveur.
//
// Regle unique (appliquerOrdre) :
//   1. les elements jamais places, les plus recents en premier ;
//   2. les elements places, par position croissante ;
//   3. en dernier, Vendu et Loue apres les disponibles (tri stable).
// Page off-market (decision de Julien, 21 dec. 2026) : les biens places
// d'abord, puis les autres par le champ « ordre » de leur fiche
// (display_order), puis du plus recent au plus ancien.
// Table absente ou illisible (positions = null) : la liste recue est rendue
// telle quelle, le site garde exactement son ordre d'avant.
import { isClosed } from "@/lib/property-banner";

export const LISTES_ORDRE = ["accueil", "biens", "offmarket"] as const;
export type ListeOrdre = (typeof LISTES_ORDRE)[number];
export const SOURCES_ORDRE = ["bien", "offmarket"] as const;
export type SourceOrdre = (typeof SOURCES_ORDRE)[number];

/** Nombre de biens montres sur l'accueil. */
export const LIMITE_ACCUEIL = 6;
/** Taille maximale d'une liste enregistree. */
export const MAX_ORDRE = 500;
/** Position la plus grande acceptee. */
export const MAX_POSITION = 100_000;

export type LigneOrdre = { source: SourceOrdre; item_id: string; position: number };

export const estListe = (v: unknown): v is ListeOrdre => typeof v === "string" && (LISTES_ORDRE as readonly string[]).includes(v);

/** Sources permises dans une liste : l'accueil melange les deux. */
export function sourcesDe(liste: ListeOrdre): readonly SourceOrdre[] {
  return liste === "accueil" ? SOURCES_ORDRE : liste === "biens" ? ["bien"] : ["offmarket"];
}

export const cleOrdre = (source: SourceOrdre, id: string) => `${source}:${id}`;

export type ElementOrdre = { id: string; source: SourceOrdre; created_at?: string | null; /** Champ « ordre » d'une fiche off-market. */ display_order?: number | null };

/** Vendu ou Loue : bandeau lu en base, ou deja calcule (cartes de l'accueil). */
function estFerme(e: unknown): boolean {
  const kind = (e as { banner?: { kind?: unknown } | null }).banner?.kind;
  return kind === "sold" || kind === "rented" || isClosed(e);
}

/** Vendu et Loue a la fin, ordre des autres inchange. */
export function fermesALaFin<T>(liste: readonly T[]): T[] {
  return [...liste.filter((e) => !estFerme(e)), ...liste.filter(estFerme)];
}

const dateDe = (e: ElementOrdre) => (e.created_at ? new Date(e.created_at).getTime() || 0 : 0);

const ordreFiche = (e: ElementOrdre) => e.display_order ?? Number.MAX_SAFE_INTEGER;

export function appliquerOrdre<T extends ElementOrdre>(positions: readonly LigneOrdre[] | null, elements: readonly T[], liste?: ListeOrdre): T[] {
  if (positions === null) return [...elements];
  const place = new Map(positions.map((p) => [cleOrdre(p.source, p.item_id), p.position]));
  const rang = (e: T) => place.get(cleOrdre(e.source, e.id));
  const nouveaux = elements.filter((e) => rang(e) === undefined).sort((a, b) => (liste === "offmarket" ? ordreFiche(a) - ordreFiche(b) : 0) || dateDe(b) - dateDe(a));
  const places = elements.filter((e) => rang(e) !== undefined).sort((a, b) => rang(a)! - rang(b)!);
  return fermesALaFin(liste === "offmarket" ? [...places, ...nouveaux] : [...nouveaux, ...places]);
}

/**
 * Controle des lignes envoyees par l'ecran (entree non fiable) : tableau
 * borne, source permise dans la liste, identifiant court, position entiere,
 * aucun doublon. Renvoie les lignes nettoyees, ou null si une seule est
 * refusee.
 */
export function lignesValides(liste: ListeOrdre, v: unknown): LigneOrdre[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ORDRE) return null;
  const vus = new Set<string>();
  const out: LigneOrdre[] = [];
  for (const brut of v as unknown[]) {
    if (!brut || typeof brut !== "object") return null;
    const { source, item_id, position } = brut as Record<string, unknown>;
    if (typeof source !== "string" || !(sourcesDe(liste) as readonly string[]).includes(source)) return null;
    if (typeof item_id !== "string" || !/^[\w-]{1,64}$/.test(item_id)) return null;
    if (typeof position !== "number" || !Number.isInteger(position) || position < 1 || position > MAX_POSITION) return null;
    const cle = cleOrdre(source as SourceOrdre, item_id);
    if (vus.has(cle)) return null;
    vus.add(cle);
    out.push({ source: source as SourceOrdre, item_id, position });
  }
  return out;
}

/** Table absente (SQL pas encore execute) : ni erreur, ni journal. */
export const tableOrdreAbsente = (e: { code?: string | null } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";
