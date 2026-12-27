# Bilan des corrections n° 2 (27 décembre 2026)

Branche `nuit-2026-12-27-admin`. Rien n'est en ligne, aucun SQL n'a été lancé, aucune donnée réelle n'a été lue.

| Point | État |
|---|---|
| 1. Raison obligatoire | Fait |
| 2. Aucun double envoi | Fait pour l'avis et le rapport. Un cas limite reste (n° 1 de la liste) |
| 3. Visite demandée après l'avis | Fait |
| 4. Tarif à jour partout | Fait. Limite : tarif d'origine si la base ne répond pas |
| 5. Page Honoraires | Fait |
| 6. Points faibles et relance | Points faibles faits. Relance : une décision pour Julien |
| 7. Sécurité des captures | Fait, aucun problème restant |

Contrôle en mémoire principal : `scripts/test-corrections-2.mts`, 27 OK, 0 échec.

## 1. Demande créée à la main : fait

- Liste à choix obligatoire, 8 raisons : `app/admin/estimations/new/NewEstimationForm.tsx:100-103`. Le serveur refuse sans raison : `app/api/admin/estimations/route.ts:53-54`.
- Badge « À qualifier » : `app/admin/estimations/EstimationsTableau.tsx:124` et en haut de la demande (`[id]/ChoisirRaison.tsx`).
- Tâche « Choisir la raison » : `lib/pilotage/journee.ts:158-159`. Les 10 plus récentes sont affichées une par une, les autres sont regroupées en une seule tâche.
- Refus du serveur : avis dans `app/admin/estimations/avis-actions.ts:41, 144, 156`, rapport dans `lib/estimation/visite-suivi.ts:43`.
- Contrôle en mémoire : tests 1a, 1b et 1c. Une demande sans raison est refusée pour l'avis, le rapport, le brouillon et la copie.

## 2. Aucun double envoi : fait pour l'avis et le rapport

- Une seule opération pour les deux documents : `lib/estimation/envoi-unique.ts:64-66`. La base fait passer la ligne de « prêt » à « en cours », une seule demande gagne.
- Les autres reçoivent « Déjà envoyé le [date] à [heure]. » et rien ne repart.
- Contrôle en mémoire : trois envois en même temps, un seul part, pour l'avis et pour le rapport. 20 réservations en même temps, une seule gagne. Cette preuve est faite sur une fausse base, pas sur la vraie.

Les deux cas rares :

1. **L'e-mail est accepté, mais la réponse du serveur se perd.** Avant, l'avis redevenait « à envoyer » et pouvait partir deux fois. Maintenant il reste « non confirmé » et rien ne repart. Julien demande au client, puis le note. Preuve : `envoi-unique.ts:93`, `lib/email/smtp.ts:360`, test « cas rare 1 ».
2. **L'avis attend déjà en brouillon dans Outlook et le site l'envoie aussi.** Maintenant le site refuse tant que le brouillon existe. Seul le bouton « J'ai supprimé le brouillon sans l'envoyer » rouvre l'envoi. Preuve : `avis-actions.ts:125`, test « cas rare 2 ».

Trois défauts trouvés par l'agent de contrôle ont été corrigés après sa lecture (commit b6555ab). L'agent n'a pas relu ces trois corrections, mais elles ont leur contrôle en mémoire :

- Un avis parti, mais mal noté en base, restait pour toujours dans Aujourd'hui. Sa tâche se ferme maintenant.
- Un envoi lent pouvait s'afficher « non confirmé » dans un deuxième onglet. L'écran dit maintenant d'attendre 3 minutes et de ne rien envoyer.
- Sur une préversion Vercel, l'avis était noté « envoyé » alors que rien ne partait. Il reste maintenant « prêt ».

## 3. Visite demandée après l'avis : fait

- La tâche reste jusqu'à « planifiée » ou « refusée », même si l'avis est parti ou la demande close : `lib/pilotage/journee.ts:165`. Une simple coche est refusée.
- Contrôle en mémoire : test 3.

## 4. Tarif à jour partout : fait

- Eléna (`app/api/chatbot/route.ts:361`, `lib/elena/qa.ts:125`), la FAQ (`lib/faq/data.ts:86`), la page Estimer et son formulaire (`services/estimer/page.tsx:31`), la page Honoraires (`legal/honoraires/page.tsx:31`) et les e-mails (`lib/estimation/avis-serveur.ts:50`, `app/admin/estimations/actions.ts:83`) lisent la même table que Pilotage.
- Un changement vide le cache tout de suite : `app/admin/reglages-prix/actions.ts:59`.
- Contrôle en mémoire : tarif changé à 200 € HT, Eléna dit 234,00 € TTC.
- Limite : si la base ne répond pas, les tarifs d'origine s'affichent, sans alerte.
- Correction du bilan du matin : l'ancien tarif trouvé dans les consignes d'Eléna était dans un code que seul un test utilisait. La vraie Eléna était déjà juste.

## 5. Page Honoraires : fait

- Bloc « Avis de valeur sans projet de vente » : `components/legal/TarifsVisite.tsx`. TTC en premier, HT et TVA dessous, « sur devis » pour les autres biens.
- Les textes existent dans les 4 langues, mais le site n'a pas de page en luxembourgeois : cette version n'est pas visible.
- Contrôle en mémoire : test 5.

Trois éléments non modifiés, à comparer au PDF officiel, tous dans `lib/legal/honoraires.ts` :

| Élément | Texte actuel | Ligne (fr) |
|---|---|---|
| Commissions de vente | Exclusif 3 % HT, semi-exclusif 4 % HT, simple 5 % HT, autonome 1 % HT | 33 à 36 |
| Commissions de recherche | Luxembourg 3 à 5 % HT, Europe 3 à 8 % HT | 42 et 43 |
| Date | « Mise à jour : 2026-05-08 » | 24 (en 106, de 188) |
| Mention HT | « publics, indiqués HT » | 27 (en 109, de 191) |

## 6. Autres points de l'agent

Les trois points faibles sont corrigés (contrôle en mémoire : test 6) :

- « Gutachten » n'existe plus dans l'admin allemand (`messages/de.json`).
- Le carrousel du quiz dit aussi « 48 h le week-end » (`messages/quiz/*.json:8`). Le texte est plus long et l'image n'a pas été regardée.
- « Surface à vérifier » s'affiche dans la demande quand la surface totale donnerait un autre tarif (`[id]/page.tsx:158`), seulement pour les demandes sans projet de vente.

Relance des vendeurs, relue dans `lib/crm/vendeurs.ts:42-51` et `messages/fr.json:11135` (en 11142, de 11140). Le texte dit : « Si vous souhaitez maintenant vendre », la visite est gratuite.

- Vente : « 6 mois » et « dans l'année » la reçoivent après 3 mois. L'ancienne réponse « plus tard » la reçoit après 6 mois.
- Succession, séparation, banque : jamais.
- **« Seulement connaître la valeur » la reçoit après 6 mois, alors que ce n'est pas le parcours Vente.** La promesse reste juste, car elle est liée à une vente.
- Rien ne part sans la validation de Julien.

## 7. Preuve de sécurité des captures : fait

- Tableau complet, fichier par fichier : `preuve-captures-A.md` (160 fichiers), `preuve-captures-B.md` (243) et `preuve-captures-C.md` (75), dans ce dossier. Aucune lecture n'a été refusée.
- **Conclusion : aucun fichier de clés lu, aucune vraie variable Supabase, aucune requête hors de la machine.**
- Réseau coupé : `scripts/captures-nuit/construire-1227.tsx:33-38` et `scripts/test-helpers/fake-supabase.ts:79-88`. Le navigateur n'ouvre que des fichiers locaux : `scripts/captures-2b/capturer.mjs:30`.
- Une faiblesse trouvée et corrigée : certaines clés présentes dans le terminal n'étaient pas effacées. Toutes le sont maintenant, sauf les variables du système (`construire-1227.tsx:47-48`). Les tableaux décrivent l'état d'avant cette correction.

Fichiers ajoutés ou changés après les tableaux, relus ensuite avec l'outil de lecture :

| Fichier | Lit un fichier, une variable ou le réseau |
|---|---|
| `scripts/captures-nuit/construire-1227.tsx` | Styles, polices et textes du dépôt. Efface les variables. Réseau refusé |
| `scripts/captures-2b/capturer.mjs` | Les pages HTML produites, `CAPTURES_DOSSIER` et `CAPTURES_TELEPHONE`. Réseau refusé |
| `scripts/test-helpers/fake-supabase.ts` | Écrit de fausses valeurs Supabase, remplace le réseau |
| `lib/estimation/envoi-unique.ts`, `visite-suivi.ts`, `lib/pilotage/journee.ts` | Seulement la base, ici fausse |
| `app/admin/estimations/[id]/page.tsx` | Seulement la base, ici fausse |
| `components/legal/TarifsVisite.tsx`, `LegalLayout.tsx`, `[id]/ChoisirRaison.tsx` | Rien |

Limites : les bibliothèques installées n'ont pas été ouvertes (demandé), et 46 fichiers des tableaux n'ont été lus qu'en partie (c'est noté pour chacun). Les trois petites corrections du commit b6555ab sont venues après cette relecture : elles n'ajoutent ni lecture de fichier, ni variable, ni réseau autre que la base.

## SQL 74 en mots simples

Le vrai nom du fichier est `supabase/manual/74_suivi_des_visites_payantes.sql`. Il n'existe pas de `74_convenance_facturation.sql` : j'ai modifié le fichier existant. **Il n'a pas été lancé.** L'autre conversation le relit d'abord.

Il ajoute deux tables et ne change aucune table existante :

- **Un journal des visites** : payé, non payé, devis envoyé, visite planifiée, refusée ou à planifier, avec la date. Une ligne ne se modifie pas.
- **Les envois** : une ligne par demande et par document, avec son état (prêt, brouillon, en cours, envoyé).

Aucune donnée personnelle et aucun accès public. Il peut être relancé, il affiche « present » ou « absent » après le COMMIT, et le retour en arrière est en commentaire.

**Important : sans ce SQL, aucun avis ni rapport ne peut partir de l'admin.** Il devra donc être lancé avant la mise en ligne de cette branche.

## Rapport de l'agent de contrôle

L'agent a jugé conformes les points 1, 3, 5 et le SQL, conforme sur le fond le point 7, et partiels les points 2, 4 et 6 (relance). Ce qui reste, du plus grave au moins grave :

1. **Échec certain classé « non confirmé ».** Pour certains refus rares du serveur d'e-mail avant l'envoi, le site bloque par prudence alors que rien n'est parti. Il faut alors passer par Outlook. Pas de double envoi possible. Non corrigé : voir « Refus ».
2. **Raison choisie par erreur.** Elle ne peut plus être changée dans l'admin.
3. **Panne de la base.** L'e-mail de l'avis pourrait partir avec le tarif d'origine, sans alerte.
4. **Relance « seulement connaître la valeur ».** Voir point 6.
5. **Copie vers Outlook.** Après une copie et un envoi à la main, le bouton d'envoi reste actif tant que Julien n'a pas noté l'envoi.
6. **E-mails de relance des vendeurs.** Ils n'ont pas la protection contre le double envoi. Hors de la demande.
7. **Nouvelles demandes sans relance.** Selon l'agent, le formulaire actuel n'enregistre plus l'accord que la relance attend, donc une nouvelle demande n'en donnerait aucune. Je n'ai pas revérifié ce point.
8. **Bouton « Préparer dans Outlook ».** Il reste cliquable quand un envoi n'est pas confirmé, mais le serveur refuse.
9. **Contrôle SQL.** Si une table manquait, le contrôle donnerait une erreur au lieu de « absent ».

À vérifier aussi : la table des questions de la FAQ, dans la vraie base, pourrait contenir un tarif écrit en dur. L'agent et moi ne l'avons pas lue.

## Refus

Un seul. Le garde a refusé ma commande qui cherchait les codes d'erreur dans la bibliothèque d'e-mail (règle : recherche récursive). Je ne l'ai pas relancée, et le reste n° 1 n'est donc pas corrigé. L'agent de contrôle n'a eu aucun refus.

## Vérifications

- Types : 0 erreur. Lint des fichiers touchés : 0 erreur.
- 13 programmes de contrôle en mémoire relancés après la dernière correction, 0 échec : corrections-2 (27), avis-actions (18), parcours-tarifs (22), journee-quiz-liens (22), emails-clients (15), emails-envois-clients (28), emails-crm (7), emails-crm-envois (27), avis-de-valeur (25), questionnaire-estimation (16), textes-d (8), elena (38), listing (62).
- Les pages de capture ont été produites avant la dernière correction, avec des données fausses. Les images n'ont pas été faites : personne n'a encore regardé le rendu à l'écran.

À lancer par Julien dans Terminal.app :

```
cd ~/Projects-Claude/mapa-property-nextjs
node --import tsx scripts/test-vendeurs.mts
pnpm test:engine
```

Pour voir les écrans, avec des données fausses :

```
node --import tsx scripts/captures-nuit/construire-1227.tsx
CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
```

## Commits et tag

Tag de départ : `avant-corrections-2-20261227`.

- 5ef20b1 Raison obligatoire, envoi unique, visite suivie. Contient aussi « Gutachten » et « Surface à vérifier », dans les mêmes fichiers
- 7a93ad0 Consignes d'Eléna avec les tarifs de Pilotage
- d5c4eff Bloc de la page Honoraires
- b728314 Carrousel du quiz, 48 h le week-end
- bfb0bc9 Captures sans aucune variable du terminal
- ad932b2 Contrôles en mémoire
- c9a7b80 Preuve de sécurité des captures
- b6555ab Trois corrections après le rapport de l'agent
- puis le commit de ce bilan
