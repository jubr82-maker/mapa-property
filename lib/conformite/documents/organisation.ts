// Espace conformite (dec. 2026) : documents internes a faire signer ou
// approuver par le gerant, preremplis a partir des modeles 07 et 08 :
//   - nomination : decision de nomination du responsable et du suppleant
//     (extrait du modele 07, partie 2) ;
//   - politique : politique et procedure anti-blanchiment (modele 07) ;
//   - evaluation : evaluation des risques (modele 08), chiffres de l'annee
//     calcules par le CRM.
// Aucun nom de client : seulement l'equipe (gerant, suppleant) et des chiffres.
import type { Document } from "@/lib/conformite/documents/modele";
import { MODELES_TEXTE } from "@/lib/conformite/documents/modeles-sources";
import { documentDepuisTexte, extraitEntre, type Valeurs } from "@/lib/conformite/documents/modele-texte";
import { RCS_DOCUMENTS } from "@/lib/legal/ligne-legale";

export type DonneesOrganisation = {
  responsable: string | null;
  suppleant: string | null;
  /** Dates deja au format JJ/MM/AAAA. */
  goamlLe: string | null;
  politiqueVersion: string | null;
  aujourdhui: string;
  /** Chiffres de l'annee (evaluation des risques), deja ecrits en clair. */
  chiffres?: {
    ventes: string;
    locations: string;
    societes: string;
    nonResidents: string;
    distance: string;
    pays: string;
    prixMax: string;
  } | null;
};

export const TITRES_ORGANISATION = {
  nomination: "Décision de nomination du responsable anti-blanchiment et du suppléant",
  politique: "Politique et procédure anti-blanchiment",
  evaluation: "Évaluation des risques de MAPA Property",
} as const;

export const FICHIERS_ORGANISATION = {
  nomination: "Nomination-responsable-anti-blanchiment",
  politique: "07-Politique-anti-blanchiment",
  evaluation: "08-Evaluation-des-risques",
} as const;

const texte = (k: "07" | "08") => MODELES_TEXTE[k].replaceAll("{{RCS}}", RCS_DOCUMENTS);

function valeursEquipe(d: DonneesOrganisation): Valeurs {
  return {
    "Gérant": d.responsable,
    "Responsable anti-blanchiment": d.responsable,
    "Suppléant": d.suppleant,
    "Accès goAML actif depuis le": d.goamlLe,
  };
}

export function documentNomination(d: DonneesOrganisation): Document {
  const partie = extraitEntre(texte("07"), /^2\. Organisation et responsabilit/, /^3\. /);
  const source = [
    TITRES_ORGANISATION.nomination,
    "Extrait du modèle 07, Politique et procédure anti-blanchiment",
    "DOCUMENT INTERNE CONFIDENTIEL",
    "Document interne. À signer par le gérant et par le responsable, puis à déposer signé dans l'espace conformité.",
    partie,
  ].join("\n\n");
  return documentDepuisTexte(TITRES_ORGANISATION.nomination, source, { prefixe: "nom", valeurs: valeursEquipe(d) });
}

export function documentPolitique(d: DonneesOrganisation): Document {
  return documentDepuisTexte(TITRES_ORGANISATION.politique, texte("07"), {
    prefixe: "pol",
    valeurs: { ...valeursEquipe(d), Version: d.politiqueVersion, "Approuvée par": d.responsable },
  });
}

export function documentEvaluation(d: DonneesOrganisation): Document {
  const c = d.chiffres;
  return documentDepuisTexte(TITRES_ORGANISATION.evaluation, texte("08"), {
    prefixe: "eva",
    valeurs: {
      "Établie le": d.aujourdhui,
      Par: d.suppleant,
      "Approuvé par": d.responsable,
      "Nombre de ventes": c?.ventes,
      "Nombre de locations, dont loyers de 10\u00a0000\u00a0€ par mois ou plus": c?.locations,
      "Part des clients sociétés": c?.societes,
      "Part des clients non résidents": c?.nonResidents,
      "Part des clients jamais rencontrés en personne": c?.distance,
      "Pays des biens et des clients": c?.pays,
      "Prix le plus élevé traité": c?.prixMax,
    },
  });
}

export function documentOrganisation(cle: keyof typeof TITRES_ORGANISATION, d: DonneesOrganisation): Document {
  if (cle === "nomination") return documentNomination(d);
  if (cle === "politique") return documentPolitique(d);
  return documentEvaluation(d);
}
