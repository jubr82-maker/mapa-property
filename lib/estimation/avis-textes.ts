// Textes de l'estimation dans les quatre langues de reponse (fr, en, de, lb) :
// e-mail immediat, repere de la commune, avis de valeur, fiche du bien.
// Module pur, partage par le serveur, les PDF et l'ecran de l'admin.
import { createTranslator } from "next-intl";
import FR from "@/messages/estimation/fr.json";
import EN from "@/messages/estimation/en.json";
import DE from "@/messages/estimation/de.json";
import LB from "@/messages/estimation/lb.json";
import type { ReplyLang } from "@/lib/estimation/estimate-questionnaire-logic";
import type { Avis, LigneAvis, MontantAvis } from "@/lib/estimation/avis";
import type { NaturePrix } from "@/lib/estimation/prix-reference";
import { LAND_ZONE_LABEL } from "@/lib/estimation/land-zones";
import { aPartirDe, baremeDe, lireVisite, parcoursDe, prixHt, tarifVisite, visiteProposee, type TarifsVisite } from "@/lib/estimation/tarifs-visite";

const TEXTES: Record<ReplyLang, typeof FR> = { fr: FR, en: EN, de: DE, lb: { ...LB, value_opinion: {} } };
/** Textes juridiques du PDF en luxembourgeois (fr, en, de : messages/<langue>.json). */
export const VALUE_OPINION_LB: Record<string, string> = LB.value_opinion;

export type T = (cle: string, valeurs?: Record<string, string | number>) => string;
export const textesEstimation = (l: ReplyLang) => TEXTES[l];
export const tEstimation = (l: ReplyLang): T => createTranslator({ locale: l, messages: TEXTES[l] as never }) as unknown as T;

/**
 * Phrase sur la visite, selon le parcours du client : gratuite pour une vente,
 * payante sinon (tarif deja accepte, tarif du bien, ou devis). Demande sans
 * raison connue : les deux regles sont ecrites. null : la phrase contient un
 * prix et les tarifs sont illisibles ; l'e-mail attend, il ne part pas.
 */
export function phraseVisite(l: ReplyLang, inputs: Record<string, unknown>, tarifs: TarifsVisite | null): string | null {
  const m = TEXTES[l].avis_email;
  const v = lireVisite(inputs);
  if (v.parcours === "vente") return m.visite_vente;
  // « Connaitre la valeur » : aucune visite payante proposee (sauf une ancienne demande qui en avait une).
  if (!visiteProposee(inputs.delaiVente, inputs.type) && !v.demandee) return m.visite_valeur;
  if (v.parcours && !v.tarif && (v.surDevis || !baremeDe(inputs.type, inputs.livingSurface))) return m.visite_devis;
  if (!tarifs) return null;
  if (!v.parcours) return m.visite_general.replace("{tarif}", aPartirDe(tarifs, l));
  const tarif = v.tarif ?? tarifVisite(inputs.type, inputs.livingSurface, tarifs)!;
  return m.visite_convenance.replace("{tarif}", prixHt(tarif, l));
}

/** Mise en forme des nombres, fournie par l'appelant (ecran ou PDF). */
export interface Nombres {
  prix: (n: number) => string;
  decimal: (n: number) => string;
  pourcent: (n: number) => string;
}

const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const s = (v: unknown): string => (typeof v === "string" ? v : "");

export const libelleOption = (t: T, critere: string, option: string): string => {
  if (critere === "quartier") return option;
  if (critere === "energie" && option !== "inconnue") return option;
  if (/^\d+$/.test(option)) return option;
  return t(`opt.${option}`);
};
export const libelleLigne = (t: T, l: Pick<LigneAvis, "critere" | "option">): string => `${t(`critere.${l.critere}`)} (${libelleOption(t, l.critere, l.option)})`;
export const libelleMontant = (t: T, m: Pick<MontantAvis, "cle" | "quantite">, nb: Nombres): string => t(`avis.montant_${m.cle}`, { n: nb.decimal(m.quantite) });

/** Periode d'un prix : texte traduit pour les donnees du projet, texte saisi pour un fichier importe. */
export const libellePeriode = (t: T, p: { nature: NaturePrix; periode: string }): string =>
  p.nature === "importe" ? p.periode : t(p.nature === "annonce" ? "repere.periode_annonces" : p.nature === "zone" ? "repere.periode_terrain" : "repere.periode_affine");
export const libelleLieu = (t: T, p: { nature: NaturePrix; lieu: string }): string => {
  const zone = p.nature === "zone" ? Object.entries(LAND_ZONE_LABEL).find(([, l]) => l === p.lieu)?.[0] : undefined;
  return zone ? t(`repere.zone_${zone}`) : p.lieu;
};
export const libelleSource = (t: T, p: { nature: NaturePrix; periode: string; source: string }): string => t("repere.source", { source: p.source, periode: libellePeriode(t, p) });

/** Fiche du bien, dans l'ordre du formulaire. `interne` : achat et projet compris (jamais dans le PDF du client). */
export function ficheDuBien(i: Record<string, unknown>, t: T, nb: Nombres, interne = false): [string, string][] {
  const out: [string, string][] = [];
  const add = (cle: string, v: string | null) => {
    if (v) out.push([t(cle), v]);
  };
  const m2 = (v: unknown) => (n(v) > 0 ? `${nb.decimal(n(v))}\u00a0m²` : null);
  const compte = (v: unknown) => (n(v) > 0 ? nb.decimal(n(v)) : null);
  const ouiNon = (v: unknown) => (typeof v === "boolean" ? t(v ? "opt.oui" : "opt.non") : null);
  const opt = (critere: string, v: unknown) => (s(v) ? libelleOption(t, critere, s(v)) : null);
  const type = s(i.type);
  if (["appartement", "maison", "terrain", "immeuble", "commerce"].includes(type)) add("fiche.type", t(`fiche.t_${type}`));
  add("fiche.commune", s(i.commune));
  add("fiche.quartier", s(i.quartier));
  add("fiche.adresse", s(i.adresseBien));
  if (type !== "terrain") add(type === "immeuble" ? "fiche.surface_totale" : "fiche.surface", m2(i.livingSurface));
  if (type !== "immeuble" && n(i.surfaceTotal) && n(i.surfaceTotal) !== n(i.livingSurface)) add("fiche.surface_totale", m2(i.surfaceTotal));
  if (n(i.landSurface)) add("fiche.terrain", t("fiche.ares", { n: nb.decimal(n(i.landSurface) / 100) }));
  if (type === "terrain") {
    add("critere.constructible", opt("constructible", i.constructible));
    add("critere.viabilise", opt("viabilise", i.viabilise));
    add("critere.pap", opt("pap", i.papApprouve));
  }
  if (type === "immeuble") {
    add("fiche.logements", nb.decimal(n(i.unitsCount)));
    add("fiche.commerces", nb.decimal(n(i.shopsCount)));
    if (n(i.annualRent)) add("fiche.loyers", nb.prix(n(i.annualRent)));
    if (typeof i.occupancyPct === "number") add("fiche.occupation", nb.pourcent(i.occupancyPct));
  }
  add("critere.maison", opt("maison", i.houseKind));
  add("critere.niveaux", compte(i.levels));
  add("critere.sous_sol", opt("sous_sol", i.basementKind));
  add("fiche.sous_sol_m2", m2(i.basementFinishedSqm));
  add("critere.etage", opt("etage", i.floorType));
  add("fiche.etages_immeuble", compte(i.totalFloors));
  add("critere.ascenseur", ouiNon(i.lift));
  add("critere.logement", opt("logement", i.atypicalType));
  add("fiche.vefa", ouiNon(i.vefa));
  if (typeof i.bedrooms === "number") add("critere.chambres", nb.decimal(i.bedrooms));
  add("critere.salles_de_bain", compte(i.bathrooms));
  // Une annee n'est pas un nombre a mettre en forme (jamais « 1 985 »).
  if (type !== "terrain") add("fiche.annee", n(i.year) ? String(i.year) : t("opt.inconnue"));
  add("critere.etat", opt("etat", i.condition));
  if (["appartement", "maison", "commerce"].includes(type)) add("critere.energie", s(i.energy) || t("opt.inconnue"));
  const postes = (Array.isArray(i.works) ? (i.works as { category?: unknown; year?: unknown }[]) : []).filter((w) => s(w?.category));
  if (postes.length) add("fiche.renovations", postes.map((w) => (n(w.year) ? t("fiche.renovation", { poste: t(`fiche.poste_${s(w.category)}`), annee: String(w.year) }) : t(`fiche.poste_${s(w.category)}`))).join(" · "));
  const prevus = i.futureWorks as { categories?: unknown; amount?: unknown } | undefined;
  if (prevus && typeof prevus === "object") {
    const liste = (Array.isArray(prevus.categories) ? prevus.categories : []).filter((c): c is string => typeof c === "string").map((c) => t(`fiche.poste_${c}`));
    if (n(prevus.amount)) liste.push(nb.prix(n(prevus.amount)));
    add("fiche.a_prevoir", liste.join(" · "));
  }
  add("fiche.balcon", m2(i.balconyArea));
  add("fiche.terrasse", m2(i.terraceArea));
  add("fiche.jardin", m2(i.gardenArea));
  add("fiche.places_int", compte(n(i.parkingIndoor) + n(i.parkingInterior)));
  add("fiche.places_ext", compte(n(i.parkingOutdoor) + n(i.parkingExterior)));
  add("fiche.cave", m2(i.caveArea));
  if (interne) {
    if (n(i.prixAchat)) add("fiche.achat", `${nb.prix(n(i.prixAchat))}${n(i.anneeAchat) ? ` · ${String(i.anneeAchat)}` : ""}`);
    if (parcoursDe(i.delaiVente)) add("fiche.projet", t(`fiche.p_${s(i.delaiVente)}`));
  }
  return out;
}

/** Type du bien au complet (« Appartement »), pour la couverture du PDF. */
export const libelleType = (t: T, a: Pick<Avis, "type">): string => t(`fiche.t_${a.type}`);
