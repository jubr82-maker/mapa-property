// Projet de vente saisi dans l'estimateur (25 dec. 2026) : valeurs bornees,
// gardees dans estimation_requests.inputs (aucun SQL necessaire), adresse
// chiffree. Aucun effet sur le calcul. Serveur seulement.
import {
  adresseValide, ATYPICALS, BASEMENTS, CONDITIONS, DELAIS_VENTE, ENERGIES, FLOORS, HOUSE_KINDS, OUI_NON_NSP, PRIX_ACHAT_MAX, RENTS_MAX, REPLY_LANGS,
  WORK_AMOUNT_MAX, WORK_CATEGORIES, WORK_YEAR_MIN, YEAR_MIN, type DelaiVente,
} from "@/components/forms/estimate-questionnaire-logic";
import { notifier } from "@/lib/push/envoi";

type Projet = { type?: unknown; delaiVente?: unknown; prixAchat?: unknown; anneeAchat?: unknown; adresseBien?: unknown; relanceAccord?: unknown; relanceAccordLe?: unknown };

export const estDelai = (v: unknown): v is DelaiVente => (DELAIS_VENTE as readonly unknown[]).includes(v);

/**
 * Valeur hors liste ou hors bornes : retiree. La date de l'accord vient du
 * serveur, jamais du navigateur. Adresse absente ou non valable apres ce
 * nettoyage : la route refuse la demande (adresse exacte obligatoire).
 */
export function nettoyerProjetVente(b: Projet, now = new Date()): void {
  const entier = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
  if (!estDelai(b.delaiVente)) delete b.delaiVente;
  if (!entier(b.prixAchat, 1, PRIX_ACHAT_MAX)) delete b.prixAchat;
  if (!entier(b.anneeAchat, YEAR_MIN, now.getFullYear())) delete b.anneeAchat;
  if (typeof b.adresseBien !== "string" || !adresseValide(b.adresseBien, b.type === "terrain")) delete b.adresseBien;
  else b.adresseBien = b.adresseBien.replace(/\s+/g, " ").trim();
  delete b.relanceAccordLe;
  if (b.relanceAccord === true) b.relanceAccordLe = now.toISOString();
  else delete b.relanceAccord;
}

const MAX_AN_TRAVAUX = 1;
/**
 * Champs du formulaire du 27 dec. 2026 (sans effet sur le moteur, utiles a
 * l'avis de valeur) : listes fermees et bornes, sinon retires. Les deux
 * accords facultatifs sont dates par le serveur, jamais par le navigateur.
 */
export function nettoyerFiche(b: Record<string, unknown>, now = new Date()): void {
  const garder = (cle: string, ok: boolean) => {
    if (!ok) delete b[cle];
  };
  const parmi = (cle: string, liste: readonly unknown[]) => garder(cle, liste.includes(b[cle]));
  const entre = (cle: string, min: number, max: number) => garder(cle, typeof b[cle] === "number" && Number.isFinite(b[cle]) && (b[cle] as number) >= min && (b[cle] as number) <= max);
  parmi("houseKind", HOUSE_KINDS);
  parmi("basementKind", BASEMENTS);
  for (const k of ["constructible", "viabilise", "papApprouve"]) parmi(k, OUI_NON_NSP);
  parmi("replyLang", REPLY_LANGS);
  parmi("energy", ENERGIES);
  parmi("floorType", FLOORS);
  parmi("atypicalType", ATYPICALS);
  parmi("condition", CONDITIONS);
  garder("lift", typeof b.lift === "boolean");
  entre("levels", 1, 10);
  entre("totalFloors", 1, 40);
  entre("unitsCount", 0, 1000);
  entre("shopsCount", 0, 200);
  entre("annualRent", 0, RENTS_MAX);
  entre("occupancyPct", 0, 100);
  entre("closedGarages", 1, 20);
  entre("bedrooms", 0, 50);
  entre("bathrooms", 0, 20);
  // Postes realises : categorie connue, une seule fois ; annee ou montant hors bornes remis a 0.
  if (Array.isArray(b.works)) {
    const vus = new Set<unknown>();
    b.works = (b.works as unknown[]).flatMap((x) => {
      const w = (x ?? {}) as { category?: unknown; year?: unknown; amount?: unknown };
      if (!(WORK_CATEGORIES as readonly unknown[]).includes(w.category) || vus.has(w.category)) return [];
      vus.add(w.category);
      const an = Number(w.year);
      const montant = Number(w.amount);
      return [{ category: w.category, year: Number.isInteger(an) && an >= WORK_YEAR_MIN && an <= now.getFullYear() + MAX_AN_TRAVAUX ? an : 0, amount: Number.isFinite(montant) && montant > 0 && montant <= WORK_AMOUNT_MAX ? montant : 0 }];
    });
  } else delete b.works;
  for (const cle of ["optSixMois", "optBarometre"]) {
    delete b[`${cle}Le`];
    if (b[cle] === true) b[`${cle}Le`] = now.toISOString();
    else delete b[cle];
  }
}

/** Vente dans les 3 mois : notification « Nouveau vendeur a rappeler », sans nom. */
export async function signalerVendeurPresse(inputs: unknown): Promise<void> {
  if ((inputs as Projet | null)?.delaiVente === "3_mois") await notifier("vendeur", "/admin/vendeurs");
}
