import { luxembourgIsoDate } from "@/lib/datetime";

/**
 * Annee affichee apres le signe © (audit J64) : l'annee en cours, a l'heure de
 * Luxembourg. Une page fixe la prend quand elle est fabriquee. Jamais pour une
 * date de version, de loi ou de source.
 */
export function anneeCopyright(maintenant: Date = new Date()): string {
  return luxembourgIsoDate(maintenant).slice(0, 4);
}
