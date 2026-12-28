// Bornes de la demande d'estimation cote serveur (audit du 28 dec. 2026, F28) :
// les memes que celles du questionnaire (estimate-questionnaire-logic.ts,
// stepReady). Une valeur impossible est retiree, la demande n'est pas perdue ;
// la route refuse ensuite s'il manque l'etat ou la surface. Le reste de la fiche
// est borne par nettoyerProjetVente et nettoyerFiche (lib/crm/vendeurs-projet.ts).
import { ARES_MAX, WORK_AMOUNT_MAX, WORK_CATEGORIES, WORK_YEAR_MIN } from "@/components/forms/estimate-questionnaire-logic";
import { boundedNumber } from "@/lib/validators/input";

const ETATS = ["new", "renovated", "good", "to_renovate"];
const NIVEAUX_TRAVAUX = ["gros", "moyens", "petits", "aucun"];
const TERRAIN_MAX = ARES_MAX * 100;
const EXTERIEUR_MAX = 5000;
const JARDIN_MAX = 100_000;
/** 20 places et 20 garages fermes, comptes ensemble. */
const PLACES_INTERIEURES_MAX = 40;
const PLACES_EXTERIEURES_MAX = 20;

export function bornerEstimation(b: Record<string, unknown>, anneeEnCours: number): void {
  const bornes: Record<string, readonly [number, number]> = {
    livingSurface: [10, b.type === "immeuble" ? 1_000_000 : 100_000],
    surfaceTotal: [1, 1_000_000],
    landSurface: [1, TERRAIN_MAX],
    terraceSurface: [0, EXTERIEUR_MAX],
    terraceArea: [0, EXTERIEUR_MAX],
    balconyArea: [0, EXTERIEUR_MAX],
    gardenArea: [0, JARDIN_MAX],
    parkingInterior: [0, PLACES_INTERIEURES_MAX],
    parkingIndoor: [0, PLACES_INTERIEURES_MAX],
    parkingExterior: [0, PLACES_EXTERIEURES_MAX],
    parkingOutdoor: [0, PLACES_EXTERIEURES_MAX],
    worksYear: [WORK_YEAR_MIN, anneeEnCours + 1],
    worksAmount: [0, WORK_CATEGORIES.length * WORK_AMOUNT_MAX],
  };
  for (const [cle, [min, max]] of Object.entries(bornes)) {
    const n = boundedNumber(b[cle], min, max);
    if (n === null) delete b[cle];
    else b[cle] = n;
  }
  for (const cle of ["vefa", "cellar"]) if (typeof b[cle] !== "boolean") delete b[cle];
  if (!ETATS.includes(b.state as string)) delete b.state;
  if (!NIVEAUX_TRAVAUX.includes(b.worksLevel as string)) delete b.worksLevel;
}
