# Domaine H, seconde partie : preuves de l'agent 1

Un seul défaut temporaire à la fois, annulé tout de suite. « Oui, vide » = l'Edit inverse a été fait, `git diff --stat` du fichier est vide et le contrôle redonne son résultat de départ.

| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |
|---|---|---|---|---|
| admin/test-correction-claude | lib/claude/pricing.ts:24, tarif écrit `10` devient `12` | 2a, coût et tarif : « 12 !== 10 » | VU | Oui, vide, 19 / 0 |
| admin/test-import-annonce | lib/import-listing/fetch-image.ts:34, `https:` seul devient `https:` ou `http:` | 5b, seules des adresses https : l'adresse http est acceptée | VU | Oui, vide, 24 / 0 |
| geo/test-lu-localities | lib/admin/property-location.ts:43, `!findLuPlace(...)` devient `!city` | « serveur : localité inventée refusée » : Villebidon accepté (:96) | VU | Oui, vide, 11 / 0 |
| geo/test-lu-locality-picker | components/forms/LuLocalityPicker.tsx:248, `name={LU_PICKER_SEARCH_NAME}` devient `name="city"` | « rendu ouvert : case de recherche neutre » : le nom attendu est absent (:114) | VU | Oui, vide, 8 / 0 |
| payroll/test-lu-salaire | lib/payroll/lu-parametres-2026.ts:69, `0.085` devient `0.08` | « paramètres 2026 » : 0.08 au lieu de 0.085 (:41) | VU | Oui, vide, 10 / 0 |
| payroll/test-remuneration | lib/payroll/remuneration.ts:83, `? 0 : chargesPeriod` devient `? 0 : 0` | Charges prises sur la part MAPA : « 0 !== 7493.76 » (:61) | VU | Oui, vide, 10 / 0 |
| payroll/test-reserve-previsionnel | lib/payroll/remuneration.ts:123, `current - 1` devient `current` | Salaire versé le dernier jour du mois : 1 au lieu de 0 (:73) | VU | Oui, vide, 9 / 0 |
| seo/test-agency-data | 1) lib/seo.ts:23, numéro de rue 26 devient 27. 2) lib/seo.ts:72, date de création changée | 1) aucune : le contrôle compare l'adresse à elle-même, seule la localité est vérifiée. 2) date de création (:13) | 1) NON VU. 2) VU | Oui, vide deux fois, 1 / 0 |
| seo/test-alts (échoue au départ, :34) | 1) app/[locale]/blog/[slug]/page.tsx:115, `fillEmptyImageAlts` retiré. 2) lib/blog/image-alts.ts:15, texte alternatif non ajouté | 1) même échec :34 qu'au départ, rien de nouveau. 2) nouvel échec :30, image sans texte | 1) NON VU (masqué par l'échec de départ). 2) VU | Oui, vide deux fois, même échec de départ :34 |
| seo/test-blog-seo | lib/blog/seo-meta.ts:28, `blogLang(locale)` devient `blogLang("fr")` | Champs Google de la langue de la page, et jamais le français pour EN et DE (2 échecs) | VU | Oui, vide, 6 / 0 |
| seo/test-blog-slug | lib/data.ts:951, `.map(withLowerSlug)` retiré des articles liés | Adresse renvoyée en minuscules partout : « 2 !== 3 » | VU | Oui, vide, 7 / 0 |
| seo/test-city-activation | lib/city-indexing.ts:25, `publishedProperties > 0` retiré | Un bien publié active Saint-Tropez : « false !== true » (:25) | VU | Oui, vide, 7 / 0 |
| seo/test-city-attach (échoue au départ, :91) | 1) lib/data.ts:504, étiquette `cityPropertiesTag(citySlug)` retirée. 2) lib/city-match.ts:12, `.toLowerCase()` retiré | 1) même échec :91 qu'au départ. 2) nouvel échec :47, « downtown dubai » sans page | 1) NON VU (masqué : :91 cherche `city-properties-v2`, le code est en v3). 2) VU | Oui, vide deux fois, même échec de départ :91 |
| seo/test-city-indexing | lib/city-indexing.ts:25, `> 0` devient `>= 0` | Une ville étrangère vide n'est pas indexable : amsterdam (:31) | VU | Oui, vide, 4 / 0 |
| seo/test-city-steinfort | lib/cities.ts:467, « Grass » retiré des localités | Biens des quatre localités rattachés : Grass (:34) | VU | Oui, vide, 6 / 0 |
| seo/test-client-messages | app/[locale]/blog/[slug]/page.tsx:184, `["booklet"]` devient `[]` | Chaque page déclare ses textes : liste vide au lieu de « booklet » (:37) | VU | Oui, vide, 4 / 0 |
| seo/test-correctifs-controle | lib/other-properties.ts:87, `p.id !== target.id` retiré | 1b, jamais le bien lui-même (:178) | VU | Oui, vide, 7 / 0 |
| seo/test-description | lib/listing/description-text.ts:69, retrait des hashtags supprimé | Liste collée, gras, intertitres, hashtags (:38) | VU | Oui, vide, 12 / 0 |
| seo/test-ending | lib/blog/standard-ending.ts:44, `!hasOwnSection` retiré | Jamais en double : « 2 !== 1 » (:31) | VU | Oui, vide, 1 / 0 |
| seo/test-ga4 | lib/tracking/track.ts:88, `generate_lead` devient `lead` | Nom de l'événement (:21) | VU | Oui, vide, 1 / 0 |
| seo/test-jsonld | lib/seo.ts:406, `inLanguage` ajouté au type Service | Propriété inexistante pour Service (:100) | VU (limite lue dans le code : une propriété obligatoire manquante n'est pas cherchée) | Oui, vide, 10 / 0 |
| seo/test-liens-internes | lib/blog/related.ts:32, priorité à la même ville retirée du tri | Articles liés, même ville d'abord : f, e, b au lieu de c, d, f (:25) | VU | Oui, vide, 4 / 0 |
| seo/test-listing-transactions | lib/search/url.ts:128, un autre paramètre est accepté en plus de `transaction` | Seul paramètre `transaction` : « sale » au lieu de null (:24) | VU | Oui, vide, 5 / 0 |
| seo/test-maillage-villes | lib/cities.ts:1021, les voisines réciproques ne sont plus ajoutées | Au moins 3 liens : Differdange, Walferdange et Steinfort en ont moins (:62) | VU | Oui, vide, 4 / 0 |
| seo/test-property-lookup | lib/published-property-keys.ts:103, recherche en minuscules retirée | Adresse en majuscules retrouvée (:35) | VU | Oui, vide, 3 / 0 |
| seo/test-psi-modeles | lib/pilotage/config.ts:37, modèle « city » retiré | Liste des modèles mesurés (:9) | VU | Oui, vide, 1 / 0 |
| seo/test-sale-commission | lib/admin/sale-commission.ts:33, `toPrecision(12)` retiré de l'arrondi | Arrondi au centime : « 1 !== 1.01 » (:41) | VU | Oui, vide, 7 / 0 |
| seo/test-sales-summary | lib/admin/sales-summary.ts:92, la TVA n'est plus additionnée | Totaux HT, TVA, TTC : 0.01 au lieu de 2648.77 (:74) | VU | Oui, vide, 7 / 0 |
| seo/test-sales-types | lib/estimation/comparable-type.ts:35, `a === b` devient `b !== null` | Jamais une vente non résidentielle pour un logement : appartement et local commercial (:83) | VU | Oui, vide, 7 / 0 |
| seo/test-sitemap-biens | lib/sitemaps.ts:232, `paths[locale]` devient `paths.fr` | Adresse du sitemap = canonical de la fiche : « b1 en absent » | VU | Oui, vide, 7 / 0 |
| seo/test-sitemaps | 1) lib/sitemaps.ts:64, `/contact` retiré de STATIC_PATHS. 2) lib/sitemaps.ts:64, `/liste-attente` ajouté | 1) aucune, 6 / 0 : le nombre de pages est comparé à la liste elle-même (:59). 2) liste d'attente hors du sitemap (:62) | 1) NON VU. 2) VU | Oui, vide deux fois, 6 / 0 |
| seo/test-social-meta | 1) app/[locale]/blog/[slug]/page.tsx:58, type « article » et image de partage retirés. 2) même fichier:54, `withSocial` retiré | 1) aucune, 1 / 0 : seul l'appel de la fonction est cherché. 2) page sans balises de partage propres (:31) | 1) NON VU. 2) VU | Oui, vide deux fois, 1 / 0 |
| seo/test-titles | messages/fr.json:4, titre d'accueil porté à plus de 60 caractères | « fr titre accueil » (:44) | VU | Oui, vide, 1 / 0 |
| scripts/controle-statique-serie4 (échoue au départ, textes ajoutés) | lib/pilotage/config.ts:74, durée `months: 12` devient `13` | Nouvel échec : durées de conservation identiques au bloc F | VU | Oui, vide, 29 OK et 1 échec de départ |
| scripts/controle-estimateur | 1) lib/estimation/engine.ts:2026, plafond des maisons non appliqué. 2) engine.ts:2282, plafond 2 des appartements non appliqué | 1) aucune : aucun cas de maison n'atteint son plafond. 2) plafonds dépassés : Belair, Steinfort et Mersch, 45 m2 | 1) NON VU. 2) VU | Oui, vide deux fois, sortie 0 |
| scripts/controle-ecarts-communes | 1) lib/estimation/engine.ts:2272, prix au m2 des appartements remplacé par le double du plafond. 2) engine.ts:2324, erreur levée pour chaque maison | 1) aucune : l'écart médian de 30,7 % est affiché, sortie 0. 2) le script plante (:36, liste vide), sans verdict écrit | 1) NON VU. 2) VU, mais seulement par plantage | Oui, vide deux fois, sortie 0 |
| scripts/securite-ia/cherche-cles | lib/test-email.ts:15, ligne en commentaire avec un faux mot de passe inventé | 1 cas trouvé, type « mot_de_passe_smtp », valeur jamais affichée | VU | Oui, vide, aucune clé trouvée |
| seo/measure-meta | 1) messages/fr.json:4, titre d'accueil porté à 71 caractères. 2) même ligne, titre vide | 1) la ligne est affichée « titre long », 1 à corriger sur 276, mais sortie 0. 2) sortie 0 aussi (texte affiché non relu) | 1) NON VU. 2) NON VU | Oui, vide deux fois, 0 à corriger sur 276 |
| scripts/proof-t7 | 1) lib/test-email.ts:9, les adresses `@example` ne sont plus reconnues. 2) app/api/contact/route.ts:9, import de `shouldDropTestLead` retiré | 1) aucune : le script teste sa propre copie de la règle (:10). 2) « KO wired app/api/contact/route.ts » | 1) NON VU. 2) VU | Oui, vide deux fois, T7 PROOF: OK |
| seo/check-titles, seo/check-social, seo/check-alts | aucun | Lisent le build dans .next, accès interdit et build non refait | IMPOSSIBLE | Sans objet |
| seo/test-person | aucun | Lit .next/server quand il existe, accès interdit | IMPOSSIBLE | Sans objet |
| seo/mesure-unicite-villes | aucun | Mesure seule : le script ne juge rien, il ne peut pas échouer | IMPOSSIBLE | Sans objet |

## Total

44 contrôles en tout :

- VU dès le premier défaut : 30.
- NON VU au premier défaut, VU au second : 8.
- NON VU aux deux défauts : 1 (measure-meta).
- IMPOSSIBLE : 5.

## Réparations à faire dans les contrôles

- test-agency-data : comparer rue, code postal, localité et pays à des valeurs écrites en toutes lettres.
- test-alts : accepter l'appel réel `typographie(fillEmptyImageAlts(...))`, ou mieux, vérifier le résultat produit. L'échec de départ (:34) cache les vrais défauts.
- test-city-attach : chercher `city-properties-v3` et vérifier la clé et l'étiquette séparément. L'échec de départ (:91) cache les vrais défauts.
- test-sitemaps : écrire la liste attendue des pages fixes en toutes lettres (30 pages, le nom du contrôle dit 28).
- test-social-meta : vérifier le type et l'image de partage obtenus, pas seulement la présence de l'appel.
- controle-estimateur : ajouter une maison dont l'estimation atteint le plafond.
- controle-ecarts-communes : sortir en échec au-delà d'un écart maximal, et ne plus avaler les erreurs du moteur (:15-17).
- measure-meta : sortir en échec dès qu'une ligne est « à corriger ».
- proof-t7 : importer la règle de lib/test-email.ts au lieu de la recopier, et vérifier l'appel `shouldDropTestLead(` dans chaque route. Lu dans le code, non essayé : retirer l'appel en gardant l'import ne serait pas vu.
