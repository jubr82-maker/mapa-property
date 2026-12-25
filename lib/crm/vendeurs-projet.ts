// Projet de vente saisi dans l'estimateur (25 dec. 2026) : valeurs bornees,
// gardees dans estimation_requests.inputs (aucun SQL necessaire), adresse
// chiffree. Aucun effet sur le calcul. Serveur seulement.
import { adresseValide, DELAIS_VENTE, PRIX_ACHAT_MAX, YEAR_MIN, type DelaiVente } from "@/components/forms/estimate-questionnaire-logic";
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

/** Vente dans les 3 mois : notification « Nouveau vendeur a rappeler », sans nom. */
export async function signalerVendeurPresse(inputs: unknown): Promise<void> {
  if ((inputs as Projet | null)?.delaiVente === "3_mois") await notifier("vendeur", "/admin/vendeurs");
}
