// Paquet de cartes du briefing (janv. 2027) : deplacements, glisser et
// raccourcis. Module pur, sans navigateur, controle par test-admin-2027-briefing.

/** Distance a parcourir pour changer de carte, en pixels. */
export const SEUIL_GLISSER = 70;
/** En dessous, le geste reste un simple clic. */
export const SEUIL_TENIR = 6;

export type Sens = -1 | 1;

/** Carte suivante ou precedente ; apres la derniere revient la premiere. */
export const allerVers = (position: number, n: number, sens: Sens): number => (n > 0 ? (position + sens + n) % n : 0);
/** Position gardee dans les bornes quand une carte quitte le paquet. */
export const borner = (position: number, n: number): number => Math.max(0, Math.min(position, n - 1));

/** Vers la gauche : carte suivante. Vers la droite : precedente. Trop court ou surtout vertical : rien. */
export function glisser(dx: number, dy: number): Sens | 0 {
  if (Math.abs(dx) < SEUIL_GLISSER || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

export type Commande = "ouvrir" | "modifier" | "plus_tard" | "suivante" | "precedente";
export type Touche = { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; repeat?: boolean };
/** Ou se trouve le curseur : nulle part, sur un bouton ou un lien, dans un champ ou une fenetre. */
export type Foyer = "libre" | "controle" | "occupe";

/**
 * Entree ouvre, E modifie, L remet a demain, les fleches changent de carte.
 * Jamais pendant une saisie ni dans une fenetre ; sur un bouton ou un lien,
 * Entree garde son role habituel.
 */
export function raccourci(t: Touche, foyer: Foyer): Commande | null {
  if (foyer === "occupe" || t.ctrlKey || t.metaKey || t.altKey || t.shiftKey) return null;
  if (t.key === "ArrowRight") return "suivante";
  if (t.key === "ArrowLeft") return "precedente";
  if (t.repeat) return null;
  if (t.key === "Enter") return foyer === "libre" ? "ouvrir" : null;
  const k = t.key.toLowerCase();
  return k === "e" ? "modifier" : k === "l" ? "plus_tard" : null;
}
