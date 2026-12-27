// Deux parcours de l'estimation (27 dec. 2026, regle de Julien) :
//  - VENTE : visite d'estimation gratuite et sans engagement ;
//  - CONVENANCE (succession, separation, banque, simple valeur) : la visite et
//    le rapport ecrit sont payants. L'avis de valeur en ligne reste gratuit
//    pour tous.
// Module pur, partage par le formulaire, la route, l'admin et les textes. Le
// TTC est TOUJOURS calcule ici, a partir du HT et du taux de TVA regles dans
// Pilotage > Reglages des prix : aucun montant TTC n'est ecrit en dur.
import { formatPercent, formatPrice } from "@/lib/format/numbers";

export const RAISONS_VENTE = ["3_mois", "6_mois", "annee", "achat_vente"] as const;
export const RAISONS_CONVENANCE = ["succession", "separation", "banque", "valeur_seule"] as const;
/** Raisons proposees au visiteur, dans l'ordre de la liste. */
export const RAISONS = [...RAISONS_VENTE, ...RAISONS_CONVENANCE] as const;

export type Parcours = "vente" | "convenance";
/** null : demande sans raison (saisie a la main, tres ancienne demande). « plus_tard » : ancienne reponse de vente. */
export function parcoursDe(raison: unknown): Parcours | null {
  if (raison === "plus_tard" || (RAISONS_VENTE as readonly unknown[]).includes(raison)) return "vente";
  return (RAISONS_CONVENANCE as readonly unknown[]).includes(raison) ? "convenance" : null;
}

/** Montants HT d'origine, reglables (genre « montant » de reglages_prix). */
export const TARIFS_HT: Record<string, number> = { visite_appartement_ht: 350, visite_maison_ht: 500, visite_grand_ht: 650 };
/** Taux de TVA d'origine en %, reglable (genre « divers » de reglages_prix). */
export const TARIFS_TAUX: Record<string, number> = { visite_tva: 17 };
/** Au-dela de ces surfaces habitables, le tarif « grand bien » s'applique. */
export const SEUILS_M2 = { appartement: 150, maison: 350 } as const;

export interface TarifsVisite {
  appartement: number;
  maison: number;
  grand: number;
  tva: number;
}
export function tarifsDepuis(r: { montants: Record<string, number>; divers: Record<string, number> }): TarifsVisite {
  return {
    appartement: r.montants.visite_appartement_ht ?? TARIFS_HT.visite_appartement_ht,
    maison: r.montants.visite_maison_ht ?? TARIFS_HT.visite_maison_ht,
    grand: r.montants.visite_grand_ht ?? TARIFS_HT.visite_grand_ht,
    tva: r.divers.visite_tva ?? TARIFS_TAUX.visite_tva,
  };
}
export const TARIFS_DEFAUT: TarifsVisite = tarifsDepuis({ montants: {}, divers: {} });

export interface Tarif {
  /** Euros hors taxes. */
  ht: number;
  /** Taux en %. */
  tva: number;
  /** Total TTC en centimes entiers : compare et garde sans erreur d'arrondi. */
  ttcCentimes: number;
}
export const tarifDe = (ht: number, tva: number): Tarif => ({ ht, tva, ttcCentimes: Math.round(ht * (100 + tva)) });

/** Tarif de la visite et du rapport ecrit ; null : sur devis (immeuble, terrain, commerce ou bureau, surface inconnue). */
export function tarifVisite(type: unknown, surfaceM2: unknown, t: TarifsVisite): Tarif | null {
  const s = Number(surfaceM2);
  if (!(s > 0)) return null;
  if (type === "appartement") return tarifDe(s <= SEUILS_M2.appartement ? t.appartement : t.grand, t.tva);
  if (type === "maison") return tarifDe(s <= SEUILS_M2.maison ? t.maison : t.grand, t.tva);
  return null;
}
/** Tarif le plus bas, pour « a partir de ». */
export const tarifMinimum = (t: TarifsVisite): Tarif => tarifDe(Math.min(t.appartement, t.maison, t.grand), t.tva);

/** Montants ecrits dans la langue du client (« 409,50 € », « 350,00 € », « 17 % »). */
export const ecrireTarif = (t: Tarif, langue: string): { ttc: string; ht: string; tva: string } => ({
  ttc: formatPrice(t.ttcCentimes / 100, langue, { decimals: 2 }),
  ht: formatPrice(t.ht, langue, { decimals: 2 }),
  tva: formatPercent(t.tva, langue),
});
/** « 409,50 € » : montant TTC le plus bas, pour remplir {tarif} dans les textes. */
export const aPartirDe = (t: TarifsVisite, langue: string): string => ecrireTarif(tarifMinimum(t), langue).ttc;

/**
 * Remplit {tarif} (le plus bas), {tarif_appartement}, {tarif_maison} et
 * {tarif_grand} dans un texte du site : FAQ, honoraires, reponses d'Elena.
 * Le montant TTC suit toujours les reglages, il n'est jamais ecrit dans un texte.
 */
export function remplirTarifs(texte: string, t: TarifsVisite, langue: string): string {
  if (!texte.includes("{tarif")) return texte;
  const ttc = (ht: number) => ecrireTarif(tarifDe(ht, t.tva), langue).ttc;
  return texte
    .replaceAll("{tarif}", aPartirDe(t, langue))
    .replaceAll("{tarif_appartement}", ttc(t.appartement))
    .replaceAll("{tarif_maison}", ttc(t.maison))
    .replaceAll("{tarif_grand}", ttc(t.grand));
}

/** Champs de la visite dans une demande : montres dans leur bloc de l'admin, jamais dans la fiche du bien ni dans le PDF. */
export const CHAMPS_VISITE: readonly string[] = ["visiteDemandee", "visiteSurDevis", "visiteTarif", "visiteTarifAccepteLe"];

/** Ce que la demande garde de la visite (estimation_requests.inputs) ; dates et montants poses par le serveur. */
export interface VisiteDemandee {
  parcours: Parcours | null;
  demandee: boolean;
  surDevis: boolean;
  tarif: Tarif | null;
  accepteLe: string | null;
}
export function lireVisite(inputs: Record<string, unknown> | null | undefined): VisiteDemandee {
  const i = inputs ?? {};
  const x = i.visiteTarif as Partial<Tarif> | undefined;
  const tarif = x && typeof x.ht === "number" && typeof x.tva === "number" && typeof x.ttcCentimes === "number" ? { ht: x.ht, tva: x.tva, ttcCentimes: x.ttcCentimes } : null;
  return {
    parcours: parcoursDe(i.delaiVente),
    demandee: i.visiteDemandee === true,
    surDevis: i.visiteSurDevis === true,
    tarif,
    accepteLe: typeof i.visiteTarifAccepteLe === "string" ? i.visiteTarifAccepteLe : null,
  };
}

/**
 * Partie « visite » d'une demande recue par la route. Le tarif est recalcule
 * avec les reglages du jour : le montant accepte par le client doit etre
 * exactement celui-la, sinon la demande est refusee et le nouveau tarif lui
 * est montre. Rien de ce que le navigateur envoie n'est garde tel quel.
 */
export function poserVisite(b: Record<string, unknown>, tarifs: TarifsVisite, maintenant: Date): "ok" | "raison" | "tarif" {
  const demandee = b.visiteDemandee === true;
  const accepte = b.tarifAccepte;
  for (const k of [...CHAMPS_VISITE, "tarifAccepte"]) delete b[k];
  const parcours = parcoursDe(b.delaiVente);
  if (!parcours) return "raison";
  b.visiteDemandee = demandee;
  if (parcours === "vente" || !demandee) return "ok";
  const tarif = tarifVisite(b.type, b.livingSurface, tarifs);
  if (!tarif) {
    b.visiteSurDevis = true;
    return "ok";
  }
  if (accepte !== tarif.ttcCentimes) return "tarif";
  b.visiteTarif = tarif;
  b.visiteTarifAccepteLe = maintenant.toISOString();
  return "ok";
}
