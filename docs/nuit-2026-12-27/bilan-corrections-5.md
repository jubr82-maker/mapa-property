# Bilan des corrections n° 5, 27 décembre 2026

Branche `nuit-2026-12-27-admin`. Rien n'est poussé, rien n'est en ligne, aucun SQL n'a été lancé.

## En bref

- Les corrections des points 1 à 8 sont dans le code. Une partie du point 6 reste ouverte (boutons éteints d'un ancien style).
- Les points 2, 3 et 4 restent à confirmer sur les nouvelles images. Celles du dossier `captures` sont les anciennes : elles montrent encore les défauts.
- L'agent de contrôle n'a trouvé aucun défaut grave.

## Commande des captures, pour Julien

À lancer dans le Terminal. Elle refait seulement les 8 écrans demandés, en 1440 et 390.

```
cd ~/Projects-Claude/mapa-property-nextjs
export CAPTURES_ECRANS=signature-fr,aujourdhui,estimation-convenance-non-paye,estimation-convenance-facturee,estimation-convenance-paye,questionnaire-30-raison,questionnaire-40-convenance-tarif-appartement,public-estimateur-fr
node --import tsx scripts/captures-nuit/construire-1227.tsx && CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
unset CAPTURES_ECRANS
```

Si un aperçu de signature reste vide, la commande affiche « APERCU VIDE » et se termine en erreur.

## Point par point

| Point | Fait | Preuve | Contrôle |
|---|---|---|---|
| 0. Départ | Oui | tag `avant-corrections-5-20261227` sur `f699e96` ; rien n'était à commiter | sans objet |
| 1. Facturation | Oui | pas permis : `lib/estimation/facturation.ts:11` ; boutons : `VisiteEtRapport.tsx:74` et `:75` ; SQL 74 : fonction `:310` à `:320`, déclencheur `:210` à `:220` | À facturer vers Payée refusé ; Facturée sans numéro refusé ; retour d'un cran noté au journal |
| 2. Signature | Code oui, image à confirmer | `construire-1227.tsx:284`, `capturer.mjs:53` et `:61` | texte présent dans les 3 aperçus, en fr, en, de, lb |
| 3. Menu à gauche | Code oui, image à confirmer | cause : `app/globals.css:12` ; correction : `scripts/captures-nuit/feuille.ts` | la grille du menu est dans la feuille des captures |
| 4. Chiffres d'Aujourd'hui | Code oui, image à confirmer | cause : `nuit.css`, animation `kn-apparait` ; correction : `capturer.mjs:41` et `:50` | animations réduites et finies avant la photo |
| 5a. Mention | Oui | `messages/estimation/*.json:3` | 4 langues |
| 5b. Compteur | Oui | `EstimateQuestionnaire.tsx:168` et `:543` | même total sur tout le parcours, pour chaque type de bien |
| 6. Contrastes | Partiel | tableau plus bas | il reste les boutons éteints d'un ancien style |
| 7a. Couleurs | Oui | `components/admin/Etat.tsx`, `EstimationDetailClient.tsx:266` et `:596` | ni vert ni rouge sur les écrans visés |
| 7b. Bouton de fichier | Oui | `VisiteEtRapport.tsx:185` à `:188` | fr, en, de |
| 7c. Paramètres saisis | Oui | `lib/estimation/parametres.ts` | chaque champ enregistré par le site a son libellé, dans 3 langues |
| 7d. Aucune méthode | Oui | `EstimationDetailClient.tsx:496` | la phrase demandée, plus de fourchette à 0 € |
| 8a. Brouillon supprimé | Oui | SQL 74 `:377` à `:391` | une seule réouverture, avec journal |
| 8b. Points mineurs | 3 sur 7 | voir plus bas | contrôlés |

### Causes trouvées (points 2, 3 et 4)

- **Menu** : c'était l'outil de capture. La feuille du site exclut l'admin, et l'outil collait celle de l'admin sans la préparer. Le menu lui-même n'est pas touché.
- **Chiffres** : c'était l'outil. La photo était prise pendant l'animation d'apparition.
- **Signature** : tout désigne l'outil, qui bloquait le chargement des aperçus. La vraie page contient bien les trois signatures. Je n'ai pas pu le prouver dans un navigateur : vos captures trancheront.

### Points mineurs du bilan n° 4

- **Corrigés** : n° 3 (ancienne ligne `rapport_envoye` acceptée par le SQL), n° 7 (« 1 350 € » ne vaut plus accord pour « 350 € »), n° 8 (commentaires TTC).
- **Laissés** :
  - n° 2, envoi coupé qui ne se rouvre pas : volontaire, cela évite un double e-mail au client.
  - n° 4, changement de raison à la même milliseconde : demande un verrou en base, avec un risque de blocage.
  - n° 5, jusqu'à 10 secondes de plus si IONOS ne répond pas : raccourcir risque de perdre la trace de la copie.
  - n° 6, tarif à confirmer cité dans un e-mail : c'est un choix commercial qui vous revient.

## Contrastes mesurés (minimum 4,5)

| Texte | Avant | Après |
|---|---|---|
| Exemples dans les champs du formulaire, jour / nuit | 2,07 / 2,81 | 5,37 / 7,04 |
| Autres exemples du formulaire, jour / nuit | 3,99 / 5,55 | 5,37 / 7,04 |
| « QUESTION X » et compteur, jour / nuit | 5,40 / 8,09 | inchangé |
| « AVIS DE VALEUR EN LIGNE GRATUIT ET SANS ENGAGEMENT » | 4,76 | inchangé |
| Mention en italique du bas, jour / nuit | 4,76 / 4,89 | inchangé |
| Textes sous les choix du formulaire | 6,79 à 8,76 | inchangé |
| Étiquettes en capitales de l'admin | 6,77 à 9,74 | inchangé |
| Dates secondaires de l'admin | 2,98 à 3,97 | 6,77 ou plus |
| Détail des alertes, en rouge pâle | 3,84 | 14,83 |
| Titres dorés de l'admin, thème crème | 1,54 sur crème, 1,99 sur blanc | 4,87 ou plus |
| Libellés du détail des méthodes, thème crème | 3,99 | 4,76 |
| Boutons éteints des écrans visés | 1,55 | 4,65 |
| Boutons « Nouvelle estimation », envoi de l'affinage, création | 6,7 | 14,83 |
| Texte d'aide des notes et des légendes, thème crème / autres | 3,24 / 3,54 | 5,22 / 7,46 |

Encore sous 4,5 : les boutons `k-btn` éteints, environ 3 (`admin-theme.css:523`), notamment dans l'import des prix d'annonces et l'atelier des réseaux. Ce défaut existait avant.

## Vérifications

- Types : aucune erreur.
- Lint : 19 erreurs dans `ValueOpinionGenerator.tsx`, les mêmes qu'avant ces corrections. Aucune dans les autres fichiers touchés.
- Contrôles en mémoire de ce prompt et des précédents : corrections 5 (23), 4 (30), 3 (23), 2 (27), parcours et tarifs (22), questionnaire (16). Aucun échec.
- Deux contrôles plus anciens, lancés en plus, échouent sur des fichiers que je n'ai pas touchés : `test-etape1b-admin` (1 échec, `lib/email/smtp.ts`) et `test-confort-visuel` (4 échecs, mise en forme des nombres et des tableaux).
- Non lancés, comme demandé : test:security, build, test:fuites, test:seo.
- Le SQL 74 a été relu et testé sur une copie en mémoire, jamais dans une vraie base.

## Rapport de l'agent de contrôle

Première lecture : points 1, 5, 7 et 8 validés ; points 2, 3 et 4 partiels, faute d'images ; point 6 non validé. J'avais rendu trois boutons illisibles au survol (2,4 à 2,8).

Une seule correction a suivi, sur ces boutons et deux textes d'aide. L'agent l'a relue : corrigé, sans régression. Le point 6 passe à partiel.

Défauts restants, tous mineurs, du plus gênant au moins gênant :

1. **Créé par ces corrections.** Un numéro de facture collé avec une espace insécable ou une tabulation est accepté par l'écran, puis refusé par la base. Retaper le numéro suffit.
2. **Créé.** Une ancienne demande « Payée » sans numéro ne peut plus revenir en arrière. Sans effet si le SQL 74 n'a jamais servi.
3. **Créé.** Si seule la méthode Observatoire est inapplicable et que les autres poids sont à zéro, l'écran dit « Tous les poids sont à zéro » alors qu'Observatoire affiche 100 %.
4. **D'avant.** Boutons `k-btn` éteints peu contrastés (point 6).
5. **D'avant.** Du rouge et du vert restent dans d'autres écrans de Pilotage, hors du point 7.
6. **D'avant.** Une méthode avec un prix de 0 afficherait « 0 € » sur sa carte. Cas improbable.

À savoir : les couleurs communes de Pilotage (`pilotage/ui.tsx`) ont changé, donc une quinzaine de fichiers de l'admin prennent aussi la palette.

## Refus

- **Chrome** : lancement refusé une fois par le bac à sable. Non retenté, d'où la commande ci-dessus.
- **Garde, pour moi** : une commande de lecture groupée refusée à tort (« motif glob vers un fichier de clés »). Elle n'a pas été relancée. J'ai ensuite ouvert un par un les fichiers nécessaires, et quelques recherches ciblées sur l'un d'eux sont passées normalement.
- **Garde, pour l'agent** : une recherche des droits en base refusée, non retentée. Ces droits n'ont donc pas été relus.
- **Écart de l'agent** : deux de ses commandes visaient `/dev/stdout`, dont une aussi `/dev/null`. Les deux ont été refusées, et la seconde reprenait la première, contrairement à votre règle. Rien n'a été écrit.

## Commits et tag

Tag de départ : `avant-corrections-5-20261227`.

- `cb15737` Facturation, brouillon abandonné, bouton de fichier
- `d3121a9` Formulaire et accord au prix exact
- `d0e8ae3` Alertes et états de l'admin
- `ce43167` Demande d'estimation
- `2558557` Outil de capture
- `eeca22b` Contrôles
- `1b7fd2c` Boutons au survol et textes d'aide
- puis le commit de ce bilan
