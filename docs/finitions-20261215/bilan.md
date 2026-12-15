# Finitions du 15 décembre 2026 : bilan

Branche `chantier2b-20261210`, commit `cdd188c` (local, rien n'est poussé).
Sauvegarde : étiquette `avant-finitions-20261215` et `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-finitions-20261215.bundle` (vérifié « okay »).

Aucun accès à l'admin réel, aucune base réelle, aucun site démarré, aucun SQL, rien en ligne. Toutes les données de test sont inventées.

## Fait

1. **Personnes exposées.** Sur la ligne « Personne politiquement exposée » de la fiche contact :
   - la consigne demandée s'affiche au-dessus du bouton « Ouvrir la recherche » ;
   - le bouton ouvre Google dans un nouvel onglet avec `"prénom nom" ministre OR député OR ambassadeur OR juge OR maire OR "conseil d'administration"` ;
   - l'adresse est construite dans le navigateur, comme pour la presse : le nom ne passe ni par le serveur ni par une IA ;
   - le bouton reste visible quand la ligne est verte ;
   - les actions déjà présentes sur la ligne n'ont pas changé.
2. **Journal du pack.** Le test a sonné à cause de `sqlAbsent(error)`, que son motif prend pour une erreur entière envoyée dans la console. Le journal ne contient plus que le code d'erreur (`{ code }`) et le libellé « historique non ecrit ». La liste des exceptions du test n'a pas changé, et le test passe (8 sur 8).
3. **Fenêtre des photos.** La fenêtre de comparaison avant/après a maintenant un bouton « Fermer » en haut, de 44 px au moins, et se ferme avec la touche Échap. Les deux font comme « Annuler ». Ni l'un ni l'autre n'agit pendant l'application des photos.
4. **Retour Off-Market.** Les cinq pages utilisent le composant commun `Retour` :

   | Page | Mène à |
   |---|---|
   | `new` | Off-Market |
   | `[id]/edit` | Off-Market |
   | `[id]/requests` | fiche du bien (« Retour au bien Off-Market ») |
   | `requests` | Off-Market |
   | `requests/[id]` | liste des demandes d'accès |

   Les anciens liens « ← » écrits à la main ont été retirés.
5. **Pack sans affaire.** Pour un contact qui n'est partie à aucune affaire :
   - « Créer le pack » ouvre la fenêtre des champs manquants, c'est-à-dire le même formulaire que pour une affaire ;
   - elle propose l'adresse en 4 champs, le compromis ou le bail, l'acte ou l'entrée, et le prix ou le loyer, chacun à remplir ou à cocher « Inconnu pour l'instant » ;
   - le serveur contrôle la saisie (dates, montant, pays, code postal et localité, listes fermées) ;
   - les documents reprennent la saisie ; sinon ils écrivent « à préciser », jamais un champ vide ni une valeur inventée. Le notaire est toujours « à préciser » ;
   - rien n'est enregistré en base : sans affaire, il n'existe pas de table pour ces champs, et aucun SQL n'était permis ;
   - un contact déjà partie à une affaire garde le comportement d'avant.
6. **Société locataire.** Deux listes fermées ont été ajoutées au questionnaire, en FR, EN et DE, dans le PDF et le Word :
   - « Garantie proposée » ;
   - « Justificatifs financiers », dont « Autre (préciser) » avec un champ pour préciser.

   La personne locataire et les autres rôles de société ne changent pas. **Julien doit relire ces deux listes** dans `lib/conformite/documents/textes-fr.ts` (et leurs traductions en `textes-en.ts` et `textes-de.ts`).
7. **Logo.** `pdf.ts` et `docx.ts` lisent maintenant `path.join(process.cwd(), "public", "logo-mapa-property.png")`. La constante `LOGO_FICHIER` a été retirée. Un nouveau test (`scripts/test-logo-documents.mts`) génère un Word et un PDF de test et vérifie que le logo y est.

Tests lancés (tous verts) :

| Test | Résultat |
|---|---|
| test-contact-complet | 25 sur 25 |
| test-etape0-securite | 8 sur 8 |
| test-retour-admin | 190 OK |
| test-documents-exacts | 18 sur 18 |
| test-logo-documents | 3 sur 3 |
| test-donnees-fictives | PASS |
| test-regle-admin | 118 OK |
| test-chantier2a-documents | 15 sur 15 |
| test-documents-exacts-kyc | 18 sur 18 |
| test-etape1-documents | 3 sur 3 |
| test-chantier-admin | 20 sur 20 |
| test:types | 54 sur 54 |
| tsc | sans erreur |
| eslint sur les fichiers changés | sans erreur |

`scripts/security/test-security.ts` n'a pas été lancé.

Un résultat attendu a aussi été corrigé dans `test-contact-complet.mts` : il attendait encore l'ancienne consigne de la presse (« clique »), remplacée par « choisis » au commit ab88234.

## Pas fait, et pourquoi

- **Disparition de l'avertissement du build : pas vérifiée.** `pnpm build` est impossible dans le bac à sable. Seul le test statique du chemin a été fait.
- **« Correspondance » et « preuve » sur la ligne des personnes exposées.** La consigne a été reprise mot pour mot, mais la ligne n'a ni choix « Correspondance » ni dépôt de preuve. Comme la consigne disait que rien d'autre ne devait changer sur cette ligne, je n'en ai pas ajouté. À trancher par Julien :
  - ajouter ces deux éléments ;
  - ou adapter la consigne, par exemple « choisis la réponse du questionnaire ».

## À vérifier par Julien à l'écran

1. `! pnpm build` : l'avertissement sur `path.join(process.cwd(), ...)` ne doit plus apparaître.
2. Un pack ou un document Word et PDF réel : le logo doit être en haut de la première page.
3. Fiche d'un contact, ligne « Personne politiquement exposée » :
   - la consigne s'affiche en entier ;
   - « Ouvrir la recherche » ouvre Google avec la bonne requête.
4. Fiche d'un bien, « Améliorer » les photos :
   - le bouton « Fermer » est en haut, et assez grand sur téléphone ;
   - la touche Échap ferme la fenêtre.
5. Off-Market, sur les cinq pages : le bouton « Retour à … » est en haut à gauche et ramène à la bonne page.
6. Contact sans affaire, « Créer le pack » :
   - la fenêtre propose les champs du bien ;
   - le PDF reçu contient la saisie, ou « à préciser ».
7. Questionnaire d'une société locataire : relire les deux nouvelles listes (libellés et traductions).

## Verdict de l'agent de contrôle

Un agent neutre, qui n'a pas fait le travail, a relu le commit point par point contre la consigne.

Tests qu'il a relancés, tous verts :

| Test | Résultat |
|---|---|
| test-etape0-securite | 8 sur 8 |
| test-logo-documents | 3 sur 3 |
| test-retour-admin | 190 OK |
| test-contact-complet | 25 sur 25 |
| test-documents-exacts | 18 sur 18 |

1. **Personnes exposées : CONFORME, avec une réserve.**
   - La requête est construite dans le navigateur et c'est exactement celle demandée. Elle s'ouvre dans un nouvel onglet.
   - La consigne est au-dessus du bouton, mot pour mot.
   - Les actions qui existaient sur la ligne n'ont pas changé.
   - Réserve : la ligne n'a ni choix « Correspondance » ni dépôt de preuve. Julien doit trancher.
2. **Ligne du journal : CONFORME.** Le journal ne contient plus que `{ code }`. La liste des exceptions du test n'a pas changé, et le test passe.
3. **Fenêtre des photos : CONFORME.**
   - Bouton « Fermer » en haut, de 44 px au moins (`min-h-11 min-w-11`).
   - La touche Échap ferme la fenêtre.
   - Les deux suivent le même chemin que « Annuler » et sont inactifs pendant l'enregistrement.
4. **Retour Off-Market : CONFORME.**
   - Le composant commun `Retour` est réutilisé, sans nouveau composant.
   - Les cinq pages parentes sont exactes.
   - Les anciens liens « ← » ont été retirés.
   - Les libellés existent en fr, en et de.
5. **Pack sans affaire : CONFORME.**
   - La fenêtre réutilise `BienForm`, limitée aux quatre champs du bien.
   - Le serveur contrôle la saisie.
   - Les documents reprennent la saisie, sinon « à préciser ».
   - Point mineur : si la lecture des affaires échoue, le contact est traité comme sans affaire. Les lignes du bien deviennent alors « à préciser ». Ce n'est pas bloquant.
6. **Société locataire : CONFORME.**
   - Deux listes fermées, avec les options exactes, et « Autre » suivi d'un champ à préciser.
   - Les textes existent en FR, EN et DE, et le bilan demande à Julien de les relire.
   - Note : « Bank statement letter » serait plus juste en « Bank reference letter ». Julien la relira avec le reste.
7. **Logo : CONFORME.**
   - Le chemin est statique et limité à `public/`.
   - Le test génère un Word et un PDF et vérifie la présence de l'image.
   - La disparition de l'avertissement du build reste à vérifier avec `! pnpm build`.

**Règles transversales : CONFORME.** Aucun texte coupé, textes en next-intl en fr, en et de, aucun tiret long ou moyen, aucun « clique », listes fermées.

**Commit et bilan : CONFORME.** Un seul commit local, rien n'est poussé, bilan en français simple.

Conclusion : les 7 points sont conformes. Deux réserves non bloquantes restent à trancher par Julien :
- la consigne de la ligne des personnes exposées, qui parle de gestes absents de cette ligne ;
- l'avertissement du build, à vérifier avec `! pnpm build`.
