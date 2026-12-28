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
