# Bilan de la nuit du 2 janvier 2027

Branche `nuit-20270102`, partie de `dd78c9fd`. Étiquette de retour : `avant-nuit-20270102`.
Rien n'a été envoyé, publié ni mis en ligne. Aucun SQL n'a été exécuté. Rien n'a été regardé dans un navigateur : c'est interdit la nuit, donc un coup d'œil de Julien reste utile.

## 1. Où en est chaque phase

| Phase | État |
|---|---|
| 1. Quatre e-mails modèles sur les cartes du Briefing | fait et vérifié par les tests |
| 2. Finitions du nouvel admin | fait et vérifié par les tests |
| 3. Page Simulateurs | fait et vérifié par les tests |
| 4. Largeurs Simulateurs et Vendre | fait et vérifié par les tests |
| 5. Agenda de rendez-vous | pas commencé |
| 6. Module Biens | pas commencé |
| 7. Espace propriétaire | pas commencé |
| 8. Liste des contacts | pas commencé |

## 2. Ce qui a été choisi, et pourquoi

### Phase 1, e-mails
- L'écran existant pour une seule personne est « Préparer dans Outlook ». C'est lui qui s'ouvre, déjà rempli. Rien ne part : Julien copie ou dépose le message dans Outlook.
- Un refus d'envoi noté sur la fiche bloque toujours, même pour une pièce manquante.
- Une estimation n'a qu'un nom complet. Le prénom vient de la fiche du contact, sinon le message commence par « Bonjour, ».
- Une demande off-market ne note pas la langue : c'est celle de la fiche, sinon le français.
- Plusieurs documents manquants : l'e-mail demande le premier, les autres restent écrits sur la carte.
- L'enregistrement de la phase 1 contient aussi un petit fichier et quelques textes de la phase 2 (date de la prochaine signature).

### Phase 2, finitions
- La carte du Briefing, le dossier, la fiche et la liste des affaires suivent la même règle : la prochaine signature prévue (compromis, bail ou acte). Si la date prévue est passée, la règle compte à aujourd'hui.
- Marquer un bail ou un acte comme signé est aussi contrôlé à cette date.
- Les rappels de la liste des dossiers n'ont pas changé.

### Phase 3, page Simulateurs
- Les courbes dorées avaient déjà été retirées le 30 décembre 2026 du fond commun. Il ne restait rien à retirer dans le code. Si elles se voient encore en ligne, la version en ligne est plus ancienne que ce code.
- Toutes les bordures des quatre simulateurs sont retirées, un peu au-delà des défauts cités : le test demandé (« échoue si une bordure revient ») l'exigeait. Seul contour gardé : les champs à remplir, pour qu'on voie où écrire.
- Le bouton de Rendement locatif est devenu cuivre plein.
- « Taux moyens » est un vrai tableau sans bordure. Sur téléphone, chaque rangée devient un bloc de deux lignes.
- La bulle d'Eléna : la place était déjà prévue sous le dernier texte du pied commun (112 px pour une bulle de 84 px). Un test le garde.

**Date des taux de la BCE restée à « septembre 2026 »**
- Ce qui fixe la date : le mois de la dernière ligne de la table `interest_rates`. Si cette table ne répond pas, le site montre ses valeurs de secours, datées de septembre 2026.
- Octobre était attendu le 2 décembre 2026, novembre l'est le 6 janvier 2027.
- Défaut certain, corrigé : si la base ne répondait pas au moment où la page se rafraîchit, les valeurs de septembre étaient remises et gardées. Maintenant la page précédente reste en place.
- Autres blocages possibles, que je ne peux pas vérifier d'ici : une des 8 séries de la BCE manque ou change de format ; la tâche du matin est coupée à 300 secondes ; la clé de service manque ; l'écriture est refusée (SQL 41) ; la page garde sa copie (1 jour pour Simulateurs et Rendement, 30 jours pour Capacité d'emprunt).
- Où regarder : admin, page Santé, journal, ligne « Taux BCE ». Je ne peux pas dire laquelle de ces raisons Julien a vue.

### Phase 4, largeurs
| Fichier | Ligne | Avant | Après |
|---|---|---|---|
| services/simulateurs/page.tsx | 41 | `mb-10 max-w-3xl` | `mb-10` |
| services/simulateurs/page.tsx | 48 | introduction étroite | classe `lecture` du site |
| services/simulateurs/financement/page.tsx | 46 | `mb-12 max-w-3xl` | `mb-12` |
| services/simulateurs/financement/page.tsx | 53 | introduction étroite | classe `lecture` du site |
| services/vendre/page.tsx | 36 | `mb-14 max-w-4xl` | `mb-14` |
| components/simulators/RatesTable.tsx | ancienne 22 | tableau `max-w-2xl` | deux tiers de la largeur |
| components/simulators/RatesTable.tsx | ancienne 42 | note `max-w-2xl` | un tiers de la largeur |

Le cadre extérieur faisait déjà 1360 px, comme Estimer et Mentions légales.

## 3. SQL à faire tester par Claude, dans l'ordre

(à remplir)

## 4. Refus et écarts

- Aucune action refusée par la sécurité à ce jour.
- Deux ou trois recherches ont échoué sur une faute de frappe (un motif sans guillemets). Ce n'était pas un refus ; elles ont été réécrites.
- Écart à la règle 3 : l'agent des phases 3 et 4 a cherché deux fois dans `package.json`, qui est à la racine. Lecture seule, aucun secret.
- Écart à la règle 3 : une recherche a porté sur les fichiers de résultats de mes propres tests, hors des dossiers listés. Lecture seule.

## 5. Questions pour Julien

1. Que dit la ligne « Taux BCE » du journal, page Santé ?
2. Si une seule des 8 séries de la BCE manque : publier les 7 autres, ou attendre ?
3. Les fiches de biens du site ont le même défaut en cas de panne de la base. Veux-tu la même protection ?
4. Les onglets de la page Simulateurs défilent de côté sur téléphone (défaut ancien). À corriger ?
5. Les cartes encadrées et les traits de la FAQ de la page Vendre : à retirer aussi ?

## 6. Textes en luxembourgeois à relire

`docs/nuit-2027-01-02/relecture-luxembourgeois.md`, y compris les noms de documents.

## 7. Commandes à lancer ensuite, dans l'ordre

1. `pnpm build`
2. `pnpm test:security`
3. `pnpm test:seo`
4. `pnpm test:fuites`
