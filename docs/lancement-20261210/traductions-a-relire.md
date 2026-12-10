# Traductions à faire relire par un natif (10 décembre 2026)

Comparaison automatique de `messages/fr.json`, `en.json` et `de.json` (script sans réseau, analyse des variables avec le lecteur ICU de next-intl) :

- clés manquantes : 0 ;
- textes vides : 1 clé, `hero.title_line_3`, vide dans les 3 langues exprès (troisième ligne du titre de l'accueil, affichée seulement si remplie) ;
- variables `{x}` différentes : 1 clé, `admin_affaires.titre.complet` : le français a en plus `{elide}` (« d'Esch » ou « de Dudelange »), voulu ;
- textes restés en français : 1 corrigé, `admin_reviews.col_rating` en allemand (« Note » devient « Bewertung »). Les autres textes identiques au français sont des noms propres ou des mots qui existent aussi en anglais ou en allemand (Mandat, Terrasse, Budget, Adresse, Liste, Studio, Duplex, Off-Market, Catalogue, Publication...).

## Termes à faire relire

| Langue | Terme | Où (clé ou fichier) | Sens en français | Question au relecteur |
|---|---|---|---|---|
| de | Mietvertragsübernahme | `property_types.type.cession-de-bail` (et modèle d'annonce) | cession de bail | Terme courant pour une reprise de bail commercial au Luxembourg ? (« Übernahme des Mietvertrags », « Ablöse » ?) |
| de | Grundstück im Neubaugebiet | `property_types.type.terrain-lotissement` (et modèle d'annonce) | terrain en lotissement | Naturel dans une liste de types ? (« Baugrundstück in Siedlung » ?) |
| de | Praxisräume | `property_types.type.cabinet-liberal` | cabinet libéral | Couvre-t-il avocats et comptables, pas seulement médecins ? |
| de | Renditehaus | `property_types.type.maison-de-rapport` (et modèle d'annonce) | maison de rapport | Usuel au Luxembourg ? (« Mehrfamilienhaus als Anlage », « Zinshaus » ?) |
| de | Ebenerdiges Haus | `property_types.type.maison-plain-pied` | maison de plain-pied | Ou « Bungalow » / « Haus ohne Treppen » ? |
| de | Gewerberäume | `property_types.type.local-professionnel` et une deuxième liste | local professionnel | Distinct de « Gewerbefläche » (local commercial) ? |
| de | Klimadarlehen | `lib/legal-fees.ts` (aides à l'achat) | prêt climatique | Nom officiel allemand du « prêt climatique » luxembourgeois (« Klimabank », « Klimaprêt ») ? |
| de | Ermäßigte MwSt. 3 % | `lib/legal-fees.ts` | TVA réduite 3 % | Abréviation correcte pour le Luxembourg (« TVA » est aussi utilisée en allemand luxembourgeois) ? |
| en | Multi-unit rental house | `property_types.type.maison-de-rapport` | maison de rapport | « Income property » ou « multi-let house » plus naturel ? |
| en | Plot in a housing development | `property_types.type.terrain-lotissement` | terrain en lotissement | « Plot in a new subdivision » ? |
| en | Climate loan | `lib/legal-fees.ts`, `estimate_form.help_climate_loan_title` | prêt climatique | Nom anglais officiel utilisé par l'État luxembourgeois ? |
| de | Halb-exklusiv, Einfachmandat, Autonomes Mandat, Suchmandat | `nav.*` (menu Verkaufen et Kaufen) | semi-exclusif, mandat simple, mandat autonome, mandat de recherche | Termes compris par un vendeur germanophone au Luxembourg ? |
| de | Die Agentur, Leistungen | `nav.agency`, `nav.services` (menu du haut) | L'Agence, Services | Libellés de menu naturels (« Agentur », « Über uns », « Service ») ? |
| en | Letting | `admin_affaires.titre.action.location` | location | Anglais britannique voulu (« Rental » en américain) ? |

Aucun terme n'a été changé sans relecture, sauf « Note » ci-dessus (mot français, faux ami en allemand).
