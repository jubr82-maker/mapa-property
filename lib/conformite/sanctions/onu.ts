// Chantier 2A (dec. 2026) : lecteur du fichier XML officiel des Nations unies
// (liste consolidee du Conseil de securite). Elements lus :
//   <CONSOLIDATED_LIST dateGenerated="...">       version de la liste
//   <INDIVIDUAL> ou <ENTITY>                       une entree
//     <REFERENCE_NUMBER> (sinon <DATAID>)
//     <FIRST_NAME> <SECOND_NAME> <THIRD_NAME> <FOURTH_NAME>
//     <INDIVIDUAL_ALIAS>/<ENTITY_ALIAS> <ALIAS_NAME>
//     <INDIVIDUAL_DATE_OF_BIRTH> <DATE> ou <YEAR>
//     <NATIONALITY> <VALUE>
//     <UN_LIST_TYPE>
// Teste sur un petit fichier d'exemple fabrique (scripts/exemples/).
import { parcourirXml } from "@/lib/conformite/sanctions/xml";
import { finaliserEntree, type EntreeSanctions, type ListeLue } from "@/lib/conformite/sanctions/types";

export const URL_LISTE_ONU = "https://scsanctions.un.org/resources/xml/en/consolidated.xml";

const PARTIES_NOM = ["FIRST_NAME", "SECOND_NAME", "THIRD_NAME", "FOURTH_NAME"];

export function lireListeONU(xml: string): ListeLue {
  let version = "";
  const entrees: EntreeSanctions[] = [];
  const pile: string[] = [];
  let c: { type: "personne" | "entite"; ref: string; dataid: string; parties: Record<string, string>; noms: string[]; naissances: string[]; nationalites: string[]; programme: string | null; lieux: string[]; pieces: string[]; motifs: string[] } | null = null;
  // Contact complet : lieu de naissance et piece en cours de lecture (morceaux).
  let morceaux: string[] = [];
  parcourirXml(xml, {
    ouverture(nom, a, autoFermee) {
      if (nom === "CONSOLIDATED_LIST") version = a.dateGenerated ?? "";
      if (nom === "INDIVIDUAL" || nom === "ENTITY") {
        c = { type: nom === "INDIVIDUAL" ? "personne" : "entite", ref: "", dataid: "", parties: {}, noms: [], naissances: [], nationalites: [], programme: null, lieux: [], pieces: [], motifs: [] };
      }
      if (nom === "INDIVIDUAL_PLACE_OF_BIRTH" || nom === "INDIVIDUAL_DOCUMENT") morceaux = [];
      if (!autoFermee) pile.push(nom);
    },
    texte(t) {
      if (!c) return;
      const e = c as NonNullable<typeof c>;
      const nom = pile[pile.length - 1];
      const parent = pile[pile.length - 2];
      const v = t.trim();
      if (!v) return;
      if (PARTIES_NOM.includes(nom) && (parent === "INDIVIDUAL" || parent === "ENTITY")) e.parties[nom] = (e.parties[nom] ? `${e.parties[nom]} ` : "") + v;
      else if (nom === "ALIAS_NAME") e.noms.push(v);
      else if (nom === "REFERENCE_NUMBER") e.ref = v;
      else if (nom === "DATAID") e.dataid = v;
      else if ((nom === "DATE" || nom === "YEAR") && parent === "INDIVIDUAL_DATE_OF_BIRTH") e.naissances.push(v);
      else if (nom === "VALUE" && parent === "NATIONALITY") e.nationalites.push(v);
      else if (nom === "UN_LIST_TYPE") e.programme = v;
      else if (nom === "COMMENTS1") e.motifs.push(v);
      else if ((parent === "INDIVIDUAL_PLACE_OF_BIRTH" && ["CITY", "STATE_PROVINCE", "COUNTRY"].includes(nom)) || (parent === "INDIVIDUAL_DOCUMENT" && ["TYPE_OF_DOCUMENT", "NUMBER", "ISSUING_COUNTRY", "COUNTRY_OF_ISSUE"].includes(nom))) morceaux.push(v);
    },
    fermeture(nom) {
      if (pile[pile.length - 1] === nom) pile.pop();
      if (c && (nom === "INDIVIDUAL_PLACE_OF_BIRTH" || nom === "INDIVIDUAL_DOCUMENT") && morceaux.length) {
        (nom === "INDIVIDUAL_PLACE_OF_BIRTH" ? (c as NonNullable<typeof c>).lieux : (c as NonNullable<typeof c>).pieces).push(morceaux.join(", "));
        morceaux = [];
      }
      if ((nom === "INDIVIDUAL" || nom === "ENTITY") && c) {
        const e = c as NonNullable<typeof c>;
        const principal = PARTIES_NOM.map((k) => e.parties[k]).filter(Boolean).join(" ");
        const fin = finaliserEntree({
          identifiant_source: e.ref || e.dataid,
          type_entree: e.type,
          nom_principal: principal || undefined,
          noms: [principal, ...e.noms],
          dates_naissance: e.naissances,
          nationalites: e.nationalites,
          programme: e.programme,
          lieux_naissance: e.lieux,
          pieces: e.pieces,
          motifs: e.motifs.join(" ").trim() || null,
        });
        if (fin) entrees.push(fin);
        c = null;
      }
    },
  });
  return { liste: "onu", version, entrees };
}
