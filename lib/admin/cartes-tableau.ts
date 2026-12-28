// Tableaux de l'admin en cartes sur telephone (AdminTableCards) : regles du
// clavier, en fonctions pures (audit IA96). Une carte qui a un detail replie
// recoit le clavier et dit si elle est ouverte ; sur ordinateur le tableau
// montre tout, la ligne reste une ligne ordinaire.
export function attributsCarte({ telephone, repliees, ouverte }: { telephone: boolean; repliees: number; ouverte: boolean }): { tabindex: string | null; "aria-expanded": string | null } {
  if (!telephone || repliees === 0) return { tabindex: null, "aria-expanded": null };
  return { tabindex: "0", "aria-expanded": String(ouverte) };
}

export const toucheOuvre = (touche: string): boolean => touche === "Enter" || touche === " ";
