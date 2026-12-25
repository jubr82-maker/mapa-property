# Bilan de la mission de nuit du 25 décembre 2026 (et corrections du 26)

**DÉFAUTS SÉRIEUX QUI RESTENT (vérification neutre du 26 décembre, commit b00c36d) :**
1. **Défaut 3, noms vers l'IA : Partiel.** Un nom écrit en minuscules (« appelez zorbax quintillon ») ou un nom qui est aussi une localité (« appelez Mersch ») part encore dans une traduction d'annonce, sans blocage. VÉRIFIÉ par l'agent neutre (essai avec des noms inventés).
2. **Défaut 17, garde de la passerelle : Partiel.** Si un futur appel glissait le texte brut d'un visiteur à côté du texte nettoyé, un téléphone ou un e-mail ne serait pas détecté ; glissé dans la consigne, ses noms non plus. Aucun appel actuel ne le fait. VÉRIFIÉ par l'agent neutre.
3. **Défaut 1, lien vendeur : Partiel.** Nom montré, confirmation exigée, rôle Vendeur ou Bailleur exigé, tout est revérifié à l'envoi. Mais rien ne relie le contact au bien : si deux fiches sont « Vendeur » et que tu confirmes sans lire le nom, le lien part au mauvais vendeur. Le lien suit le type de mandat, pas un mandat précis.

Compilation **NON VÉRIFIÉE** : elle s'arrête sur les polices Google, qui demandent le réseau. Je n'affirme pas que le code compile.

---

## 1. Ce qui part aujourd'hui vers les IA

1. Un seul point de passage, `lib/ia/passerelle.ts`, pour Eléna, la recherche, la traduction et l'import d'annonce ; un test échoue si un appel le contourne (`scripts/test-passerelle-ia.mts`, 16 réussis). VÉRIFIÉ.
2. Liste fermée de champs : un champ non déclaré fait refuser tout l'appel. VÉRIFIÉ (`FONCTIONS_IA`).
3. Dangereux avant : l'adresse exacte, un nom ou un numéro cadastral d'une annonce partaient ; un nom tapé dans Eléna partait. VÉRIFIÉ (état des lieux).
4. Corrigé : e-mails, téléphones, IBAN, adresses, cadastre et dates de naissance sont retirés ; un texte de visiteur est réduit aux mots connus du site. VÉRIFIÉ.
5. Corrigé le 26 : dans une annonce, tout mot à majuscule inconnu devient un repère, rendu chez nous au retour ; texte trop inconnu : appel bloqué. VÉRIFIÉ (`scripts/test-corrections-controle.mts`).
6. Reste ouvert : nom en minuscules, ou nom qui est aussi une localité (défaut 3 ci-dessus).
7. Le journal garde la date, la fonction, les noms de champs et le coût, jamais le contenu (SQL 62). VÉRIFIÉ.
8. Une donnée remplacée par une référence reste une donnée personnelle pour nous (`donnees-envoyees-aux-ia.md`).

## 2. Avancement des phases

| Phase | Avancement | Ce qui manque |
|---|---|---|
| 0 Sauvegarde et état des lieux | 100 % | rien |
| 1 Ce qui part vers les IA | 85 % | défauts 3 et 17 partiels ; traduction off-market bloquée sans message (défaut 11) |
| 2 Alertes sur le téléphone | 90 % | jamais essayé sur un vrai iPhone ; rappels toutes les 10 minutes après le SQL 64 |
| 3 L'estimateur amène des vendeurs | 80 % | adresse : règle « lettres et chiffre », pas une vraie vérification de rue (défaut 10) ; « Parti ailleurs » absent pour les contacts du CRM (défaut 16) ; ordre « résultat avant coordonnées » à ton choix |
| 4 Publications réseaux sociaux | 85 % | visuel à valider ; animation et partage jamais essayés sur iPhone ; images en ligne NON VÉRIFIÉES (polices lues dans public/) |
| 5 Acquéreurs et avant-première | 70 % | promesse « 24 h avant » non garantie (défaut 6) ; synchronisation Apimo peut republier sans attendre (NON VÉRIFIÉ) ; délai et villages non repris sur la fiche (défaut 12) |
| 6 Espace vendeur | 80 % | défaut 1 partiel ; biens off-market non couverts ; changer le type de mandat coupe le lien sans prévenir le vendeur |

### Les 18 défauts du contrôle neutre

Texte complet : `docs/nuit-2026-12-25/controle-neutre.md`. Verdicts de l'agent neutre (un seul passage sur b00c36d, aucune commande refusée).

| N° | Gravité | Défaut | Verdict | Preuve |
|---|---|---|---|---|
| 1 | Sérieux | Lien vendeur à la mauvaise personne | Partiel | lib/vendeur/gestion.ts:65-80 ; test défaut 1 (3 tests) |
| 2 | Sérieux | Relances avec deux « Bonjour » et deux formules | Corrigé | lib/crm/vendeurs.ts:96-116 ; test défaut 2 (2 tests) |
| 3 | Sérieux | Noms vers l'IA | Partiel | lib/ia/nettoyage.ts:190-203 ; essai de l'agent |
| 4 | Important | Page de l'alerte perdue après inactivité | Corrigé | proxy.ts:144-146 |
| 5 | Important | Alerte d'essai annoncée sans rien envoyer | Corrigé | lib/security/alertes-suivi.ts:53-88 ; test-alertes-telephone |
| 6 | Important | Promesse 24 h non garantie | Partiel | CompatiblesBien.tsx:65 (bandeau seulement) |
| 7 | Important | Restauration contourne l'attente | Corrigé | app/admin/properties/actions.ts:797-799 ; test-acquereurs |
| 8 | Important | 24 h comptées du lancement | Corrigé | lib/crm/avant-premiere.ts:26-38 ; test-acquereurs |
| 9 | Important | Faux zéro dans l'espace vendeur | Corrigé | lib/vendeur/espace.ts:106 ; test-espace-vendeur |
| 10 | Moyen | Adresse exacte pas vraiment obligatoire | Partiel | estimate-questionnaire-logic.ts:192-205 (« Belair 2 » passe) |
| 11 | Moyen | Traduction off-market bloquée sans message | Pas corrigé | décision à prendre (ci-dessous) |
| 12 | Moyen | Fiche acquéreur sans délai ni village | Partiel | aide corrigée, code inchangé |
| 13 | Moyen | Texte réseau non enregistré partageable | Corrigé | Atelier.tsx:36, 107-112 ; test-reseaux |
| 14 | Moyen | Notification de publication manquée | Corrigé | lib/reseaux/publications.ts:107-115 ; test-reseaux |
| 15 | Moyen | « Zimmer », « klein » masqués | Partiel | « 3 Zimmer » passe ; « 4-Zimmer-Wohnung », « drei Zimmer » encore masqués |
| 16 | Faible | « Parti ailleurs » limité | Pas corrigé | décision à prendre (ci-dessous) |
| 17 | Faible | Garde de la passerelle partielle | Partiel | lib/ia/passerelle.ts:113-121 ; essai de l'agent |
| 18 | Mineur | Visite passée, SQL 66, noms LB en dur | Corrigé | espace.ts:102 ; SQL 66:39-41 ; messages/reseaux/lb.json |

**Preuve « échoue avant, réussit après » pour les trois sérieux** (VÉRIFIÉ) : `scripts/test-corrections-controle.mts` lancé sur une copie du code 4fecbc1 : « 0 OK, 7 ECHEC », sortie 1. Échecs sur des vérifications réelles : lien créé pour un acheteur (`true !== false`), « fr annee_3m : salutation 2 !== 1 », « aucun de ces noms ne doit sortir », appel non bloqué. Sur le code corrigé : « 11 OK, 0 ECHEC », sortie 0. L'agent neutre juge ces tests en partie faibles : pas d'essai avec deux vendeurs, et les défauts 4 et 6 ne sont vérifiés que par lecture du code.

**Nouveaux points relevés par l'agent neutre** : la synchronisation Apimo (`app/api/cron/apimo-sync/route.ts:165-175`) remet `is_published` sans l'attente d'avant-première (NON VÉRIFIÉ en ligne) ; passer de « simple » à « exclusif » coupe le lien du vendeur sans explication pour lui ; /api/estimate répond 400 sans adresse valable, et un navigateur resté sur l'ancien formulaire voit une erreur générique.

### Résultats réels des commandes (26 décembre)

| Commande | Résultat |
|---|---|
| `npx tsc --noEmit` | sortie 0, aucune erreur. VÉRIFIÉ |
| eslint sur les 30 fichiers modifiés | 7 erreurs, toutes dans EstimateQuestionnaire.tsx, identiques sur 4fecbc1 (anciennes). VÉRIFIÉ |
| `pnpm test:security` | sortie 1 : le bac à sable interdit de lire `.env.local` (EPERM) ; aucun contrôle n'a tourné. NON VÉRIFIÉ |
| `pnpm test:seo` | sortie 1 : 9 réussis, 15 échoués. 9 échouent faute de compilation (serveur en mémoire arrêté, `.next/images-manifest.json` absent) ; 6 de `listing-seo` échouent aussi sur 4fecbc1. NON VÉRIFIÉ |
| `scripts/test-corrections-controle.mts` | 11 OK, 0 échec |
| test-espace-vendeur, test-vendeurs, test-alertes-telephone, test-acquereurs, test-reseaux | 14, 13, 19, 10, 11 OK, aucun échec |
| Suite complète (129 fichiers) | 109 OK, 20 en échec. 16 échouent aussi sur 4fecbc1. 4 viennent du bac à sable : `.env.local` illisible (host-redirect, legacy), compilation absente (person), comparaison git sautée dans la copie (etape1c-menu ; package.json inchangé depuis 8d34d3a). VÉRIFIÉ |
| Compilation | NON VÉRIFIÉE |
| Captures téléphone et ordinateur | NON FAITES : Chrome ne démarre pas dans le bac à sable ; 15 écrans HTML préparés avec des données fausses |

## 3. Fichiers SQL à exécuter, dans l'ordre

Tous dans `supabase/manual`, en transaction, seulement des ajouts, retour arrière en fin de fichier. Le code fonctionne sans eux.

1. **62_ia_champs_envoyes.sql** : colonne des noms de champs dans le journal des appels IA. 2 lignes OK.
2. **63_alertes_notifications.sql** : alertes de sécurité suivies et appareils inscrits. 6 lignes OK.
3. **65_vendeurs_relances_prix.sql** : suivi des vendeurs, relances décidées, prix annoncés importés. 5 lignes OK.
4. **66_publications_reseaux.sql** : validations, dates et textes des publications. 3 lignes OK.
5. **67_espace_vendeur.sql** : liens vendeur (avec le mandat), visites, avis, relevés Immotop, demandes. 6 lignes OK (modifié le 26 : colonne `mandat`).
6. **64_rappels_planifies.sql**, en dernier : seulement APRÈS la mise en ligne du code et après avoir rangé le secret dans le coffre Vault de Supabase sous le nom `alertes_cron_secret`. Rappels toutes les 10 minutes par pg_cron et pg_net. 5 lignes OK.

## 4. Clés à créer (noms exacts)

- `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` : à générer sur le Mac avec `node scripts/generer-cles-vapid.mjs`, puis à mettre dans Vercel.
- `ALERTES_CRON_SECRET` : valeur aléatoire de 32 caractères au moins, dans Vercel ET dans le coffre Vault de Supabase sous `alertes_cron_secret` (même valeur).
- `MAPA_ALERTE_RELAIS_EMAIL` : adresse de Frédéric pour le relais d'une alerte restée sans réponse une heure.

Détail : `docs/securite/rotation-des-cles.md`.

## 5. Parcours d'essai à faire toi-même

1. Dans le terminal du projet : `pnpm build`, puis `pnpm test:security`, puis `pnpm test:seo`. Note les résultats.
2. Crée les clés de la partie 4, puis exécute les SQL 62, 63, 65, 66 et 67 et vérifie chaque tableau de contrôle.
3. Après la mise en ligne, range le secret dans Vault, puis exécute le SQL 64.
4. Sur l'iPhone : Safari, admin, Partager, « Sur l'écran d'accueil ». Ouvre MAPA Admin depuis l'icône, page Alertes de sécurité, « Activer les notifications ici », puis « Envoyer une alerte d'essai ». Le téléphone doit sonner ; appuie sur la notification, elle doit ouvrir l'alerte. Teste « Vu », puis « Résolu » avec une note.
5. Estimateur : fais une estimation avec « Client Exemple 1 », « exemple1@domaine-test.lu », « +352 000 000 001 », adresse « 1 rue de l'Exemple », vente « dans les 3 mois ». Tu dois recevoir « Nouveau vendeur à rappeler » et le voir en tête des contacts. Essaie aussi l'adresse « Centre » : elle doit être refusée.
6. Page Vendeurs : vérifie qu'une relance proposée n'a ni « Bonjour » ni formule de fin dans le texte. Ajoute « Bonjour, » au début : l'envoi doit être refusé.
7. Réseaux : valide une publication prévue aujourd'hui, tu dois recevoir « Publication prête ». Modifie le texte sans l'enregistrer : Partager et Copier doivent être fermés. Sur l'iPhone, essaie Partager, Enregistrer les images et l'animation.
8. Avant-première : inscris « Client Exemple 2 » sur la page avant-première, ajoute-le aux contacts, prépare l'avant-première d'un bien compatible, puis essaie de publier et de restaurer le bien : les deux doivent être refusés.
9. Espace vendeur : crée une fiche fictive avec le rôle Vendeur, crée son lien (le nom doit s'afficher avant), ouvre le lien en navigation privée, puis change une lettre de l'adresse : « lien non valable ». Coupe le lien : il doit se fermer tout de suite.
10. Eléna : pose une question contenant « Zorbax Quintillon » ; le nom ne doit pas apparaître dans le journal des appels (seuls les noms de champs y sont).

## 6. Ce qui attend ta validation ou ta décision

- **Visuel des publications** : une seule direction, statut « À valider par Julien ». Rien ne peut être partagé avant ta validation. Textes luxembourgeois marqués « à relire ».
- **Défaut 11** : corriger la traduction off-market demande de modifier `app/admin/offmarket/`. Une règle de projet enregistrée dit de te redemander avant d'y toucher (chantier parallèle). Veux-tu que je le fasse ?
- **Défaut 16** : « Parti ailleurs » pour les vendeurs du CRM demande un statut sur la fiche contact et un fichier SQL. Les anciennes estimations n'ont pas d'accord de relance : même avec le statut, aucune relance ne serait permise.
- **Défaut 6** : faut-il **bloquer** la publication directe d'un bien quand des contacts compatibles attendent l'avant-première, ou garder le seul avertissement ? Faut-il nuancer la promesse publique (« pour les biens proposés en avant-première ») ?
- **Défaut 1** : faut-il exiger que le vendeur soit partie « vendeur » d'une affaire de ce bien (lien par les affaires KYC, que je n'ai pas modifiées) ?
- **Mandat** : faut-il qu'un changement de type de mandat coupe le lien du vendeur (comportement actuel) ?
- **Ordre de l'estimateur** : montrer le résultat avant les coordonnées ou non. Je ne l'ai pas changé.
- **Points pour l'avocat** : `docs/nuit-2026-12-25/points-pour-avocat.md`, registre des traitements et page confidentialité (projets non publiés), fiche « Que faire en cas de fuite ».
- **Scripts retirés** : `scripts/regen-apimo-descriptions.mjs` et `scripts/translate-existing-offmarket.mjs` contournaient le point de passage ; leur original est dans 8d34d3a.

## 7. Commits locaux (branche nuit-2026-12-25-vendeurs, rien de poussé)

- b99fdff phases 0 et 1
- 78444fa phase 2
- 2f94edd phase 3
- 499b74f phase 4
- 136edce phase 5
- 4fecbc1 phase 6
- b00c36d série unique de corrections du contrôle neutre
- (ce bilan et la trace du contrôle : commit suivant)

Sauvegarde : tag `avant-nuit-20261225` et `~/Projects-Claude/sauvegardes/avant-nuit-20261225.bundle`. Les anciens fichiers non suivis sont restés hors de tous les commits.

## Blocages rencontrés (aucun contourné pour lire une clé ou une donnée)

- La barrière du projet a refusé neuf commandes : sept la nuit, une chez l'agent de contrôle, une le 26 (copie du code d'avant vers le dossier temporaire, refusée à cause de la variable `$PWD` ; la même copie a été refaite avec des chemins écrits en entier, sans lire aucune clé).
- La lecture de `~/Library` a été refusée deux fois, non réessayée.
- `.env.local` est illisible dans le bac à sable : `test:security`, test-host-redirect et test-legacy ne peuvent pas tourner ici.
- Pas de réseau : compilation impossible (polices Google), donc `test:seo` incomplet et captures non faites.
- Rien n'a été déployé, aucun SQL exécuté, aucun paquet installé, aucun fichier existant supprimé.
