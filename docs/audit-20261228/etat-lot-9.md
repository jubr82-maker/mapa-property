# Lot 9 : contrôles automatiques (28 décembre 2026)

Preuve « défaut temporaire » : une petite faute posée dans le code, le contrôle lancé seul (il échoue), la faute retirée tout de suite, `git diff` vide sur le fichier.

## Contrôles en échec au départ (25)

| Contrôle | État | Preuve |
|---|---|---|
| scripts/seo/test-alts.mts | CORRIGÉ | 1 réussi. Défaut temporaire : titre retiré du texte alternatif, page d'un article. VU |
| scripts/seo/test-city-attach.mts | CORRIGÉ | 8 réussis. Défaut temporaire : étiquette de cache de la ville retirée, lib/data.ts. VU |
| scripts/test-faq.mts | CORRIGÉ | 7 réussis. Défaut temporaire : erreur de lecture avalée, lib/data.ts. VU |
| scripts/test-chantier2b-affaires.mts | CORRIGÉ | 24 réussis. Défaut temporaire : langue du document non vérifiée, affaires/actions.ts. VU |
| scripts/test-chantier2b-conformite.mts | CORRIGÉ | 23 réussis. Défaut temporaire : espaces insécables retirées, NomPropre.tsx. VU |
| scripts/test-chantier2b-contacts.mts | CORRIGÉ | 25 réussis. Hasard supprimé : « 621 » pouvait apparaître par chance dans un texte chiffré. Défaut temporaire : prochaine action non chiffrée. VU |
| scripts/test-documents-exacts-kyc.mts | CORRIGÉ | 18 réussis. Écran rendu avec une correspondance. Défaut temporaire : lien vers une autre étape. VU |
| scripts/test-etape1b-admin.mts | CORRIGÉ | 12 réussis. Défaut temporaire : origine de l'envoi figée, smtp.ts. VU |
| scripts/test-etape1c-sql.mts | CORRIGÉ | 5 réussis. Défaut temporaire : ancienne colonne relue, nav-prefs.ts. VU |
| scripts/test-rappels-claude.mts | CORRIGÉ | 17 réussis. Défaut temporaire : bandeau sans alertes, admin/page.tsx. VU |
| scripts/test-regles-controle.mts | CORRIGÉ | 22 réussis. Il s'arrêtait à la première faute et en cachait 4 autres. Deux défauts temporaires : NomPropre.tsx, PhoneInput.tsx. VU |
| scripts/test-vendeurs.mts | CORRIGÉ | 13 réussis. 440 prix calculés comparés un par un, à la place de l'empreinte du fichier. Défaut temporaire : coefficient de la classe F, engine.ts. VU |
| scripts/test-etape1c-fiche.mts | CORRIGÉ | 10 réussis. La vraie fiche est ouverte, modifiée et enregistrée sur une fausse base. Défaut temporaire : taille L de l'étiquette refusée, actions.ts. VU |
| scripts/test-etape1d-fiche.mts | CORRIGÉ | 11 réussis. Même méthode pour les trois champs déplacés. Défaut temporaire : formule de situation figée, ListingModelEditor.tsx. VU |

## Défauts H et parties I

| Défaut | État | Preuve |
|---|---|---|
| H12 | CORRIGÉ | scripts/test-helpers/fake-supabase.ts applique tous les filtres et tris comme la vraie base ; un filtre inconnu fait échouer. Contrôle : scripts/test-fausse-base.mts, 7 réussis. Tous les contrôles qui l'utilisent sont relancés. |
| H29 | CORRIGÉ | 4c1d916. Fiche d'un bien et moteur contrôlés par leur résultat. |
| H30 | CORRIGÉ | bebfba0. Défaut temporaire : un nom réel glissé dans un essai. VU |

Contrôles remis à jour après les corrections des autres lots, sans rien assouplir :

| Contrôle | Cause | Preuve |
|---|---|---|
| test-corrections-2, 3, 4, test-mise-en-page | Nouveau plafond de 6 e-mails par heure et par adresse (lot 5) : remis à zéro entre deux essais | 24, 30 et 23 réussis ; test-corrections-2 : voir Demandes |
| test-gardes-actions | La clé du serveur est prise sur place : chaque appel est maintenant vérifié | 7 réussis. VU |
| test-listing | Écriture de la partie privée d'une recherche (IA80) | 62 réussis. VU |
| test-etape1b-attaque | Lit le vrai choix de test-tout, plus une ligne de texte | 15 réussis. VU |
| test-etape0-securite | Liste fermée des chiffrements : leads, effacement, export off-market | Voir Demandes |

## Demandes à un autre lot

## Décisions de Julien

## Refus et écarts
