// Chantier 2B (dec. 2026) : outils purs des ecrans de contacts (sans base,
// sans reseau, sans cle). Utilisables par les pages serveur, les vues et les
// tests. Aucun texte d'ecran ici : seulement des codes.
import { PROPERTY_TYPE_FAMILIES } from "@/lib/taxonomy/property-types";
import { motsDuNom, sansAccents } from "@/lib/conformite/noms";
import type { MotifDoublon } from "@/lib/conformite/doublons";
import type { TypeBienRecherche } from "@/lib/conformite/listes";

export const REF_CONTACT = /^C-\d{4}-\d{4,}$/;
export const REF_BIEN = /^B-\d{4}-\d{3,}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estRefContact = (v: unknown): v is string => typeof v === "string" && REF_CONTACT.test(v);
export const estRefBien = (v: unknown): v is string => typeof v === "string" && REF_BIEN.test(v);
export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Codes d'erreur Postgres et PostgREST d'une colonne ou d'une table absente (SQL 50 pas encore execute). */
export const CODES_SQL_ABSENT = new Set(["42703", "42P01", "PGRST204", "PGRST205", "PGRST200"]);
export const sqlAbsent = (e: { code?: string } | null | undefined): boolean => !!e && CODES_SQL_ABSENT.has(String(e.code ?? ""));

/**
 * Retour vers une affaire apres creation ou modification d'un contact :
 * chemin interne /admin/affaires/... seulement (jamais une autre adresse).
 */
export function retourAutorise(v: unknown): string | null {
  if (typeof v !== "string") return null;
  return /^\/admin\/affaires(\/[A-Za-z0-9-]{1,40}){0,3}\/?$/.test(v) ? v : null;
}

/** Paire de doublons rangee (contact_a < contact_b), comme l'exige le SQL 50. */
export function paireRangee(a: string, b: string): { contact_a: string; contact_b: string } {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? { contact_a: x, contact_b: y } : { contact_a: y, contact_b: x };
}
export const clePaire = (a: string, b: string): string => {
  const p = paireRangee(a, b);
  return `${p.contact_a}|${p.contact_b}`;
};

// ---------------------------------------------------------------------------
// Types de bien du site vers la liste fermee de la recherche
// ---------------------------------------------------------------------------

const APPARTEMENTS = new Set(["appartement", "studio", "penthouse", "loft", "duplex", "triplex", "rez-de-jardin"]);
const BUREAUX = new Set(["bureau", "local-professionnel"]);

/** Type de bien (liste TYPES_BIEN_RECHERCHE) d'un bien du site ; inconnu : null. */
export function typeBienDeSlug(slug: string | null | undefined): TypeBienRecherche | null {
  const s = String(slug ?? "").trim().toLowerCase();
  if (!s) return null;
  if (APPARTEMENTS.has(s)) return "appartement";
  if (BUREAUX.has(s)) return "bureau";
  const famille = PROPERTY_TYPE_FAMILIES.find((f) => f.types.some((t) => t.slug === s))?.label ?? "";
  if (famille.startsWith("Résidentiel")) return "maison";
  if (famille.startsWith("Professionnel")) return "commerce";
  if (famille.startsWith("Immeubles")) return "immeuble";
  if (famille.startsWith("Terrains")) return "terrain";
  if (s.startsWith("maison") || s === "villa") return "maison";
  if (s.startsWith("terrain")) return "terrain";
  if (s.startsWith("immeuble")) return "immeuble";
  return null;
}

// ---------------------------------------------------------------------------
// Biens qui correspondent a une recherche
// ---------------------------------------------------------------------------

export type Criteres = {
  projet: "achat" | "location" | null;
  types_bien: string[];
  communes: string[];
  chambres_min: number | null;
  budget_min: number | null;
  budget_max: number | null;
};

export type BienCandidat = {
  id: string;
  reference: string | null;
  titre: string | null;
  commune: string | null;
  ville: string | null;
  prix: number | null;
  chambres: number | null;
  type_slug: string | null;
  transaction: string | null;
};

export type Correspondance = { score: number; au_dessus_pct: number | null };

const egalNom = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && sansAccents(a) === sansAccents(b);

/**
 * Score de 0 a 100 : type (30), commune (30), budget (25), chambres (15).
 * Seuls les criteres renseignes comptent. Aucun critere : null. Un bien
 * d'un autre projet (vente pour une location) : null.
 */
export function scoreBien(c: Criteres, b: BienCandidat): Correspondance | null {
  if (c.projet === "achat" && b.transaction && b.transaction !== "sale") return null;
  if (c.projet === "location" && b.transaction && b.transaction !== "rent") return null;
  let max = 0;
  let pts = 0;
  let auDessus: number | null = null;
  if (c.types_bien.length) {
    max += 30;
    const t = typeBienDeSlug(b.type_slug);
    if (t && c.types_bien.includes(t)) pts += 30;
  }
  if (c.communes.length) {
    max += 30;
    if (c.communes.some((x) => egalNom(x, b.commune) || egalNom(x, b.ville))) pts += 30;
  }
  if (c.budget_min !== null || c.budget_max !== null) {
    max += 25;
    if (b.prix !== null && b.prix > 0) {
      const haut = c.budget_max;
      const bas = c.budget_min;
      if ((haut === null || b.prix <= haut) && (bas === null || b.prix >= bas * 0.9)) pts += 25;
      else if (haut !== null && b.prix > haut) {
        const ecart = (b.prix - haut) / haut;
        auDessus = Math.max(1, Math.round(ecart * 100));
        if (ecart <= 0.1) pts += Math.round(25 * (1 - ecart * 5));
      } else if (bas !== null && b.prix < bas) pts += 15;
    }
  }
  if (c.chambres_min !== null && c.chambres_min > 0) {
    max += 15;
    if (b.chambres !== null && b.chambres >= c.chambres_min) pts += 15;
    else if (b.chambres !== null && b.chambres === c.chambres_min - 1) pts += 7;
  }
  if (!max) return null;
  return { score: Math.round((pts / max) * 100), au_dessus_pct: auDessus };
}

// ---------------------------------------------------------------------------
// Recherche dans la liste (noms dechiffres en memoire, serveur)
// ---------------------------------------------------------------------------

export type ContactCherchable = {
  reference: string;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  empreinte_telephone?: string | null;
};

/**
 * Le contact repond-il a la recherche ? Reference exacte ou partielle, nom
 * (sans accent, dans n'importe quel ordre), telephone compare normalise
 * (chiffres) ou par empreinte.
 */
export function correspondRecherche(
  c: ContactCherchable,
  q: string,
  opts: { telNormalise?: string | null; empreinteTel?: string | null; normaliser?: (v: string | null) => string | null } = {},
): boolean {
  const brut = String(q ?? "").trim();
  if (!brut) return true;
  const refQ = brut.toUpperCase().replace(/\s+/g, "");
  if (/\d/.test(refQ) && refQ.length >= 3 && c.reference.toUpperCase().includes(refQ)) return true;
  if (opts.empreinteTel && c.empreinte_telephone && opts.empreinteTel === c.empreinte_telephone) return true;
  const chiffresQ = brut.replace(/\D/g, "");
  if (chiffresQ.length >= 4 && c.telephone) {
    const telC = (opts.normaliser ? opts.normaliser(c.telephone) : null) ?? c.telephone;
    if (opts.telNormalise && telC === opts.telNormalise) return true;
    if (telC.replace(/\D/g, "").includes(chiffresQ) || c.telephone.replace(/\D/g, "").includes(chiffresQ)) return true;
  }
  const motsQ = motsDuNom(brut);
  if (!motsQ.length) return false;
  const nom = sansAccents([c.prenom, c.nom].filter(Boolean).join(" "));
  if (!nom) return false;
  const motsC = nom.split(" ");
  return motsQ.every((m) => motsC.some((x) => x.startsWith(m)) || nom.includes(m));
}

// ---------------------------------------------------------------------------
// Doublons : candidats rapprochables (evite de tout comparer a tout)
// ---------------------------------------------------------------------------

/** Cles de rapprochement d'un contact : empreintes et initiales des mots du nom. */
export function clesRapprochement(c: { nom?: string | null; prenom?: string | null; empreinte_telephone?: string | null; empreinte_email?: string | null }): string[] {
  const out: string[] = [];
  if (c.empreinte_telephone) out.push(`t:${c.empreinte_telephone}`);
  if (c.empreinte_email) out.push(`e:${c.empreinte_email}`);
  for (const m of motsDuNom([c.prenom, c.nom].filter(Boolean).join(" "))) if (m.length > 1) out.push(`n:${m.slice(0, 2)}`);
  return out;
}

export type PaireDoublon = { a: string; b: string; motifs: MotifDoublon[] };

// ---------------------------------------------------------------------------
// Dates (fuseau de Luxembourg)
// ---------------------------------------------------------------------------

const FUSEAU = "Europe/Luxembourg";

function partiesDate(iso: string): { j: string; m: string; a: string; h: string; mi: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: FUSEAU }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { j: v("day"), m: v("month"), a: v("year"), h: v("hour"), mi: v("minute") };
}

/** "08/12/2026" (date seule, jour de Luxembourg). Date AAAA-MM-JJ : telle quelle. */
export function dateCourte(iso: string | null | undefined): string {
  if (!iso) return "";
  const simple = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (simple) return `${simple[3]}/${simple[2]}/${simple[1]}`;
  const p = partiesDate(iso);
  return p ? `${p.j}/${p.m}/${p.a}` : "";
}

/** Heure et minutes de Luxembourg : { h: "10", mi: "00" }. */
export function heureDe(iso: string | null | undefined): { h: string; mi: string } | null {
  if (!iso) return null;
  const p = partiesDate(iso);
  return p ? { h: p.h, mi: p.mi } : null;
}

/** Ecart en jours de calendrier (Luxembourg) entre maintenant et la date : 0 aujourd'hui, 1 demain, -1 hier. */
export function ecartJours(iso: string | null | undefined, maintenantIso: string): number | null {
  if (!iso) return null;
  const a = partiesDate(iso);
  const b = partiesDate(maintenantIso);
  if (!a || !b) return null;
  const ja = Date.UTC(Number(a.a), Number(a.m) - 1, Number(a.j));
  const jb = Date.UTC(Number(b.a), Number(b.m) - 1, Number(b.j));
  return Math.round((ja - jb) / 86_400_000);
}

/** Valeur d'un champ datetime-local (heure de Luxembourg) vers une date ISO ; invalide : null. */
export function depuisSaisieLocale(v: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(v ?? ""));
  if (!m) return null;
  const [an, mo, j, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || j < 1 || j > 31 || h > 23 || mi > 59) return null;
  // Decalage de Luxembourg a cette date (heure d'ete ou d'hiver).
  const approx = Date.UTC(an, mo - 1, j, h, mi);
  const p = partiesDate(new Date(approx).toISOString());
  if (!p) return null;
  const vu = Date.UTC(Number(p.a), Number(p.m) - 1, Number(p.j), Number(p.h), Number(p.mi));
  const decalage = vu - approx;
  return new Date(approx - decalage).toISOString();
}

/** Date ISO vers la valeur d'un champ datetime-local (heure de Luxembourg). */
export function versSaisieLocale(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = partiesDate(iso);
  return p ? `${p.a}-${p.m}-${p.j}T${p.h}:${p.mi}` : "";
}

/** Montant lisible : "1 200 000" (espaces fines insecables remplacees par des espaces). */
export function montant(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n).replace(/[\u202f\u00a0]/g, " ");
}
