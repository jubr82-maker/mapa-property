// Audit I215 : valeurs d'un type du code, quand il n'existe pas de liste. Une
// valeur ajoutee ou retiree du type est une erreur de tsc, jamais un oubli.
export const toutes = <T extends string>(valeurs: Record<T, 1>): T[] => Object.keys(valeurs) as T[];
