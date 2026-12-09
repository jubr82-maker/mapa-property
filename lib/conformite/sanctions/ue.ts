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
  let courante: { id: string; type: "personne" | "entite"; noms: string[]; naissances: string[]; nationalites: string[]; programme: string | null } | null = null;
  parcourirXml(xml, {
    ouverture(nom, a) {
      if (nom === "export") version = a.generationDate ?? "";
      else if (nom === "sanctionEntity") {
        courante = { id: a.euReferenceNumber || a.logicalId || "", type: "entite", noms: [], naissances: [], nationalites: [], programme: null };
      } else if (courante) {
        const c = courante as NonNullable<typeof courante>;
        if (nom === "subjectType") c.type = a.code === "person" || a.classificationCode === "P" ? "personne" : "entite";
        else if (nom === "nameAlias") {
          const entier = a.wholeName || [a.firstName, a.middleName, a.lastName].filter(Boolean).join(" ");
          if (entier) c.noms.push(entier);
        } else if (nom === "birthdate") {
          const d = a.birthdate || a.year || "";
          if (d) c.naissances.push(d);
        } else if (nom === "citizenship") {
          const p = a.countryIso2Code || a.countryDescription || "";
          if (p && p !== "00") c.nationalites.push(p);
        } else if (nom === "regulation" && !c.programme && a.programme) c.programme = a.programme;
      }
    },
    fermeture(nom) {
      if (nom === "sanctionEntity" && courante) {
        const c = courante as NonNullable<typeof courante>;
        const e = finaliserEntree({ identifiant_source: c.id, type_entree: c.type, noms: c.noms, dates_naissance: c.naissances, nationalites: c.nationalites, programme: c.programme });
        if (e) entrees.push(e);
        courante = null;
      }
    },
  });
  return { liste: "ue", version, entrees };
}
