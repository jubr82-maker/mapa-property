// Liste des contacts du nouvel admin (janv. 2027) : etiquettes, filtres, tri.
// Module pur, sans base ni reseau. Les lignes viennent de la liste enrichie
// (lib/crm/liste-enrichie.ts) ; l'ancienne liste garde ses propres filtres.
import { correspondTexte, ETAPES_LISTE, type EtapeListe, type LigneListe, type OutilsRecherche } from "@/lib/crm/liste-filtres";
import { sansAccents } from "@/lib/conformite/noms";

/** « bailleur » : met son bien en location ; « location » : cherche a louer. */
export const ETIQUETTES = ["achat", "location", "vente", "bailleur"] as const;
export type Etiquette = (typeof ETIQUETTES)[number];
export const TRIS_CONTACT = ["recent", "nom", "projet", "action"] as const;
export type TriContact = (typeof TRIS_CONTACT)[number];

/** Une personne peut vendre ET acheter : toutes ses etiquettes, dans l'ordre de la liste. */
export function etiquettesDe(l: Pick<LigneListe, "roles" | "projet" | "recherche">): Etiquette[] {
  const a = new Set<Etiquette>();
  if (l.roles.includes("acheteur") || l.roles.includes("investisseur")) a.add("achat");
  if (l.roles.includes("locataire")) a.add("location");
  if (l.roles.includes("vendeur")) a.add("vente");
  if (l.roles.includes("bailleur")) a.add("bailleur");
  // Un bailleur sans recherche notee ne cherche pas a louer.
  if (l.projet && !(l.projet === "location" && a.has("bailleur") && !l.recherche.types.length && !l.recherche.communes.length)) a.add(l.projet);
  return ETIQUETTES.filter((e) => a.has(e));
}

export type FiltresContacts = { q: string; projet: Etiquette | null; etape: EtapeListe | null; commune: string | null; tri: TriContact };
type Sp = Record<string, string | string[] | undefined>;
const un = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");
const dans = <T extends string>(l: readonly T[], v: string): T | null => ((l as readonly string[]).includes(v) ? (v as T) : null);

/** Filtres lus dans l'adresse : toute valeur hors liste est ignoree. */
export const lireFiltresContacts = (sp: Sp): FiltresContacts => ({
  q: un(sp.q).slice(0, 120).trim(),
  projet: dans(ETIQUETTES, un(sp.projet)),
  etape: dans(ETAPES_LISTE, un(sp.etape)),
  commune: un(sp.commune).replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80) || null,
  tri: dans(TRIS_CONTACT, un(sp.tri)) ?? "recent",
});

/** Parametres de l'ancienne liste (vues, accord, export, envoi) : elle s'ouvre comme avant. */
const ANCIENS = ["liste", "vue", "sens", "accord", "langue", "origine", "du", "au", "compatibles", "bien"];
export const demandeAncienneListe = (sp: Sp): boolean => ANCIENS.some((k) => un(sp[k]) !== "") || (un(sp.tri) !== "" && !dans(TRIS_CONTACT, un(sp.tri)));

export function adresseContacts(f: FiltresContacts, change: Partial<FiltresContacts> & { n?: number } = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...change })) if (v && !(k === "tri" && v === "recent")) p.set(k, String(v));
  const s = p.toString();
  return s ? `/admin/contacts?${s}` : "/admin/contacts";
}

const nom = (l: LigneListe) => sansAccents(`${l.nom ?? ""} ${l.prenom ?? ""}`).toLowerCase().trim();
/** Cle de tri ; null : inconnu, toujours a la fin. */
function cle(l: LigneListe, tri: TriContact): string | null {
  switch (tri) {
    case "nom": return nom(l) || null;
    case "projet": {
      const e = etiquettesDe(l)[0];
      return e ? `${ETIQUETTES.indexOf(e)} ${nom(l)}` : null;
    }
    // Date la plus proche d'abord (retards compris), puis les actions sans date.
    case "action": return l.prochaine_action_le && l.prochaine_action ? `0 ${new Date(l.prochaine_action_le).toISOString()}` : l.prochaine_action ? "1" : null;
    case "recent": return l.demande?.le ?? l.dernier_contact_le ?? l.cree_le;
  }
}

export type ListeFiltree = { lignes: LigneListe[]; /** Nombre par etiquette, avec les autres filtres. */ nombres: Record<"tous" | Etiquette, number> };
export function filtrerContacts(toutes: readonly LigneListe[], f: FiltresContacts, o: OutilsRecherche = {}): ListeFiltree {
  const gardees = toutes.filter((l) => !l.anonymise && (!f.etape || l.etape === f.etape) && (!f.commune || l.recherche.communes.includes(f.commune) || l.vend.commune === f.commune) && correspondTexte(l, f.q, o));
  const avec = (e: Etiquette) => gardees.filter((l) => etiquettesDe(l).includes(e));
  const sens = f.tri === "recent" ? -1 : 1;
  const lignes = (f.projet ? avec(f.projet) : gardees)
    .map((l) => ({ l, k: cle(l, f.tri) }))
    .sort((a, b) => (a.k === null || b.k === null ? Number(a.k === null) - Number(b.k === null) : sens * a.k.localeCompare(b.k, "fr")) || a.l.reference.localeCompare(b.l.reference))
    .map((x) => x.l);
  return { lignes, nombres: { tous: gardees.length, achat: avec("achat").length, location: avec("location").length, vente: avec("vente").length, bailleur: avec("bailleur").length } };
}
