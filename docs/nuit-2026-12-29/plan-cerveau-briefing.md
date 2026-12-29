# Plan technique : le « cerveau » du briefing

Plan seulement. Rien n'est construit, aucun SQL n'est écrit ni lancé pour cette partie. Date : 30 décembre 2026.

## 1. But

Chaque matin, le briefing propose une courte liste d'actions, la plus importante en premier. Pour chacune, il dit pourquoi elle est là aujourd'hui, avec un fait daté. Vous acceptez, vous reportez ou vous refusez, et votre réponse est gardée.

Trois principes :

1. **Des faits, pas des suppositions.** Une phrase « pourquoi maintenant » ne peut exister que si une ligne de la base la prouve.
2. **Un classement lisible.** La note de priorité est une addition que l'on peut refaire à la main.
3. **Certaines actions restent toujours à vous.** Mandats, argent, conformité et envois aux clients : la base elle-même refuse toute exécution automatique.

## 2. Ce qui existe déjà et que l'on garde

| Existant | Rôle dans le nouveau briefing |
|---|---|
| `lib/pilotage/journee.ts` (page « Aujourd'hui ») | Reste la page d'affichage. Le cerveau lui fournit un ordre et une raison. |
| `admin_taches`, `admin_taches_cochees` | Restent la liste de tâches et les coches. Pas de deuxième liste. |
| `estimation_avis.echeance` | Fait daté : avis de valeur à envoyer avant telle heure. |
| `leads.next_follow_up`, `leads.created_at` | Fait daté : relance prévue, demande sans réponse. |
| `crm_affaires.date_compromis_prevue`, `date_acte` | Fait daté : compromis ou acte proche. |
| `vendeurs_relances`, `vendeur_visites`, `mandats` | Fait daté : vendeur à rappeler, visite faite, mandat qui se termine. |
| `kyc_dossiers` | Fait daté : dossier sans décision. |
| `journal_acces_conformite`, `email_log` | Restent les journaux officiels. Le cerveau ne les remplace pas. |

Aucune table actuelle n'est modifiée.

## 3. Les sept tables

Toutes privées : lecture et écriture réservées à l'administrateur (`is_mapa_admin()`), rien pour le public, lecture par la clé du serveur pour la sauvegarde. Chacune est à ajouter dans `TABLES_PRIVEES` (`lib/security/tables-base.mjs`), sinon les tests échouent. Tout texte qui peut citer un client est chiffré par le site (préfixe `f1:`), comme dans `admin_taches`.

### `signaux` : les faits datés

| Colonne | Contenu |
|---|---|
| `id` | identifiant |
| `genre` | liste fermée : `avis_a_envoyer`, `lead_sans_reponse`, `relance_prevue`, `compromis_proche`, `acte_proche`, `mandat_fin_proche`, `kyc_sans_decision`, `vendeur_sans_nouvelles`, `taux_en_retard` |
| `domaine` | liste fermée : `mandat`, `argent`, `conformite`, `envoi_client`, `suivi`, `publication`, `technique` |
| `source_table`, `source_id` | la ligne qui prouve le fait, obligatoires |
| `fait_le` | la date du fait, obligatoire |
| `echeance` | date limite, si elle existe |
| `montant` | montant en jeu, hors TVA, si la base le connaît |
| `vu_le`, `clos_le` | première détection, disparition du fait |

Unique sur (`genre`, `source_table`, `source_id`, `fait_le`) : relancer le calcul ne crée pas de double. Pas de nom de client : seulement un renvoi vers la fiche.

### `decisions` : ce qui est proposé

| Colonne | Contenu |
|---|---|
| `id`, `cree_le`, `jour` | identifiant et jour du briefing |
| `signal_id` | obligatoire : pas de proposition sans fait |
| `action` | liste fermée : `appeler`, `preparer_brouillon`, `ouvrir_dossier`, `planifier`, `verifier` |
| `domaine` | copié du signal par la base, jamais saisi |
| `niveau` | `toujours_toi`, `avec_accord`, `automatique` |
| `points`, `detail_points` | la note et son détail, figés au moment du calcul |
| `etat` | `proposee`, `acceptee`, `reportee`, `refusee`, `faite`, `perimee` |
| `reportee_au`, `decidee_le`, `decidee_par` | votre réponse |

### `actions_journal` : ce qui a été fait

Ajout seulement : ni modification ni suppression (droits retirés et déclencheur). Colonnes : `id`, `le`, `decision_id`, `acteur` (`directeur` ou `automate`), `compte` (le compte connecté, obligatoire si `directeur`), `domaine`, `evenement`, `resultat`, `detail` (chiffré).

Effacement d'un client (RGPD) : le journal ne contient que des renvois. Si la fiche disparaît, le renvoi ne mène plus à personne. Le détail chiffré doit pouvoir être vidé par la procédure d'effacement : c'est la seule exception à « ajout seulement ».

### `brouillons` : textes préparés, jamais envoyés d'ici

Colonnes : `id`, `decision_id`, `canal` (`email`, `lettre`, `note_appel`), `langue`, `objet` et `corps` chiffrés, `origine` (`modele` ou `ia`), `etat` (`a_relire`, `modifie`, `valide`, `jete`), `valide_le`, `valide_par`, `expire_le` (effacement après 30 jours).

Il n'y a volontairement aucune colonne « envoyé » : l'envoi passe par l'écran d'envoi actuel, avec ses contrôles, et se retrouve dans `email_log`.

### `retours_directeur` : ce que vous en pensez

Colonnes : `id`, `le`, `decision_id`, `avis` (`utile`, `pas_utile`, `trop_tot`, `trop_tard`, `faux`), `commentaire` chiffré. Ces retours servent à régler les poids **à la main**. Aucun réglage automatique dans la première version.

### `regles_autonomie` : qui a le droit de faire quoi

Colonnes : `domaine`, `action`, `niveau`, `verrouillee`, `modifiee_le`, `modifiee_par`. Clé : (`domaine`, `action`). Une action sans règle vaut `toujours_toi`.

### `prevision_commissions` : l'argent attendu

| Colonne | Contenu |
|---|---|
| `mois`, `affaire_id` | une ligne par affaire et par calcul |
| `base_prix`, `taux`, `commission_ht` | montants hors TVA. L'écran écrit « HT + TVA 17 % », jamais un total TTC. |
| `probabilite`, `raison_probabilite` | selon l'étape de l'affaire |
| `calcule_le`, `donnees_manquantes` | si le prix ou le taux manque : aucun montant, et la liste de ce qui manque |

Probabilités de départ, **à valider par vous** : affaire en cours sans date 30 %, compromis prévu 60 %, compromis signé 90 %, acte passé 100 %. À comparer après six mois avec les ventes réelles (`mapa_historical_sales`).

## 4. La note de priorité

Calculée en SQL, dans une fonction de lecture, avec les poids écrits dans une seule liste visible :

| Critère | Points | Fait utilisé |
|---|---|---|
| Date limite dépassée | 50 | `echeance` avant maintenant |
| Date limite dans les 24 heures | 40 | `echeance` |
| Date limite dans les 7 jours | 20 | `echeance` |
| Obligation légale (conformité) | 25 | `domaine` |
| Client qui attend une réponse depuis plus de 24 heures | 20 | `fait_le` |
| Montant en jeu : 1 point par 1 000 € HT, 20 au maximum | 0 à 20 | `montant` |
| Déjà reporté : 5 points par report, 15 au maximum | 0 à 15 | `decisions` |

Un seul des trois critères de date limite compte. À égalité, l'échéance la plus proche passe devant, puis le fait le plus ancien.

```sql
-- Croquis, ni écrit dans supabase/ ni testé.
WITH poids(critere, points) AS (VALUES
  ('limite_depassee', 50), ('limite_24h', 40), ('limite_7j', 20),
  ('obligation_legale', 25), ('client_attend', 20)
), criteres AS (
  SELECT s.id AS signal_id, 'limite_depassee' AS critere FROM public.signaux s
   WHERE s.clos_le IS NULL AND s.echeance < now()
  UNION ALL
  SELECT s.id, 'limite_24h' FROM public.signaux s
   WHERE s.clos_le IS NULL AND s.echeance >= now() AND s.echeance < now() + interval '24 hours'
  UNION ALL
  SELECT s.id, 'obligation_legale' FROM public.signaux s
   WHERE s.clos_le IS NULL AND s.domaine = 'conformite'
  -- et ainsi de suite, un bloc par critère
)
SELECT c.signal_id, sum(p.points) AS points, jsonb_object_agg(p.critere, p.points) AS detail
FROM criteres c JOIN poids p USING (critere)
GROUP BY c.signal_id;
```

Le détail est affiché tel quel : « 65 points : limite dans les 24 heures 40, obligation légale 25 ».

## 5. « Pourquoi maintenant »

- La phrase vient d'un **modèle fixe** par genre de signal, rempli avec les colonnes du signal. Aucune IA ne l'écrit.
- Exemples : « Avis de valeur à envoyer avant le 30/12 à 18 h. », « Demande reçue le 28/12, aucune réponse notée. », « Compromis prévu le 05/01. »
- `fait_le`, `source_table` et `source_id` sont obligatoires dans la base : sans preuve, la ligne est refusée.
- Avant l'affichage, le fait est relu à sa source. S'il n'est plus vrai (avis parti, dossier décidé), la proposition passe à `perimee` et disparaît.
- Une source illisible donne « donnée non disponible », jamais une phrase inventée.

## 6. Le verrou « toujours toi »

Quatre domaines sont verrouillés : `mandat`, `argent`, `conformite`, `envoi_client`. Le verrou est dans la base, pas seulement dans l'écran :

1. **Règles.** Contrainte sur `regles_autonomie` et sur `decisions` : pour ces domaines, `niveau` vaut `toujours_toi`, rien d'autre n'est accepté.
2. **Domaine.** Il est copié du signal par un déclencheur. Le code ne peut pas étiqueter « suivi » un envoi à un client.
3. **Genre et domaine.** Une contrainte lie chaque genre de signal à son domaine (par exemple `kyc_sans_decision` donne toujours `conformite`).
4. **Journal.** Un déclencheur refuse toute ligne `acteur = automate` pour ces domaines.
5. **Compte.** Une décision verrouillée ne passe à `acceptee` ou `faite` que par un compte administrateur connecté (`auth.uid()` présent et `is_mapa_admin()`). La clé du serveur seule est refusée par le déclencheur, qui s'applique aussi à elle, contrairement aux règles d'accès.

```sql
-- Croquis, ni écrit dans supabase/ ni testé.
CHECK (domaine NOT IN ('mandat', 'argent', 'conformite', 'envoi_client') OR niveau = 'toujours_toi')
```

**Limite à connaître.** Ce verrou protège les tables du cerveau. Il n'empêche pas un autre morceau de code d'envoyer un e-mail : les e-mails automatiques déjà en place (accusés de réception, prix officiels) continuent comme aujourd'hui. Un propriétaire de la base peut aussi retirer une contrainte à la main.

## 7. Intelligence artificielle et vie privée

- La première version n'utilise aucune IA : faits, points et phrases viennent de la base.
- Plus tard, une IA pourrait aider à écrire un brouillon. Elle passerait par la passerelle actuelle et ses filtres, sans nom ni coordonnée, et il faudrait d'abord mettre à jour l'inventaire de la phase 1 et la clause « Protection de vos données ».
- Durées proposées, à valider : signaux clos 12 mois, brouillons 30 jours, journal selon la durée retenue pour la conformité.

## 8. Ordre de construction

| Étape | Contenu | Fini quand |
|---|---|---|
| 1 | SQL des sept tables, verrous et droits | un essai prouve que chaque exécution automatique interdite est refusée, même avec la clé du serveur |
| 2 | Calcul des signaux dans la tâche quotidienne | deux passages de suite donnent les mêmes lignes |
| 3 | Note de priorité et phrases | chaque note se recalcule à la main sur des données d'essai |
| 4 | Affichage dans « Aujourd'hui », boutons accepter, reporter, refuser | l'ancienne liste reste accessible |
| 5 | Prévision des commissions | aucun montant quand une donnée manque |
| 6 | Brouillons par modèles | aucun envoi possible depuis cet écran |
| 7 | Après un mois : lecture de vos retours, réglage des poids à la main | vous validez les nouveaux poids |

## 9. Décisions à prendre par vous

1. Les poids du tableau 4 et les probabilités du tableau `prevision_commissions`.
2. Le nombre d'actions montrées chaque matin (proposition : 5, le reste sur demande).
3. Les durées de conservation.
4. Quelles actions pourraient un jour être automatiques. Proposition : aucune au départ.
5. Le contenu exact de la règle pour un mandat qui se termine. Les dates de fin doivent être présentes dans la base : à vérifier avant l'étape 2.
