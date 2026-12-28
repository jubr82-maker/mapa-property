// Serie 4 (26 dec. 2026) : seul changement voulu de save() dans
// components/admin/PropertyEditForm.tsx (decision de Julien : un changement
// de type de mandat qui couperait des liens d'espace vendeur demande une
// confirmation). Les tests qui figent save() octet pour octet retirent
// EXACTEMENT ce changement (texte fixe, present une seule fois) puis
// comparent le reste octet pour octet, comme avant.
import { strict as assert } from "node:assert";

const AVANT_1 = "        const result = await updateProperty(propertyId, {\n";
const APRES_1 = "        const payload: Parameters<typeof updateProperty>[1] = {\n";
const AVANT_2 = "          city: cityOut,\n        });\n        if (result.ok) {\n";
const APRES_2 = [
  "          city: cityOut,",
  "        };",
  "        let result = await updateProperty(propertyId, payload);",
  "        // Serie 4 (26/12) : le changement de type de mandat couperait des",
  "        // liens d'espace vendeur en cours. Le serveur refuse et dit combien ;",
  "        // l'ecran avertit et n'envoie la confirmation que si on accepte.",
  "        if (!result.ok && result.liensVendeur) {",
  "          if (!window.confirm(result.error)) {",
  '            setError(t("mandate_change_cancelled"));',
  "            return;",
  "          }",
  "          result = await updateProperty(propertyId, { ...payload, confirm_mandate_change: true });",
  "        }",
  "        if (result.ok) {",
  "",
].join("\n");

// Audit du 28 dec. 2026, IA64 (priorite de Julien) : la fiche dit quel statut
// elle montrait a l'ouverture, et suit l'etat reel rendu par le serveur. Meme
// methode : texte fixe, present une seule fois, retire tel quel.
const IA64_1 = "          status_from: baseline.status,\n";
const IA64_2 = [
  "          // IA64 (28/12) : statut change ailleurs depuis l'ouverture de la",
  "          // fiche. Il n'est pas touche ; l'ecran montre l'etat reel et le dit.",
  "          const reel = result.status;",
  "          if (reel) {",
  '            setFeedback(result.note ?? t("saved"));',
  '            set("status", reel);',
  "            setBaseline({ ...form, status: reel });",
  "          }",
  "",
].join("\n");

// Audit du 28 dec. 2026, IA75 (liens vendeur non coupes : l'ecran le dit) et
// IA69 (plus de message technique du navigateur). Meme methode.
const IA75 = "          if (result.avertissement) setError(result.avertissement);\n";
const IA69_AVANT = '      } catch (err) {\n        setError(err instanceof Error ? err.message : t("err_unknown"));\n      }\n';
const IA69_APRES = '      } catch {\n        setError(t("err_network_unknown"));\n      }\n';

// Audit du 28 dec. 2026, IA67 (un champ vide par Julien vide aussi l'ancienne
// colonne) : fonction ajoutee AVANT save(). Meme methode : texte fixe complet.
const IA67 = [
  "  /**",
  "   * Champs du modele. IA67 (28 dec. 2026) : un champ rempli puis vide par",
  "   * Julien vide aussi l'ancienne colonne qui le recopie (Prestations, Usage",
  "   * actuel, stationnement). Un champ jamais rempli n'y touche pas.",
  "   */",
  "  function changerModele(next: ListingData) {",
  '    const vide = (k: "highlights" | "affectation") => listingData.written.fr[k].trim() !== "" && next.written.fr[k].trim() === "";',
  "    const places = (d: ListingData) => d.facts.parking_indoor ?? d.facts.garage_spaces ?? d.facts.parking_outdoor ?? null;",
  '    if (vide("highlights")) set("amenities", "");',
  '    if (vide("affectation")) set("current_use", "");',
  '    if (places(listingData) !== null && places(next) === null) set("parking", "");',
  "    setListingData(next);",
  "  }",
  "",
  "",
].join("\n");

const compte = (s: string, x: string) => s.split(x).length - 1;

/** Formulaire sans la fonction d'IA67. Echoue si elle n'y est pas telle quelle, une seule fois. */
export function formulaireSansIA67(src: string): string {
  assert.equal(compte(src, IA67), 1, "IA67 : champ vide, ancienne colonne videe");
  return src.replace(IA67, "");
}

/** save() d'aujourd'hui, sans les changements de la serie 4 et d'IA64. Echoue si l'un d'eux n'y est pas tel quel. */
export function saveSansSerie4(save: string): string {
  assert.equal(compte(save, APRES_1), 1, "serie 4 : objet de la requete");
  assert.equal(compte(save, APRES_2), 1, "serie 4 : confirmation du changement de mandat");
  assert.equal(compte(save, IA64_1), 1, "IA64 : statut montre a l'ouverture");
  assert.equal(compte(save, IA64_2), 1, "IA64 : etat reel rendu par le serveur");
  assert.equal(compte(save, IA75), 1, "IA75 : avertissement affiche");
  assert.equal(compte(save, IA69_APRES), 1, "IA69 : message clair");
  return save.replace(APRES_1, AVANT_1).replace(APRES_2, AVANT_2).replace(IA64_1, "").replace(IA64_2, "").replace(IA75, "").replace(IA69_APRES, IA69_AVANT);
}
