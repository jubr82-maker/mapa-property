// Fiche « Rendez-vous vendeur » (25 dec. 2026) : combien d'acquereurs
// cherchent un bien comme celui-ci, et leurs criteres sans identite.
// Recherches reelles et actives seulement ; zero s'affiche zero ; sous trois,
// aucun detail. Serveur seulement, apres la garde admin.
import { contactsCompatibles } from "@/lib/crm/croisements";
import type { BienCandidat } from "@/lib/crm/contacts-outils";
import type { ListeEnrichie } from "@/lib/crm/liste-enrichie";

/** Sous ce nombre, un detail pourrait faire reconnaitre quelqu'un. */
export const DETAIL_MIN = 3;
/** Recherche active : contact venant de la personne depuis moins de 12 mois. */
export const MOIS_ACTIF = 12;

export type Tranche = { cle: string; n: number };
export type FicheRendezVous = { total: number; detail: null | { types: Tranche[]; chambres: Tranche[]; budgets: { max: number; n: number }[] } };

const PAS_BUDGET = { sale: 100_000, rent: 500 };

/** Groupes de trois personnes au moins ; les plus petits ne sont pas montres. */
function groupes<T extends string | number>(valeurs: T[]): [T, number][] {
  const m = new Map<T, number>();
  for (const v of valeurs) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].filter(([, n]) => n >= DETAIL_MIN);
}

export function ficheRendezVous(e: ListeEnrichie, bien: BienCandidat, now = new Date()): FicheRendezVous {
  const limite = new Date(now);
  limite.setUTCMonth(limite.getUTCMonth() - MOIS_ACTIF);
  const refs = new Set(contactsCompatibles(e, bien).map((c) => c.reference));
  const l = e.lignes.filter((x) => {
    if (!refs.has(x.reference) || x.accord === "non" || !x.recherche.communes.length) return false;
    if (x.projet !== (bien.transaction === "rent" ? "location" : "achat")) return false;
    const vu = Date.parse(x.dernier_contact_le ?? x.cree_le ?? "");
    return Number.isFinite(vu) && vu >= limite.getTime();
  });
  if (l.length < DETAIL_MIN) return { total: l.length, detail: null };
  const pas = bien.transaction === "rent" ? PAS_BUDGET.rent : PAS_BUDGET.sale;
  return {
    total: l.length,
    detail: {
      types: groupes(l.flatMap((x) => [...new Set(x.recherche.types)])).map(([cle, n]) => ({ cle, n })),
      chambres: groupes(l.map((x) => x.recherche.chambres_min).filter((n): n is number => Boolean(n))).sort((a, b) => a[0] - b[0]).map(([c, n]) => ({ cle: String(c), n })),
      budgets: groupes(l.map((x) => x.recherche.budget_max).filter((n): n is number => Boolean(n)).map((n) => Math.ceil(n / pas) * pas)).sort((a, b) => a[0] - b[0]).map(([max, n]) => ({ max, n })),
    },
  };
}
