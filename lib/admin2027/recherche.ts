// « Rechercher ou agir » (janv. 2027) : ce qui passe en premier, la fiche ou
// la page. Module pur, regles fixes, aucune IA.
import { plierRecherche } from "@/lib/admin/menu-disposition";

/** Lettres, separateur facultatif, puis chiffres : C-2027-0001, KYC-2026-0002, B 2026 031. */
const REFERENCE = /^[a-z]{1,6}[- ]?\d[\d -]*$/;
export const ressembleAReference = (q: string): boolean => REFERENCE.test(plierRecherche(q));

/**
 * La fiche passe devant quand la requete ressemble a une reference, commence
 * une reference trouvee, ou est le debut des mots du nom d'un contact trouve.
 * Le nom exact d'une page ou d'une action garde la page devant.
 */
export function ficheEnPremier(requete: string, fiches: readonly { genre: "bien" | "contact"; reference: string; nom: string }[], noms: readonly string[]): boolean {
  const q = plierRecherche(requete);
  if (!q || !fiches.length) return false;
  if (ressembleAReference(q) || (/\d/.test(q) && fiches.some((f) => plierRecherche(f.reference).startsWith(q)))) return true;
  if (noms.some((n) => plierRecherche(n) === q)) return false;
  const mots = q.split(" ");
  return fiches.some((f) => {
    const nom = plierRecherche(f.nom).split(/[\s'-]+/);
    return f.genre === "contact" && mots.every((m) => nom.some((n) => n.startsWith(m)));
  });
}
