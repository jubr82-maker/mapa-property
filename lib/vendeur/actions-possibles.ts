// Actions qu'un vendeur peut demander (25 dec. 2026) : liste fermee, sans
// texte libre. Leger : lu aussi par le navigateur.
export const ACTIONS_VENDEUR = ["rappel", "prix", "photos", "visites"] as const;
export type ActionVendeur = (typeof ACTIONS_VENDEUR)[number];
export const estActionVendeur = (v: unknown): v is ActionVendeur => (ACTIONS_VENDEUR as readonly unknown[]).includes(v);
