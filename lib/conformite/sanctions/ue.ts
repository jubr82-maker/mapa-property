// Chantier 2A (dec. 2026) : lecteur du fichier XML officiel de l'Union
// europeenne (liste consolidee des sanctions financieres, format
// « xmlFullSanctionsList_1_1 »). Elements lus :
//   <export generationDate="...">               version de la liste
//   <sanctionEntity logicalId euReferenceNumber>  une entree
//     <subjectType code="person|enterprise">
//     <nameAlias wholeName firstName middleName lastName>
//     <birthdate birthdate year>
//     <citizenship countryIso2Code countryDescription>
//     <regulation programme>
// Teste sur un petit fichier d'exemple fabrique (scripts/exemples/).
import { parcourirXml } from "@/lib/conformite/sanctions/xml";
import { finaliserEntree, type EntreeSanctions, type ListeLue } from "@/lib/conformite/sanctions/types";

export const URL_LISTE_UE = "https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw";

export function lireListeUE(xml: string): ListeLue {
  let version = "";
  const entrees: EntreeSanctions[] = [];
  let courante: { id: string; type: "personne" | "entite"; noms: string[]; naissances: string[]; nationalites: string[]; programme: string | null; lieux: string[]; pieces: string[]; remarques: string[] } | null = null;
  // Contact complet : texte de <remark> (motifs), lieux de naissance, pieces.
  let dansRemarque = false;
  const sansInconnu = (v: string | undefined) => (v && v.toUpperCase() !== "UNKNOWN" && v !== "00" ? v : "");
  parcourirXml(xml, {
    ouverture(nom, a, autoFermee) {
      if (nom === "export") version = a.generationDate ?? "";
      else if (nom === "sanctionEntity") {
        courante = { id: a.euReferenceNumber || a.logicalId || "", type: "entite", noms: [], naissances: [], nationalites: [], programme: null, lieux: [], pieces: [], remarques: [] };
      } else if (courante) {
        const c = courante as NonNullable<typeof courante>;
        if (nom === "subjectType") c.type = a.code === "person" || a.classificationCode === "P" ? "personne" : "entite";
        else if (nom === "nameAlias") {
          const entier = a.wholeName || [a.firstName, a.middleName, a.lastName].filter(Boolean).join(" ");
          if (entier) c.noms.push(entier);
        } else if (nom === "birthdate") {
          const d = a.birthdate || a.year || "";
          if (d) c.naissances.push(d);
          const lieu = [a.city, a.place, a.region, sansInconnu(a.countryDescription)].filter(Boolean).join(", ");
          if (lieu) c.lieux.push(lieu);
        } else if (nom === "identification") {
          const p = [a.identificationTypeDescription, a.number, sansInconnu(a.countryDescription)].filter(Boolean).join(", ");
          if (p) c.pieces.push(p);
        } else if (nom === "remark" && !autoFermee) {
          dansRemarque = true;
        } else if (nom === "citizenship") {
          const p = a.countryIso2Code || a.countryDescription || "";
          if (p && p !== "00") c.nationalites.push(p);
        } else if (nom === "regulation" && !c.programme && a.programme) c.programme = a.programme;
      }
    },
    texte(t) {
      if (dansRemarque && courante) (courante as NonNullable<typeof courante>).remarques.push(t);
    },
    fermeture(nom) {
      if (nom === "remark") dansRemarque = false;
      if (nom === "sanctionEntity" && courante) {
        const c = courante as NonNullable<typeof courante>;
        const e = finaliserEntree({
          identifiant_source: c.id, type_entree: c.type, noms: c.noms, dates_naissance: c.naissances, nationalites: c.nationalites, programme: c.programme,
          lieux_naissance: c.lieux, pieces: c.pieces, motifs: c.remarques.join(" ").trim() || null,
        });
        if (e) entrees.push(e);
        courante = null;
      }
    },
  });
  return { liste: "ue", version, entrees };
}
