// Texte d'un visiteur avant son enregistrement (journal d'Elena, questions
// sans bonne reponse ; audit B12). Meme nettoyage que la passerelle vers une
// IA : noms de la base, noms annonces, numeros, adresses, puis liste fermee
// des mots du site. Ce qu'une barriere arrete encore est retire.
// Si une verification est impossible (base des noms illisible), le texte
// n'est pas garde du tout. Serveur seulement.
import { barrieres, masquerContactsVisiteur } from "@/lib/ia/barrieres";
import { indexDesContacts } from "@/lib/ia/contacts-base";
import { cleMot, gardeParLeVisiteur, MOTS_AUSSI_NOMS, nettoyerTexteVisiteur, NOMS_FREQUENTS, normaliser } from "@/lib/ia/nettoyage";
import { vocabulaireDuSite } from "@/lib/ia/vocabulaire";

export const TEXTE_NON_GARDE = "[texte non gardé]";
const RETIRE = "[retiré]";
/** Passages retires un par un ; au-dela, rien n'est garde. */
const ESSAIS_MAX = 25;

export async function texteSansPersonne(texte: string): Promise<string> {
  try {
    const base = await indexDesContacts();
    if (!base.ok) return TEXTE_NON_GARDE;
    const vocabulaire = await vocabulaireDuSite();
    const garder = (mot: string) => NOMS_FREQUENTS.has(cleMot(mot)) || MOTS_AUSSI_NOMS.has(cleMot(mot)) || gardeParLeVisiteur(mot, vocabulaire);
    let s = nettoyerTexteVisiteur(masquerContactsVisiteur(normaliser(texte), base.index, garder), vocabulaire);
    for (let i = 0; i < ESSAIS_MAX; i++) {
      const b = barrieres(s);
      if (!b) return s;
      const reste = s.split(b.mot).join(RETIRE);
      if (!b.mot || reste === s) break;
      s = reste;
    }
  } catch {
    // Nettoyage impossible : rien n'est garde.
  }
  return TEXTE_NON_GARDE;
}
