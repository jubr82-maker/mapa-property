// Prochaine signature d'une affaire (janv. 2027) : une seule regle pour la
// carte du Briefing, le dossier de conformite, la fiche et la liste des
// affaires. Module pur : aucune lecture en base, aucun texte d'ecran.
import { luxembourgIsoDate } from "@/lib/datetime";

export type SignaturePrevue = { signature: "compromis" | "bail" | "acte"; date: string; dans: number };

const JOUR_MS = 86_400_000;

/** Jours entre aujourd'hui et une date AAAA-MM-JJ (calendrier de Luxembourg). */
export const joursAvant = (date: string, maintenant: Date): number => Math.round((Date.parse(date.slice(0, 10)) - Date.parse(luxembourgIsoDate(maintenant))) / JOUR_MS);

/**
 * La plus proche des signatures prevues, aujourd'hui ou plus tard ; null :
 * aucune date notee, ou date passee. `fenetre` : nombre de jours au plus.
 */
export function prochaineSignature(
  a: { signature: "compromis" | "bail"; compromisPrevu: string | null; compromisFait: boolean; actePrevu: string | null },
  maintenant: Date,
  fenetre: number = Number.POSITIVE_INFINITY,
): SignaturePrevue | null {
  const dans = (d: string | null, signature: SignaturePrevue["signature"]): SignaturePrevue[] => {
    if (!d) return [];
    const n = joursAvant(d, maintenant);
    return n >= 0 && n <= fenetre ? [{ signature, date: d.slice(0, 10), dans: n }] : [];
  };
  return [...(a.compromisFait ? [] : dans(a.compromisPrevu, a.signature)), ...dans(a.actePrevu, "acte")].sort((x, y) => x.dans - y.dans)[0] ?? null;
}
