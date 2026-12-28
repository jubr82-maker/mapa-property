# État du lot 8 (back-office hors CRM, estimation, pilotage)

Tenu à jour à chaque commit.

| Défaut | État | Preuve |
|---|---|---|
| IA1 | CORRIGÉ | 54999e4, `scripts/test-audit-8-journal-listes.mts` (3 échecs avant, 5 réussites après) |
| IA63 | CORRIGÉ | 54999e4, même contrôle |
| IA28 | CORRIGÉ | 33eee55, `scripts/test-audit-8-textes-site.mts` (2 échecs avant) |
| IA39 | CORRIGÉ | 5c82c54, même contrôle complété |
| IA42 | CORRIGÉ | 8b28e36, `scripts/test-audit-8-offmarket.mts` |
| IA43 | CORRIGÉ | 8b28e36, même contrôle |
| IA44 | CORRIGÉ | 8b28e36, même contrôle |
| IA45 | CORRIGÉ | 8b28e36, même contrôle |
| B11 | CORRIGÉ | 8b28e36, même contrôle |
| IA65 | CORRIGÉ | `scripts/test-audit-8-biens.mts` (14 échecs avant, 16 réussites après, pour tout le groupe) |
| IA83 | CORRIGÉ | même contrôle |
| IA66 | CORRIGÉ | même contrôle |
| IA67 | CORRIGÉ | même contrôle |
| IA68 | CORRIGÉ | même contrôle |
| IA69 | CORRIGÉ | même contrôle |
| IA70 | CORRIGÉ | même contrôle |
| IA71 | CORRIGÉ | même contrôle |
| IA72 | RESTANT en partie | l'écran suit les photos ajoutées (même contrôle) ; l'action `alt-actions.ts` est au lot 3 (demande plus bas) |
| IA73 | CORRIGÉ | même contrôle (avertissement à la fermeture pendant l'envoi) |
| IA74 | CORRIGÉ | même contrôle |
| IA75 | CORRIGÉ | même contrôle |
| IA64 | CORRIGÉ | vague 2, `scripts/test-audit-p4-republication.mts` |
| IA90 | CORRIGÉ | `scripts/test-audit-8-lectures.mts` (9 échecs avant, 12 réussites après, pour tout le groupe) |
| IA91 (ventes) | CORRIGÉ | même contrôle ; recherches et mandats : lot 1 |
| IA93 (ventes) | CORRIGÉ | même contrôle |
| I133 | CORRIGÉ | même contrôle, par `lib/admin/modeles-lisibles.ts` |
| I204 | CORRIGÉ | même contrôle |
| I206 (rémunération) | CORRIGÉ | même contrôle |
| IA86 (EditMandatForm) | CORRIGÉ | 7b99461, `scripts/test-audit-8-biens.mts` |
| D34 (properties/actions), D32 (property-photos-save) | CORRIGÉ | 7b99461, même contrôle |
| A35 | CORRIGÉ | `scripts/test-audit-8-estimations.mts` (14 échecs avant, 15 réussites après, pour tout le groupe) : corbeille visible, puis effacement réel en deux gestes, avec la fonction du lot 1 |
| I68 | CORRIGÉ | même contrôle |
| IA47 (estimations) | CORRIGÉ | même contrôle |
| IA48 (estimations) | CORRIGÉ | même contrôle |
| IA53 | CORRIGÉ | même contrôle |
| IA54 | CORRIGÉ | même contrôle |
| IA55 (estimations) | CORRIGÉ | même contrôle |
| IA56 | CORRIGÉ | même contrôle |
| I3 | CORRIGÉ | `components/admin/ValueOpinionGenerator.tsx` : 19 erreurs de lint avant, 0 après, sans désactivation ; document produit inchangé ; `scripts/test-audit-8-estimations.mts` |
| IA102, IA99 (avis de valeur) | CORRIGÉ | 7a4ec1b, même contrôle |
| I81 | CORRIGÉ | `scripts/test-audit-8-avis-donnees.mts` (8 échecs avant, 10 réussites après, pour le groupe) : réglages illisibles, aucun avis rangé, montré ni envoyable |
| I91 | CORRIGÉ | même contrôle : la page des réglages dit la panne |
| IA92 | CORRIGÉ | même contrôle |
| Délai de `recordFormEvent` (demande du lot 4) | CORRIGÉ | même contrôle : 2 secondes au plus |

## Demandes à un autre lot

- Lot 3, `app/admin/properties/alt-actions.ts` (IA72) : compter les lignes modifiées, aussi pour l'autre version de la photo, enregistrer le reste et rendre le texte `admin_complements.photos_absentes` avec `n`. Sa copie de `companionUrl` peut être remplacée par celle de `lib/admin/property-photos-save.ts`.
- Lot 1, `app/admin/recherches/actions.ts` : `scripts/test-listing.mts` échoue, il cherche encore `from("property_search_private").upsert(` dans ce fichier.
- Lot des routes publiques (`app/api/contact`, `lead`, `nda-request`) : `scripts/test-gardes-actions.mts` échoue sur la règle L (clé du serveur prise dans le fichier avant `insertLeadWithConsent`).
- Lot 3, `lib/listing/model-server.ts` (I133) : `loadListingModels` devrait rendre un vrai indicateur « illisible » ; en attendant, l'écran passe par `lib/admin/modeles-lisibles.ts`.
- Lot 1, `app/admin/leads/[id]/page.tsx:99` et `app/admin/mandats/[id]/page.tsx:125` : `scripts/test-aide-bo.mts` échoue, `<AidePage route="..." />` manque dans l'écran de panne.
- Lot 5, `app/admin/estimations/avis-actions.ts` : `scripts/test-avis-actions.mts` échoue, le code d'erreur « lecture » n'a pas de texte `erreur_lecture`.

## Décisions de Julien

## Refus et écarts

- Les essais IA39 ont été écrits après la correction, pas avant.
- Sept contrôles existants ont été lancés avant d'être lus. Relus ensuite : aucun n'ouvre le réseau ni un fichier de clés.
