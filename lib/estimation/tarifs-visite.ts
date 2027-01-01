// Deux parcours de l'estimation (27 dec. 2026, regle de Julien) :
//  - VENTE : visite d'estimation gratuite et sans engagement ;
//  - CONVENANCE, evaluation a un motif precis (succession, separation, dossier
//    bancaire) : la visite et le rapport ecrit sont payants, et deduits de nos
//    honoraires si le client vend ensuite avec nous. L'avis de valeur en ligne
//    reste gratuit pour tous. « valeur_seule » (cle gardee, aussi dans la base,
//    SQL 74) : connaitre la valeur, sans projet de vente. Sans vente, donc range
//    ici, mais aucune visite ne lui est proposee (visiteProposee).
// Module pur, partage par le formulaire, la route, l'admin et les textes. Un
// tarif s'ecrit partout « 350 € HT + TVA 17 % » (prixHt), a partir du HT et du
// taux de TVA regles dans Pilotage > Reglages des prix. Aucun montant TTC n'est
// montre au client ; seul le bloc de facturation de l'admin calcule le total
// (facturationDe).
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

/**
 * La visite est-elle proposee ? Non pour « Connaitre la valeur, sans projet de
 * vente » (1er janv. 2027) : prix officiels et avis en ligne, gratuits, sans
 * visite. Un immeuble de rapport reste etudie sur dossier, sur devis.
 */
export const visiteProposee = (raison: unknown, type?: unknown): boolean => raison !== "valeur_seule" || type === "immeuble";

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
}
export const tarifDe = (ht: number, tva: number): Tarif => ({ ht, tva });
export const memeTarif = (a: Tarif, b: Tarif): boolean => a.ht === b.ht && a.tva === b.tva;
/** Pour la comptabilite seulement : montants en euros, arrondis au centime, total = HT + TVA. */
export function facturationDe(t: Tarif): { ht: number; montantTva: number; total: number } {
  const ht = Math.round(t.ht * 100);
  const tva = Math.round((ht * t.tva) / 100);
  return { ht: ht / 100, montantTva: tva / 100, total: (ht + tva) / 100 };
}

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

/** La seule ecriture d'un tarif (decision de Julien, 27 dec. 2026) : « 350 € HT + TVA 17 % ». Espaces insecables, sauf avant le « + ». */
export function prixHt(t: Tarif, langue: string): string {
  const ht = formatPrice(t.ht, langue, { decimals: Number.isInteger(t.ht) ? 0 : 2 });
  const tva = formatPercent(t.tva, langue);
  if (langue === "en") return `${ht}\u00a0excl.\u00a0VAT +\u00a0VAT\u00a0${tva}`;
  if (langue === "de") return `${ht}\u00a0netto +\u00a0MwSt.\u00a0${tva}`;
  if (langue === "lb") return `${ht}\u00a0ouni\u00a0TVA +\u00a0TVA\u00a0${tva}`;
  return `${ht}\u00a0HT +\u00a0TVA\u00a0${tva}`;
}
/** Tarif le plus bas, pour remplir {tarif} dans les textes. */
export const aPartirDe = (t: TarifsVisite, langue: string): string => prixHt(tarifMinimum(t), langue);

// Anciens textes encore en base (table faqs) : « {tarif} TTC ». La mention TTC disparait.
const ANCIENNE_TAXE: Record<string, RegExp> = {
  fr: /(\{tarif\w*\})\sTTC/g,
  en: /(\{tarif\w*\})\sincl\.\sVAT/g,
  de: /(\{tarif\w*\})\sinkl\.\sMwSt(?:\.(?=\s[a-zäöü])|(?=\.))/g,
};
// Tarifs illisibles : la tournure « , a partir de {tarif} » devient
// « , tarif communique sur demande », et la phrase qui promet un tarif affiche
// disparait. `tout` : la liste des trois tarifs de la page Honoraires.
const SANS_TARIF: Record<string, { demande: string; des: RegExp; tout: string; promesse: RegExp }> = {
  fr: { demande: "tarif communiqué sur demande", des: /,?\s+à partir de \{tarif\}/g, tout: "tarif communiqué sur demande pour un appartement ou une maison\u00a0", promesse: /\s*Le tarif exact est affiché avant toute demande de visite\./g },
  en: { demande: "price given on request", des: /,?\s+from \{tarif\}/g, tout: "price given on request for a flat or a house", promesse: /\s*The exact price is shown before any request for a visit\./g },
  de: { demande: "Preis auf Anfrage", des: /,?\s+ab \{tarif\}/g, tout: "Preis auf Anfrage für eine Wohnung oder ein Haus", promesse: /\s*Der genaue Preis wird vor jeder Anfrage einer Besichtigung angezeigt\./g },
};
function sansTarif(texte: string, langue: string): string {
  const m = SANS_TARIF[langue] ?? SANS_TARIF.fr;
  return texte
    .replace(/\{tarif_appartement\}[^]*?\{tarif_grand\}[^;]*/g, m.tout)
    .replace(m.promesse, "")
    // Allemand, verbe a particule : « bieten wir ... ab {tarif} an, ».
    .replace(/\s+ab \{tarif\} an,/g, ` an, ${m.demande},`)
    .replace(m.des, `, ${m.demande}`)
    .replace(/\{tarif\w*\}/g, m.demande);
}

/**
 * Remplit {tarif} (le plus bas), {tarif_appartement}, {tarif_maison} et
 * {tarif_grand} dans un texte du site : FAQ, honoraires, reponses d'Elena.
 * Le montant suit toujours les reglages, il n'est jamais ecrit dans un texte.
 * Tarifs illisibles (null) : « tarif communique sur demande », aucun montant.
 */
export function remplirTarifs(texteBrut: string, t: TarifsVisite | null, langue: string): string {
  if (!texteBrut.includes("{tarif")) return texteBrut;
  const texte = texteBrut.replace(ANCIENNE_TAXE[langue] ?? ANCIENNE_TAXE.fr, "$1");
  if (!t) return sansTarif(texte, langue);
  const prix = (ht: number) => prixHt(tarifDe(ht, t.tva), langue);
  return texte
    .replaceAll("{tarif}", aPartirDe(t, langue))
    .replaceAll("{tarif_appartement}", prix(t.appartement))
    .replaceAll("{tarif_maison}", prix(t.maison))
    .replaceAll("{tarif_grand}", prix(t.grand));
}

/** Champs de la visite dans une demande : montres dans leur bloc de l'admin, jamais dans la fiche du bien ni dans le PDF. */
export const CHAMPS_VISITE: readonly string[] = ["visiteDemandee", "visiteSurDevis", "visiteTarif", "visiteTarifTexte", "visiteTarifAccepteLe", "visiteTarifEcart"];

/** Accord donne par le client : le tarif et le texte exact de la case qu'il a cochee. */
export interface Accord extends Tarif {
  texte: string;
}
/**
 * Accord recu du navigateur. null : pas d'accord valable. Le texte doit
 * contenir le tarif annonce : jamais un texte et un montant qui se contredisent.
 */
export function lireAccord(v: unknown): Accord | null {
  if (!v || typeof v !== "object") return null;
  const { ht, tva, texte } = v as Record<string, unknown>;
  if (typeof ht !== "number" || typeof tva !== "number" || typeof texte !== "string") return null;
  if (!(ht > 0 && ht < 100_000 && tva >= 0 && tva < 100) || texte.length > 400) return null;
  // Le navigateur du client et le serveur n'ecrivent pas toujours la meme espace
  // insecable : seul le type d'espace est ignore. Le texte est garde tel quel.
  const vu = memeEspace(texte);
  return ["fr", "en", "de"].some((l) => contientLePrix(vu, memeEspace(prixHt({ ht, tva }, l)))) ? { ht, tva, texte } : null;
}
/** Le prix entier, jamais la fin d'un plus grand : « 1 350 € » ne vaut pas accord pour « 350 € ». */
function contientLePrix(texte: string, prix: string): boolean {
  for (let i = texte.indexOf(prix); i >= 0; i = texte.indexOf(prix, i + 1)) {
    if (!/\d[ .,'’]?$/.test(texte.slice(0, i))) return true;
  }
  return false;
}
const memeEspace = (s: string): string => s.replace(/\s+/g, " ");

/** Ce que la demande garde de la visite (estimation_requests.inputs) ; dates et montants poses par le serveur. */
export interface VisiteDemandee {
  parcours: Parcours | null;
  demandee: boolean;
  surDevis: boolean;
  /** Tarif vu et accepte par le client. */
  tarif: Tarif | null;
  /** Texte exact de la case cochee ; null : demande d'avant le 27 dec. 2026. */
  texte: string | null;
  accepteLe: string | null;
  /** Le tarif accepte n'etait pas celui en vigueur, ou le serveur n'a pas pu le verifier : Julien le confirme. */
  ecart: boolean;
  /** Tarif a confirmer : ecart, ou visite payante demandee sans montant accepte (tarifs illisibles ce jour-la, raison changee par Julien). */
  aConfirmer: boolean;
}
/** La raison du jour fait foi : pour une vente, ni tarif ni devis, meme si la demande en garde un d'avant. */
export function lireVisite(inputs: Record<string, unknown> | null | undefined): VisiteDemandee {
  const i = inputs ?? {};
  const parcours = parcoursDe(i.delaiVente);
  const demandee = i.visiteDemandee === true;
  const x = i.visiteTarif as Partial<Tarif> | undefined;
  const payante = parcours === "convenance";
  const tarif = payante && x && typeof x.ht === "number" && typeof x.tva === "number" ? { ht: x.ht, tva: x.tva } : null;
  const surDevis = payante && !tarif && (i.visiteSurDevis === true || (demandee && !baremeDe(i.type, i.livingSurface)));
  const ecart = !!tarif && i.visiteTarifEcart === true;
  return {
    parcours,
    demandee,
    surDevis,
    tarif,
    texte: tarif && typeof i.visiteTarifTexte === "string" ? i.visiteTarifTexte : null,
    accepteLe: tarif && typeof i.visiteTarifAccepteLe === "string" ? i.visiteTarifAccepteLe : null,
    ecart,
    aConfirmer: ecart || (payante && demandee && !surDevis && !tarif),
  };
}

/**
 * Partie « visite » d'une demande recue par la route. L'accord du client
 * (montant HT, taux, texte exact) est TOUJOURS garde, avec la date du serveur.
 * Compare au tarif en vigueur (`tarifs`) : s'il differe ou si les tarifs sont
 * illisibles (null), la demande porte « tarif a confirmer ».
 * « tarif » : aucun accord valable alors qu'un tarif existe, la case est a cocher.
 */
export function poserVisite(b: Record<string, unknown>, tarifs: TarifsVisite | null, maintenant: Date): "ok" | "raison" | "tarif" {
  const demandee = b.visiteDemandee === true && visiteProposee(b.delaiVente, b.type);
  const accord = lireAccord(b.tarifAccepte);
  for (const k of [...CHAMPS_VISITE, "tarifAccepte"]) delete b[k];
  const parcours = parcoursDe(b.delaiVente);
  if (!parcours) return "raison";
  b.visiteDemandee = demandee;
  if (parcours === "vente" || !demandee) return "ok";
  const actuel = tarifVisite(b.type, b.livingSurface, tarifs);
  if (!accord) {
    if (actuel) return "tarif";
    if (!baremeDe(b.type, b.livingSurface)) b.visiteSurDevis = true;
    return "ok";
  }
  b.visiteTarif = tarifDe(accord.ht, accord.tva);
  b.visiteTarifTexte = accord.texte;
  b.visiteTarifAccepteLe = maintenant.toISOString();
  if (!actuel || !memeTarif(accord, actuel)) b.visiteTarifEcart = true;
  return "ok";
}
