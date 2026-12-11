// Contact complet (dec. 2026) : adresse en 4 champs verifiee au Luxembourg
// (code postal L-1234 existant, ville de la liste officielle du projet).
// Serveur et tests : la liste des localites (64 Ko) n'est jamais envoyee
// entiere au navigateur (le formulaire recoit seulement codes et villes).
import { estCodePays } from "@/lib/geo/pays";
import { LU_LOCALITIES } from "@/lib/geo/lu-localities";
import { getLuxembourgLocalityNames } from "@/lib/geo/luxembourg-communes";
import { codePostalLu, villesPourCode, type Adresse, type PlageCodePostal } from "@/lib/crm/fiche";

// La liste porte des codes (« 3311 ») et des plages (« 3409-3437 »).
const PLAGES: PlageCodePostal[] = LU_LOCALITIES.flatMap((l) =>
  l.postalCodes.flatMap((cp): PlageCodePostal[] => {
    const m = /^(\d{4})(?:-(\d{4}))?$/.exec(cp.trim());
    return m ? [[Number(m[1]), Number(m[2] ?? m[1]), l.name]] : [];
  }),
);
// Villes : localites officielles (lib/geo/luxembourg-communes.ts) et localites des codes postaux.
const VILLES_LU = new Set([...getLuxembourgLocalityNames(), ...LU_LOCALITIES.map((l) => l.name)]);

/** Le code postal existe-t-il au Luxembourg (liste officielle du projet) ? */
export const codePostalLuConnu = (v: string | null | undefined) => {
  const c = codePostalLu(v);
  return !!c && villesPourCode(PLAGES, c).length > 0;
};

/** Localites qui portent ce code postal (pour proposer la ville). */
export function villesDuCodePostal(v: string | null | undefined): string[] {
  return villesPourCode(PLAGES, v);
}

export const villeLuConnue = (v: string | null | undefined) => typeof v === "string" && VILLES_LU.has(v);

/** Validation de l'adresse : au Luxembourg, code postal et ville verifies. */
export function validerAdresse(a: Adresse): string | null {
  for (const k of ["rue", "code_postal", "ville"] as const) {
    const v = a[k];
    if (v !== null && (typeof v !== "string" || v.length > 200)) return `adresse_${k}`;
  }
  if (a.pays !== null && !estCodePays(a.pays)) return "adresse_pays";
  if (a.pays === "LU") {
    if (a.code_postal && !codePostalLuConnu(a.code_postal)) return "adresse_code_postal";
    if (a.ville && !villeLuConnue(a.ville)) return "adresse_ville";
    // Code postal et ville verifies ensemble : la ville doit porter ce code.
    if (a.code_postal && a.ville && !villesDuCodePostal(a.code_postal).includes(a.ville)) return "adresse_ville";
  }
  return null;
}


/** Plages de codes postaux du Luxembourg et leur localite, pour le formulaire (proposition de la ville). */
export const codesPostauxLu = (): PlageCodePostal[] => PLAGES;

/** Villes du Luxembourg acceptees (liste fermee du formulaire). */
export const villesLu = (): string[] => [...VILLES_LU].sort((a, b) => a.localeCompare(b, "fr"));
