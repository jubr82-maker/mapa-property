// Accord demande par Elena avant de garder des coordonnees (audit du
// 28 dec. 2026, F9, F44). Fonctions pures, controle :
// scripts/test-audit-3-accord.mts.
import type { ErreurEnvoi, ResultatEnvoi } from "@/lib/forms/envoi-formulaire";

export type Coordonnees = { email?: string; phone?: string };
export type RetourAccord = "accepted" | "declined" | ErreurEnvoi;

/** Identite d'une coordonnee, sans majuscules ni separateurs. */
export const cleContact = (c: Coordonnees): string => `${(c.email ?? "").trim().toLowerCase()}|${(c.phone ?? "").replace(/\D/g, "")}`;

/** Coordonnees du dernier tour qui en porte, si le visiteur n'a pas encore repondu pour elles. */
export function contactEnAttente(tours: readonly (Coordonnees | null | undefined)[], repondus: readonly string[]): Coordonnees | null {
  const dernier = [...tours].reverse().find(Boolean) ?? null;
  return dernier && !repondus.includes(cleContact(dernier)) ? dernier : null;
}

/**
 * Suite a donner. Echec de l'enregistrement : pas de reponse acquise, la carte
 * reste ouverte et le visiteur peut recommencer. Refus : acquis dans tous les
 * cas, rien n'a ete garde.
 */
export function issueAccord(decision: "accept" | "decline", res: ResultatEnvoi): { repondu: boolean; retour: RetourAccord } {
  if (decision === "decline") return { repondu: true, retour: "declined" };
  return res.ok ? { repondu: true, retour: "accepted" } : { repondu: false, retour: res.erreur };
}
