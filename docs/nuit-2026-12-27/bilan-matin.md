# Bilan du matin, 27 décembre 2026

Branche `nuit-2026-12-27-admin`. Rien n'est poussé, rien n'est en ligne, aucun SQL n'a été lancé.

## 1. Ce qui demande une action de Julien

1. **Lancer les SQL dans l'ordre : 70, 71, 72, 73, 74.** Sans le 74, aucun paiement ne peut être noté, donc le rapport d'une demande Convenance reste bloqué.
2. **Lancer ensuite 74a (lecture seule) et me donner le résultat.** La FAQ et Eléna lisent d'abord la base. Tant que la base n'est pas corrigée, le site peut encore dire « gratuite dans le cadre d'un mandat » ou parler de fourchette, même après la mise en ligne. Le SQL de correction n'existe pas encore.
3. **Vérifier le PDF officiel des honoraires.** La page Honoraires dit que ce PDF prime. S'il porte l'ancienne règle, il contredit les nouveaux tarifs. Je ne l'ai pas lu, il est hors du dépôt. Sur la même page, la phrase « indiqués HT » et la date du 8 mai 2026 sont aussi à revoir.

## 2. Deux parcours et tarifs

- Question obligatoire « Pourquoi souhaitez-vous une estimation ? », huit raisons : quatre Vente, quatre Convenance. Une demande du site sans raison est refusée par le serveur.
- Pour tous, gratuit : les prix de la commune tout de suite, l'avis de valeur sous 24 h (48 h le week-end).
- Vente : visite gratuite et sans engagement.
- Convenance : visite et rapport payants. Le prix est montré avant la demande de visite, TTC d'abord, HT et TVA en dessous.

| Bien | HT | TTC (TVA 17 %) |
|---|---|---|
| Appartement jusqu'à 150 m² | 350 € | 409,50 € |
| Maison jusqu'à 350 m² | 500 € | 585,00 € |
| Appartement ou maison au-dessus de ces surfaces | 650 € | 760,50 € |
| Immeuble de rapport, terrain, commerce, bureau | sur devis | sur devis |

- Le TTC est calculé par le code. Les tarifs et la TVA se règlent dans Pilotage > Réglages des prix, avec un historique daté.
- La case d'accord n'est pas cochée d'avance. Le serveur refuse un montant qui n'est pas celui du jour et enregistre la date.
- Admin : badge Vente ou Convenance, tâches distinctes dans Aujourd'hui, « devis à envoyer », état « non payé » ou « payé » changé à la main et daté.
- Rapport d'une Convenance non payée : bouton désactivé avec la raison écrite, et refus côté serveur. Limite : point 3 du rapport de l'agent.
- Aucune facture n'est créée.

## 3. Textes

Plus aucun texte du code destiné aux visiteurs ne promet une fourchette en ligne, et le mot « expertise » n'y est plus. Chaque changement, avant et après : `docs/nuit-2026-12-27/textes-avant-apres.md`.

Deux précisions :
- « Estimer mon bien gratuitement » (autocollant et bouton du quiz) est gardé : c'est un texte de Julien.
- Les contrôles d'Eléna et de la FAQ laissent passer les anciens textes d'origine de la base (6 réponses et 2 réponses). Leur « réussi » ne prouve donc rien sur les textes en ligne.

## 4. Signature

Les lettres T, E, W et le lien d'avis sont en sapin, le lien est souligné en cuivre. Rien d'autre ne change : en remettant les anciennes couleurs, on retrouve exactement l'ancienne signature dans les quatre langues. Contraste du sapin sur blanc : 16,13 pour 1. Tout texte de la signature dépasse 4,5 pour 1.

## 5. Comparaison avec la production (046dd21)

Je n'ai pas tenté `git worktree add` : le bac à sable annonce que cette commande échoue à mi-chemin. L'agent de contrôle a extrait 046dd21 dans un dossier temporaire et y a lancé les deux contrôles.

- `test-confort-visuel` : 5 échecs en production, les 5 mêmes aujourd'hui.
- `test-regles-controle` : même arrêt sur la même erreur, 13 réussites des deux côtés. La suite de ce contrôle ne s'exécute donc pas.

**Corrigé (apparu depuis 046dd21) :** le tableau de l'aperçu de la signature, 14 espaces insécables fautives, 13 noms composés mal protégés. Le bilan de la nuit disait que les espaces étaient identiques à la production : c'était faux.

**Ancien, laissé pour plus tard :**
- formats de date et de nombre écrits à la main dans 10 fichiers ;
- tableau dans `ListeContactsView.tsx:239` ;
- 228 espaces fautives dans les textes ;
- les noms composés dans des lignes anciennes ;
- largeur attendue dans le champ téléphone (`w-[6.5rem]`) ;
- `test-faq`, contrôle « lectures en cache », même échec en production.

Pour refaire la comparaison dans Terminal :

```
cd ~/Projects-Claude/mapa-property-nextjs
git worktree add ~/Projects-Claude/mapa-verif-046dd21 046dd21
ln -s ~/Projects-Claude/mapa-property-nextjs/node_modules ~/Projects-Claude/mapa-verif-046dd21/node_modules
cd ~/Projects-Claude/mapa-verif-046dd21
node --import tsx scripts/test-confort-visuel.mts > /tmp/confort-prod.txt 2>&1
node --import tsx scripts/test-regles-controle.mts > /tmp/regles-prod.txt 2>&1
cd ~/Projects-Claude/mapa-property-nextjs
node --import tsx scripts/test-confort-visuel.mts > /tmp/confort-ici.txt 2>&1
node --import tsx scripts/test-regles-controle.mts > /tmp/regles-ici.txt 2>&1
diff /tmp/confort-prod.txt /tmp/confort-ici.txt ; diff /tmp/regles-prod.txt /tmp/regles-ici.txt
rm ~/Projects-Claude/mapa-verif-046dd21/node_modules
git worktree remove ~/Projects-Claude/mapa-verif-046dd21
```

La liste des noms composés est plus longue ici : elle s'affiche en entier, alors que la production la coupe à 25.

## 6. Captures

56 écrans fictifs sont préparés en HTML : toutes les étapes, Vente, Convenance, tarifs, devis, demande « non payé » puis « payé ». Aucune image n'a encore été produite, donc le rendu n'a pas été regardé.

```
cd ~/Projects-Claude/mapa-property-nextjs
node --import tsx scripts/captures-nuit/construire-1227.tsx
CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
```

Images en 1440 et 390 px dans `docs/nuit-2026-12-27/captures`.

Preuves de sûreté :

| Point | Preuve |
|---|---|
| Aucune variable Supabase lue | `construire-1227.tsx:46` les efface sans les lire ; `fake-supabase.ts:73-75` met des valeurs fausses |
| Aucune requête à la vraie base | `construire-1227.tsx:49` installe la fausse base ; `fake-supabase.ts:77` remplace les appels réseau et refuse toute autre adresse |
| Aucune connexion à un serveur | `construire-1227.tsx:33-39` refuse toute connexion |
| Aucun admin réel | `construire-1227.tsx:48` simule une session ; les pages sont fabriquées en mémoire, sans serveur ni adresse |
| Navigateur sans réseau | `capturer.mjs:30` n'ouvre que des fichiers locaux |
| Données fictives | par exemple « 1 Rue Fictive, Steinfort » dans `construire-1227.tsx` |

Limite : ni l'agent ni moi n'avons prouvé qu'aucun module chargé n'ouvre un fichier de clés. La recherche a été refusée par le garde.

## 7. Nouveaux fichiers SQL

- `74_suivi_des_visites_payantes.sql` : journal des paiements et des devis, additif, avec retour en arrière.
- `74a_lecture_textes_fourchette.sql` : lecture seule des textes publics.

Tous deux ont été relus, jamais exécutés.

## 8. Rapport de l'agent de contrôle : ce qui reste, du plus grave au moins grave

1. **Grave.** La base peut encore donner l'ancienne règle dans la FAQ et Eléna (voir partie 1).
2. **Grave.** Le PDF officiel des honoraires prime sur la page (voir partie 1).
3. **Moyen.** Une demande sans raison n'est pas bloquée. Si Julien crée à la main une demande de succession reçue par téléphone, l'admin ne demande pas la raison et le rapport peut partir sans paiement.
4. **Moyen.** Le rapport écrit peut partir deux fois si deux onglets sont ouverts. L'avis peut repartir si la réponse du serveur d'e-mail se perd, ou s'il existe déjà en brouillon Outlook.
5. **Moyen.** Une fois l'avis envoyé, une visite demandée n'a plus de tâche « à fixer » dans Aujourd'hui, ni de tâche pour le paiement attendu.
6. **Corrigé après sa lecture (b8d1362), non relu par l'agent.** La relance des vendeurs proposait une visite gratuite à tous.
7. **Faible.** Le mot « Gutachten » reste dans l'admin allemand, invisible des visiteurs.
8. **Faible.** La fin du carrousel du quiz dit « sous 24 h » sans « 48 h le week-end ».
9. **Faible.** Le tarif suit la surface habitable déclarée. L'admin ne signale pas un écart avec la surface totale.
10. **Faible, vu par moi et non par l'agent.** Les consignes d'Eléna (`chatbot-knowledge.ts`) utilisent les tarifs de départ. Si Julien change un tarif, le chat peut encore donner l'ancien montant.

L'agent a confirmé le reste : classement des raisons, calcul du TTC, refus des tarifs falsifiés, blocage d'une Convenance non payée, signature.

## 9. Contrôles

- Types : corrects. Contrôle de style des fichiers touchés : aucun problème, sauf `test-vendeurs.mts`, non revérifié après sa dernière correction.
- Réussis : parcours-tarifs (22 sur 22), questionnaire-estimation, avis-de-valeur, avis-actions, estimateur-2026-12, emails-clients, emails-crm, emails-envois-clients, emails-crm-envois, journee-quiz-liens, elena, etape0-elena, textes-d, listing, reseaux, etape1b-admin, regle-admin.
- Échecs anciens : confort-visuel, regles-controle, faq (partie 5).
- **Corrigé mais non relancé : `test-vendeurs`.** Il échouait parce qu'il ne connaissait pas les trois nouveaux fichiers de tarifs. Le moteur et ses coefficients n'ont pas changé.

À lancer par Julien, en plus de test:security, build, test:fuites et test:seo :

```
cd ~/Projects-Claude/mapa-property-nextjs
node --import tsx scripts/test-vendeurs.mts
node --import tsx scripts/test-textes-d.mts
node --import tsx scripts/test-etape1d-fiche.mts
node --import tsx scripts/test-mes-couleurs.mts
node --import tsx scripts/test-serie2.mts
node --import tsx scripts/test-serie3.mts
node --import tsx scripts/test-serie6.mts
node --import tsx scripts/test-corrections-controle.mts
pnpm test:engine
```

## 10. Refus

1. Garde : commande groupée de tous les contrôles, à cause d'une « commande cachée dans une substitution ». Non retentée ; seuls les contrôles concernés ont été lancés, un par un.
2. Bac à sable : `test-engine` ne peut pas ouvrir son canal local. Non retenté.
3. Garde : relance de 12 contrôles, parce que mon filtre citait le nom d'un fichier de clés. Rien n'a été lu, non retenté.
4. Garde, chez l'agent : recherche des bibliothèques qui chargent des fichiers de clés. Non retentée. Ses points 1 et 3 reposent donc sur une lecture partielle.

Toutes les modifications de fichiers du dépôt ont été faites avec l'outil d'édition.

## 11. Commits et tag

Tag `avant-corrections-matin-20261227` (f3d4dff).

- 5e642ea : deux parcours, tarifs, rapport bloqué tant que non payé
- 3ac8f13 : textes et SQL 74a
- a28c1ae : signature
- 94c1eca : confort visuel
- 9c96501 : captures
- b8d1362 : relance des vendeurs
- 774d7c8 : contrôle vendeurs
- 6e109e8 : liste des textes avant et après
- puis ce bilan

Fichiers non suivis : intouchés. Les pages HTML des captures ne sont pas commitées.
