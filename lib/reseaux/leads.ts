// « Reseaux et leads » (E, 27 dec. 2026) : clics des liens suivis, demandes
// d'estimation et resultats de story, par publication et par semaine.
// Aucune donnee de client n'est lue : la date et la campagne d'une demande,
// rien d'autre. Lecture impossible : null, jamais un zero invente.
import type { SupabaseClient } from "@supabase/supabase-js";
import { luxembourgIsoDate } from "@/lib/datetime";
import { ajouterJours, publicationDe, type Modele, type Lieu } from "@/lib/reseaux/catalogue";
import { duCatalogue, lireOrigine } from "@/lib/reseaux/liens";
import { aujourdhuiLuxembourg, chargerSemaine, lundiDe, type PublicationSemaine } from "@/lib/reseaux/semaine";

export const NOMBRE_SEMAINES = 8;
export interface LigneResultat {
  code: string;
  /** Publication du calendrier de la semaine, ou du catalogue. */
  semaine: PublicationSemaine | null;
  catalogue: { cle: string; modele: Modele; lieu: Lieu; langue: string } | null;
  clics: number | null;
  demandes: number | null;
  pcts: number[] | null;
}
export interface SemaineResultat {
  lundi: string;
  clics: number | null;
  demandes: number | null;
  publiees: number | null;
}
export interface Resultats {
  du: string;
  lignes: LigneResultat[];
  semaines: SemaineResultat[];
}

type Clic = { code: string; jour: string; nombre: number };
type Demande = { jour: string; code: string };

/** Calcul pur, a partir des lignes lues. `null` : la source n'a pas pu etre lue. */
export function calculerResultats(a: { aujourdhui: string; publications: PublicationSemaine[] | null; clics: Clic[] | null; demandes: Demande[] | null }): Resultats {
  const fin = lundiDe(a.aujourdhui);
  const du = ajouterJours(fin, -7 * (NOMBRE_SEMAINES - 1));
  const somme = (code: string) => (a.clics ? a.clics.filter((c) => c.code === code).reduce((s, c) => s + c.nombre, 0) : null);
  const compte = (code: string) => (a.demandes ? a.demandes.filter((d) => d.code === code).length : null);
  const propres = a.publications ?? [];
  const lignes: LigneResultat[] = propres.map((p) => ({ code: p.code, semaine: p, catalogue: null, clics: somme(p.code), demandes: compte(p.code), pcts: p.resultats?.pcts ?? null }));
  const vus = new Set(propres.map((p) => p.code));
  for (const code of new Set([...(a.clics ?? []), ...(a.demandes ?? [])].map((x) => x.code))) {
    const c = duCatalogue(code);
    const p = c && publicationDe(c.cle);
    if (!c || !p || vus.has(code)) continue;
    lignes.push({ code, semaine: null, catalogue: { cle: c.cle, modele: p.modele, lieu: p.lieu, langue: c.langue }, clics: somme(code), demandes: compte(code), pcts: null });
  }
  lignes.sort((x, y) => (y.demandes ?? 0) - (x.demandes ?? 0) || (y.clics ?? 0) - (x.clics ?? 0) || (y.semaine?.jour ?? "").localeCompare(x.semaine?.jour ?? ""));
  const semaines = Array.from({ length: NOMBRE_SEMAINES }, (_, i) => {
    const lundi = ajouterJours(du, 7 * i);
    const dedans = (jour: string) => lundiDe(jour) === lundi;
    return {
      lundi,
      clics: a.clics ? a.clics.filter((c) => dedans(c.jour)).reduce((s, c) => s + c.nombre, 0) : null,
      demandes: a.demandes ? a.demandes.filter((d) => dedans(d.jour)).length : null,
      publiees: a.publications ? a.publications.filter((p) => p.publiee_le && dedans(p.jour)).length : null,
    };
  });
  return { du, lignes, semaines };
}

/** Code du lien d'une demande : l'adresse de la page d'abord, sinon l'attribution acceptee. */
export const codeDeLaDemande = (origine: unknown, attribution: unknown): string | null => (lireOrigine(origine) ?? lireOrigine(attribution))?.lien ?? null;

export async function chargerResultats(sb: SupabaseClient, maintenant = new Date()): Promise<Resultats> {
  const aujourdhui = aujourdhuiLuxembourg(maintenant);
  const du = ajouterJours(lundiDe(aujourdhui), -7 * (NOMBRE_SEMAINES - 1));
  const [s, c, d] = await Promise.all([
    chargerSemaine(sb, du, ajouterJours(lundiDe(aujourdhui), 6)),
    sb.from("liens_clics").select("code,jour,nombre").gte("jour", du).limit(5000),
    sb
      .from("estimation_requests")
      .select("created_at,origine:inputs->origine->>campagne,attribution:inputs->attribution->>utmCampaign")
      .gte("created_at", `${du}T00:00:00Z`)
      .neq("status", "deleted")
      .limit(2000),
  ]);
  const demandes = d.error
    ? null
    : ((d.data ?? []) as { created_at: string; origine: unknown; attribution: unknown }[]).flatMap((x) => {
        const code = codeDeLaDemande(x.origine, x.attribution);
        return code ? [{ jour: luxembourgIsoDate(x.created_at), code }] : [];
      });
  return calculerResultats({ aujourdhui, publications: s.disponible ? s.publications : null, clics: c.error ? null : ((c.data ?? []) as Clic[]), demandes });
}
