// Bloc « Parametres saisis » d'une demande d'estimation (admin, 27 dec. 2026) :
// chaque champ garde a un libelle et une valeur traduits. Aucun nom technique
// n'est affiche : un champ inconnu devient « Autre information ». Module pur.
import { estimationInputEntries, formatInputNumber, type NumberFormatters } from "@/lib/estimation/display";
import { CHAMPS_VISITE, parcoursDe } from "@/lib/estimation/tarifs-visite";
import { adresseCourte } from "@/lib/reseaux/liens";

export interface OutilsParametres {
  /** Libelles de l'admin (messages, espace admin_estimations). */
  t: ((cle: string, valeurs?: Record<string, string | number>) => string) & { has: (cle: string) => boolean };
  /** Libelles de la fiche du bien (messages/estimation). */
  te: (cle: string) => string;
  nombres: NumberFormatters;
  date: (iso: string) => string;
  /** Nom d'un pays a partir de son code (« LU »). */
  pays: (code: string) => string;
}

/** Listes fermees dont les choix sont traduits dans admin_estimations. */
const GROUPES: Record<string, string> = {
  type: "propertyType",
  state: "state",
  condition: "state",
  floorType: "floorType",
  atypicalType: "atypicalType",
  view: "view",
  replyLang: "language",
  locale: "language",
  worksLevel: "worksLevel",
};
/** Listes fermees dont les choix sont traduits dans la fiche du bien (« opt. »). */
const OPTIONS: Record<string, readonly string[]> = {
  houseKind: ["isolee", "jumelee", "en_bande"],
  basementKind: ["aucun", "non_amenage", "amenage"],
  constructible: ["oui", "non", "nsp"],
  viabilise: ["oui", "non", "nsp"],
  papApprouve: ["oui", "non", "nsp"],
};
const POSTES: readonly string[] = ["toiture", "facade_isolation", "menuiseries", "pac", "chauffage", "photovoltaique", "electricite", "sanitaires", "cuisine", "salle_de_bain", "piscine", "peinture", "sols_revetements", "amenagement_exterieur"];

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const vide = (v: unknown) => v === null || v === undefined || v === "";
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Libelle du champ ; l'unite est ecrite avec la valeur, pas dans le libelle. */
export function libelleParametre(cle: string, { t }: Pick<OutilsParametres, "t">): string {
  return t(t.has(`inputs.${cle}`) ? `inputs.${cle}` : "inputs.autre").replace(/\s*\((?:m²|€)\)$/, "");
}

export function valeurParametre(cle: string, v: unknown, o: OutilsParametres): string {
  const { t, te, nombres } = o;
  const rien = t("notProvided");
  if (vide(v)) return rien;
  const poste = (c: unknown) => (POSTES.includes(c as string) ? te(`fiche.poste_${c as string}`) : t("inputs.poste_autre"));
  if (cle === "delaiVente" && parcoursDe(v)) return te(`fiche.p_${v as string}`);
  if (typeof v === "boolean") return t(v ? "yes" : "no");
  if (typeof v === "number") return Number.isFinite(v) ? formatInputNumber(cle, v, nombres) : rien;
  if (typeof v === "string") {
    if (GROUPES[cle] && t.has(`${GROUPES[cle]}.${v}`)) return majuscule(t(`${GROUPES[cle]}.${v}`));
    if (OPTIONS[cle]?.includes(v)) return majuscule(te(`opt.${v}`));
    if ((cle === "country" || cle === "contactPhoneCountry") && /^[A-Z]{2}$/.test(v)) return o.pays(v);
    if (cle.endsWith("Le")) return o.date(v) || v;
    return v;
  }
  if (Array.isArray(v)) {
    if (!v.length) return rien;
    if (cle === "works" || cle === "worksDetails") {
      return v
        .map((x) => {
          const w = objet(x) ?? {};
          const plus = [Number(w.year) > 0 ? String(w.year) : "", Number(w.amount) > 0 ? nombres.price(Number(w.amount)) : ""].filter(Boolean).join(", ");
          return plus ? `${poste(w.category)} (${plus})` : poste(w.category);
        })
        .join(" · ");
    }
    if (v.every((x) => typeof x === "number" || typeof x === "string")) return v.map((x) => (typeof x === "number" ? formatInputNumber(cle, x, nombres) : x)).join(", ");
    return t("inputs.itemsCount", { count: v.length });
  }
  const contenu = objet(v)!;
  if (cle === "futureWorks") {
    const liste = (Array.isArray(contenu.categories) ? contenu.categories : []).map(poste);
    if (Number(contenu.amount) > 0) liste.push(nombres.price(Number(contenu.amount)));
    return liste.join(" · ") || rien;
  }
  if (cle === "origine") return typeof contenu.lien === "string" && contenu.lien ? adresseCourte(contenu.lien) : typeof contenu.campagne === "string" ? contenu.campagne : rien;
  return Object.entries(contenu).filter(([, x]) => !vide(x)).map(([k, x]) => `${libelleParametre(k, o)} : ${valeurParametre(k, x, o)}`).join(" · ") || rien;
}

/** Lignes a afficher ; la visite payante a son propre bloc. */
export function parametresSaisis(inputs: Record<string, unknown>, o: OutilsParametres): { cle: string; libelle: string; valeur: string }[] {
  return estimationInputEntries(inputs)
    .filter(([cle]) => !CHAMPS_VISITE.includes(cle))
    .map(([cle, v]) => ({ cle, libelle: libelleParametre(cle, o), valeur: valeurParametre(cle, v, o) }));
}
