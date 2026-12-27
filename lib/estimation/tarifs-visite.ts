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

/** Reglages des montants HT (genre « montant » de reglages_prix). Aucune valeur ici : la base est la seule source. */
export const CLES_TARIFS_HT: readonly string[] = ["visite_appartement_ht", "visite_maison_ht", "visite_grand_ht"];
/** Reglage du taux de TVA en % (genre « divers » de reglages_prix). */
export const CLE_TARIF_TVA = "visite_tva";
/** Au-dela de ces surfaces habitables, le tarif « grand bien » s'applique. */
export const SEUILS_M2 = { appartement: 150, maison: 350 } as const;

export interface TarifsVisite {
  appartement: number;
  maison: number;
  grand: number;
  tva: number;
}
/** null : un des quatre tarifs manque ou est illisible. Aucun tarif n'est alors affiche ni envoye, jamais une valeur de secours. */
export function tarifsDepuis(r: { montants: Record<string, number>; divers: Record<string, number> }): TarifsVisite | null {
  const { visite_appartement_ht: appartement, visite_maison_ht: maison, visite_grand_ht: grand } = r.montants;
  const tva = r.divers[CLE_TARIF_TVA];
  return appartement > 0 && maison > 0 && grand > 0 && tva >= 0 ? { appartement, maison, grand, tva } : null;
}

export interface Tarif {
  /** Euros hors taxes. */
  ht: number;
  /** Taux en %. */
  tva: number;
  /** Total TTC en centimes entiers : compare et garde sans erreur d'arrondi. */
  ttcCentimes: number;
}
export const tarifDe = (ht: number, tva: number): Tarif => ({ ht, tva, ttcCentimes: Math.round(ht * (100 + tva)) });

/** Ligne du bareme qui s'applique au bien ; null : sur devis (immeuble, terrain, commerce ou bureau, surface inconnue). */
export function baremeDe(type: unknown, surfaceM2: unknown): "appartement" | "maison" | "grand" | null {
  const s = Number(surfaceM2);
  if (!(s > 0) || (type !== "appartement" && type !== "maison")) return null;
  return s <= SEUILS_M2[type] ? type : "grand";
}
/** Tarif de la visite et du rapport ecrit ; null : sur devis (baremeDe), ou tarifs illisibles. */
export function tarifVisite(type: unknown, surfaceM2: unknown, t: TarifsVisite | null): Tarif | null {
  const ligne = baremeDe(type, surfaceM2);
  return ligne && t ? tarifDe(t[ligne], t.tva) : null;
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

// Tarifs illisibles : la tournure « , a partir de {tarif} TTC » devient
// « , tarif communique sur demande », et la phrase qui promet un tarif affiche
// disparait. `tout` : la liste des trois tarifs de la page Honoraires.
const SANS_TARIF: Record<string, { demande: string; des: RegExp; tout: string; promesse: RegExp; taxe: RegExp }> = {
  fr: { demande: "tarif communiqué sur demande", des: /,?\s+à partir de \{tarif\}\sTTC/g, tout: "tarif communiqué sur demande pour un appartement ou une maison\u00a0", promesse: /\s*Le tarif exact est affiché avant toute demande de visite\./g, taxe: /\{tarif\w*\}(\sTTC)?/g },
  en: { demande: "price given on request", des: /,?\s+from \{tarif\}\sincl\.\sVAT/g, tout: "price given on request for a flat or a house", promesse: /\s*The exact price is shown before any request for a visit\./g, taxe: /\{tarif\w*\}(\sincl\.\sVAT)?/g },
  de: { demande: "Preis auf Anfrage", des: /,?\s+ab \{tarif\}\sinkl\.\sMwSt(?=\.)/g, tout: "Preis auf Anfrage für eine Wohnung oder ein Haus", promesse: /\s*Der genaue Preis wird vor jeder Anfrage einer Besichtigung angezeigt\./g, taxe: /\{tarif\w*\}(\sinkl\.\sMwSt\.)?/g },
};
function sansTarif(texte: string, langue: string): string {
  const m = SANS_TARIF[langue] ?? SANS_TARIF.fr;
  return texte
    .replace(/\{tarif_appartement\}[^]*?\{tarif_grand\}[^;]*/g, m.tout)
    .replace(m.promesse, "")
    .replace(m.des, `, ${m.demande}`)
    .replace(m.taxe, m.demande);
}

/**
 * Remplit {tarif} (le plus bas), {tarif_appartement}, {tarif_maison} et
 * {tarif_grand} dans un texte du site : FAQ, honoraires, reponses d'Elena.
 * Le montant TTC suit toujours les reglages, il n'est jamais ecrit dans un texte.
 * Tarifs illisibles (null) : « tarif communique sur demande », aucun montant.
 */
export function remplirTarifs(texte: string, t: TarifsVisite | null, langue: string): string {
  if (!texte.includes("{tarif")) return texte;
  if (!t) return sansTarif(texte, langue);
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
  /** Visite payante demandee sans montant accepte : tarifs illisibles ce jour-la, ou raison changee par Julien. */
  aConfirmer: boolean;
}
/** La raison du jour fait foi : pour une vente, ni tarif ni devis, meme si la demande en garde un d'avant. */
export function lireVisite(inputs: Record<string, unknown> | null | undefined): VisiteDemandee {
  const i = inputs ?? {};
  const parcours = parcoursDe(i.delaiVente);
  const demandee = i.visiteDemandee === true;
  const x = i.visiteTarif as Partial<Tarif> | undefined;
  const payante = parcours === "convenance";
  const tarif = payante && x && typeof x.ht === "number" && typeof x.tva === "number" && typeof x.ttcCentimes === "number" ? { ht: x.ht, tva: x.tva, ttcCentimes: x.ttcCentimes } : null;
  const surDevis = payante && !tarif && (i.visiteSurDevis === true || (demandee && !baremeDe(i.type, i.livingSurface)));
  return {
    parcours,
    demandee,
    surDevis,
    tarif,
    accepteLe: tarif && typeof i.visiteTarifAccepteLe === "string" ? i.visiteTarifAccepteLe : null,
    aConfirmer: payante && demandee && !surDevis && !tarif,
  };
}

/**
 * Partie « visite » d'une demande recue par la route. Le tarif est recalcule
 * avec les reglages du jour : le montant accepte par le client doit etre
 * exactement celui-la, sinon la demande est refusee et le nouveau tarif lui
 * est montre. Rien de ce que le navigateur envoie n'est garde tel quel.
 * Tarifs illisibles (null) : la demande passe sans montant, « tarif a confirmer ».
 */
export function poserVisite(b: Record<string, unknown>, tarifs: TarifsVisite | null, maintenant: Date): "ok" | "raison" | "tarif" {
  const demandee = b.visiteDemandee === true;
  const accepte = b.tarifAccepte;
  for (const k of [...CHAMPS_VISITE, "tarifAccepte"]) delete b[k];
  const parcours = parcoursDe(b.delaiVente);
  if (!parcours) return "raison";
  b.visiteDemandee = demandee;
  if (parcours === "vente" || !demandee) return "ok";
  if (!baremeDe(b.type, b.livingSurface)) {
    b.visiteSurDevis = true;
    return "ok";
  }
  const tarif = tarifVisite(b.type, b.livingSurface, tarifs);
  if (!tarif) return "ok";
  if (accepte !== tarif.ttcCentimes) return "tarif";
  b.visiteTarif = tarif;
  b.visiteTarifAccepteLe = maintenant.toISOString();
  return "ok";
}
