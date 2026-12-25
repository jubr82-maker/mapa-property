**RISQUES QUI RESTENT (après la série 2 du 26 décembre, rien n'est en ligne) :**
1. **Eléna peut encore laisser passer un nom.** Le nom doit alors être seul, sans formule (« je m'appelle », « Madame », « appelez »...), et être aussi un mot du site, une localité ou un mot courant. Exemples : « Weiss cherche une maison », « Mersch voudrait vendre ». Un nom inconnu seul devient « [mot] ». Deux prénoms ou noms fréquents côte à côte deviennent « [nom] [nom] ». Une faute de frappe proche d'un mot du site envoie le mot du site, jamais le nom tapé. Une détection automatique ne sera jamais sûre à 100 %.
2. **Annonces : c'est toi qui décides.** Un mot signalé mais non masqué part si tu acceptes l'aperçu. Un mot masqué d'office (mot à majuscule inconnu du site) est signalé, mais l'écran ne permet pas de le rendre à l'IA : il revient seulement chez nous au retour.
3. **Biens off-market : plus de traduction automatique.** La traduction est bloquée, faute d'écran d'accord à cet endroit. Un message clair l'annonce sur la fiche. Les versions EN et DE déjà en base sont gardées. **Import d'annonce : il ne traduit plus de lui-même.** Il faut passer par le bouton Traduire, qui demande son propre accord.
4. **Blocage prudent possible.** Le contrôle final peut refuser une question normale d'Eléna si un mot retiré revient ailleurs dans ce qui part. Je ne l'ai pas vu sur 9 questions ordinaires (essai, toutes parties), mais ce n'est pas exclu.
5. **Lien vendeur.** Si une affaire ou une fiche contact est supprimée en base, le lien disparaît avec elle, sans alerte (suppression en cascade ; aucune suppression d'affaire dans le code). L'alerte « lien coupé » n'apparaît que quand tu ouvres l'admin. Le vendeur, lui, perd l'accès dès sa visite suivante.
6. **Apimo.** La route reste appelable si les clés Apimo existent sur Vercel (NON VÉRIFIÉ). Un bien qu'Apimo crée pour la première fois est publié tout de suite, car il ne peut pas encore avoir d'avant-première.
7. **Non vérifié.**
   - Compilation : polices Google sans réseau.
   - `pnpm test:security` : `.env.local` est illisible ici. Commande à lancer toi-même : `pnpm test:security`.
   - `pnpm test:seo` complet : demande une compilation.
8. **Supposé par l'agent neutre, non vérifié.** L'e-mail « sélection » d'une avant-première ne charge que les biens publiés (`lib/email/campagnes.ts:271`). Le bien en avant-première pourrait donc manquer dans l'e-mail.

# Bilan de la mission de nuit du 25 décembre 2026 (corrections du 26, séries 1 et 2)

## 1. Tableau des 18 défauts du contrôle neutre

| N° | Défaut | État après la série 2 | Preuve |
|---|---|---|---|
| 1 | Lien vendeur à la mauvaise personne | Corrigé. Le lien est rattaché à l'affaire en cours du bien, au vendeur partie de cette affaire et au type de mandat. Aucun choix par défaut. Récapitulatif (bien, mandat, nom, e-mail) avant l'envoi. Tout est revérifié à l'envoi, e-mail compris. Mandat changé ou terminé : accès coupé et alerte. | `lib/vendeur/mandat.ts:25-65`, `lib/vendeur/gestion.ts:66-160` ; tests B de `scripts/test-serie2.mts`. VÉRIFIÉ |
| 2 | Relances avec deux « Bonjour » | Corrigé (série 1) | `scripts/test-corrections-controle.mts`. VÉRIFIÉ |
| 3 | Noms vers l'IA | Corrigé, avec le risque 1 ci-dessus. Accord serveur, formules, Eléna, contrôle final. | `lib/ia/passerelle.ts:195-196`, `lib/ia/nettoyage.ts:66-110, 220-232` ; tests A. VÉRIFIÉ |
| 4 | Page de l'alerte perdue après inactivité | Corrigé (série 1). Vrai test d'exécution du proxy ajouté. | `proxy.ts` exécuté par `test-serie2` (« défaut 4 »). VÉRIFIÉ |
| 5 | Alerte d'essai annoncée sans envoi | Corrigé (série 1) | test-alertes-telephone. VÉRIFIÉ |
| 6 | Promesse 24 h non garantie | Corrigé. Publication bloquée par toutes les voies (bouton, restauration, formulaire, Apimo, import en brouillon). « Publier quand même » demande le mot PUBLIER et laisse une trace au journal. | `app/admin/properties/actions.ts:132-170, 910`, `app/api/cron/apimo-sync/route.ts:172` ; tests C, exécution réelle. VÉRIFIÉ |
| 7 | Restauration contourne l'attente | Corrigé (série 1) | test-acquereurs, test-serie2 C1-C2. VÉRIFIÉ |
| 8 | 24 h comptées du lancement | Corrigé (série 1) | test-acquereurs. VÉRIFIÉ |
| 9 | Faux zéro dans l'espace vendeur | Corrigé (série 1) | test-espace-vendeur. VÉRIFIÉ |
| 10 | Adresse exacte pas obligatoire | Corrigé. Il faut un numéro et un nom collé au mot de voie. « Belair 2 », « 12 an Mamer », « rue 12 Luxembourg », « Wee 1 Mersch » sont refusés. Même règle à l'écran et sur le serveur. | `components/forms/estimate-questionnaire-logic.ts:213`, `app/api/estimate/route.ts:649` ; route exécutée dans le test D1. VÉRIFIÉ |
| 11 | Traduction off-market bloquée sans message | Corrigé (message seulement, comme autorisé) | `app/admin/offmarket/[id]/edit/page.tsx:52`, test D4. VÉRIFIÉ |
| 12 | Fiche acquéreur sans délai ni village | Corrigé, pour les contacts créés depuis l'avant-première après le SQL 68 | `lib/crm/avant-premiere.ts:82`, `app/admin/contacts/[ref]/page.tsx:63` ; test D2. VÉRIFIÉ |
| 13 | Texte réseau non enregistré partageable | Corrigé (série 1) | test-reseaux. VÉRIFIÉ |
| 14 | Notification de publication manquée | Corrigé (série 1) | test-reseaux. VÉRIFIÉ |
| 15 | « Zimmer », « klein » masqués | Corrigé. Dans une annonce, ils sont seulement signalés. Chez un visiteur, ils sont gardés, sauf en paire de noms. | test A4. VÉRIFIÉ |
| 16 | « Parti ailleurs » limité | Corrigé. Statut sur la fiche contact vendeur ou bailleur. Relance proposée à 3 puis 6 mois, seulement si le contact a donné son accord et n'est pas désinscrit. Rien ne part sans ta validation. SQL 68. | `lib/crm/vendeurs-crm.ts`, test D3. VÉRIFIÉ |
| 17 | Garde de la passerelle partielle | Corrigé. Le contrôle final examine toutes les chaînes envoyées : texte brut, suites de trois mots du texte d'origine, mots et adresses retirés, e-mails et téléphones. | `lib/ia/passerelle.ts:142-185`, tests A6 et « neutre A-4 ». VÉRIFIÉ |
| 18 | Visite passée, SQL 66, noms LB | Corrigé (série 1) | VÉRIFIÉ |

## 2. Synchronisation Apimo : est-elle active ?

- En-tête du fichier `app/api/cron/apimo-sync/route.ts:3-6` : « DESACTIVE le 2026-09-03 ». VÉRIFIÉ.
- `vercel.json` ne déclare que `/api/cron/daily` et `/api/cron/backup`. VÉRIFIÉ.
- Aucun autre code n'appelle cette route ; `NOTES_APIMO_CRON_DESACTIVE.md` confirme la désactivation. VÉRIFIÉ.
- Elle reste appelable à la main, avec `CRON_SECRET`, si les trois clés `APIMO_*` existent (`lib/apimo/client.ts:22-27`). Leur présence sur Vercel est NON VÉRIFIÉE.
- Elle peut publier un bien (`lib/apimo/mapper.ts:161-169`). Désormais, un bien qui attend son avant-première garde son état hors ligne : la route a été exécutée dans un test avec une fausse réponse Apimo. VÉRIFIÉ.
- Elle n'a pas été supprimée.

## 3. Tests : échoue avant, réussit après

`scripts/test-serie2.mts` (32 tests) :

| Code | Résultat |
|---|---|
| Commit 1935ac1 (copie) | 3 OK, 29 ECHEC |
| Après la série 2 | 32 OK, 0 ECHEC |

Les 3 qui réussissent déjà sur 1935ac1 sont expliqués :
- « B5, actions refusées hors session admin » : la protection existait déjà.
- « défaut 4 » : corrigé à la série 1. Le test d'exécution a été ajouté comme demandé.
- « neutre A-1, Claire Lang » : cette fuite n'existait pas sur 1935ac1. Elle venait de cette série (règle A4 : ne plus masquer les mots courants qui sont aussi des noms). L'agent neutre l'a trouvée, elle est corrigée.

Défauts 4 et 6 : vrais tests d'exécution, sans lecture du code.
- Défaut 4 : `proxy.ts` exécuté avec une fausse session expirée.
- Défaut 6 : actions serveur du bouton, de la restauration et de « Publier quand même » exécutées, puis route Apimo exécutée.
- Autres exécutions réelles : action du bouton Traduire, route `/api/estimate`, `askClaude` et la recherche avec le corps réellement envoyé.

Tests existants adaptés à l'accord exigé (sinon ils réussissaient « à vide » ou échouaient) :
- test-corrections-controle, test-passerelle-ia, test-chantier2a-versia ;
- admin/test-correction-claude, test-listing, test-etape0-sans-mistral, test-espace-vendeur.

## 4. Résultats réels des commandes (26 décembre, série 2)

| Commande | Résultat |
|---|---|
| `npx tsc --noEmit -p .` | sortie 0, aucune erreur. VÉRIFIÉ |
| eslint sur les fichiers modifiés et nouveaux | 0 erreur, 5 avertissements. 4 existaient déjà sur 1935ac1 ; le 5e est une variable écartée exprès dans `lib/vendeur/mandat.ts:42`. VÉRIFIÉ |
| `scripts/test-serie2.mts` | 32 OK, 0 ECHEC. VÉRIFIÉ |
| Tests liés (20 fichiers : IA, Eléna, recherche, import, listing, vendeurs, acquéreurs, estimateur, réseaux, espace vendeur) | 20 sur 20 réussis. VÉRIFIÉ |
| Suite complète (130 fichiers `test-*.mts`) | 110 réussis, 20 en échec. Les 20 échouaient avant cette série : 16 échouent aussi sur 1935ac1 (liste ci-dessous) et 4 viennent du bac à sable. VÉRIFIÉ |
| `pnpm test:seo` | sortie 1 : 9 réussis, 15 échoués, faute de compilation (`.next` sans BUILD_ID). NON VÉRIFIÉ |
| `pnpm test:security` | NON VÉRIFIÉ. Je n'ai pas lu `.env.local` et je n'ai rien contourné. Commande : `pnpm test:security` |
| Compilation `pnpm build` | NON VÉRIFIÉE |

Les 4 échecs dus au bac à sable :
- test-host-redirect et test-legacy : `.env.local` illisible (EPERM).
- test-person : compilation absente.
- test-etape1c-menu : compare `package.json` à un ancien commit ; `package.json` est inchangé sur cette branche (`git diff 1935ac1 -- package.json` vide).

### Les 16 échecs anciens (non réparés ce soir)

| Test | Cause (première erreur) | Gravité |
|---|---|---|
| test-chantier2b-affaires | cherche dans les actions des motifs de code (`estDans(LANGUES`, `langueAutorisee`) dont la forme a changé | Faible (test de forme) |
| test-chantier2b-contacts | clés `t("...")` cherchées dans `admin_contacts` alors que certaines viennent d'un autre espace ; quelques clés peut-être vraiment absentes (`erreur.ecriture`, `prix_vente`...) | Moyenne (un libellé brut pourrait s'afficher) |
| test-chantier2b-dossier | libellés `admin_listes` absents en fr, en, de | Moyenne |
| test-confort-visuel | 5 contrôles : montants formatés à la main, `<table>` hors AdminTable, `<th>`, espaces insécables dans les messages, 53 mots composés hors TexteEntier (53 comme sur 1935ac1) | Faible (présentation) |
| test-date-field | un `type="date"` dans `app/admin/conformite/parcours/_components/QuestionView.tsx` | Faible |
| test-documents-exacts-kyc | le dossier ne pointe plus vers `#controles` de la fiche sous la forme attendue | Moyenne (KYC, à vérifier) |
| test-donnees-fictives | des fichiers locaux non suivis (`scripts/captures-2b/`, `scripts/output/`) contiennent des noms et e-mails hors forme fictive | Moyenne (à vérifier qu'aucune donnée réelle n'y est) |
| test-etape1-documents | `KYC_OFFLINE_KEY` absente de `rotation-des-cles.md` ; `.env.local` illisible ici | Moyenne (documentation de sécurité incomplète) |
| test-etape1c-fiche | compare le formulaire et l'action à une version figée | Faible (test figé) |
| test-etape1-portes | « Unexpected token '{' » en lisant les 15 pages : le test ne prouve plus la garde de ces pages | Moyenne |
| test-etape1d-fiche | compare `app/admin/properties/actions.ts` à une version figée | Faible (test figé) |
| test-faq | `queryPropertiesWithCover` lève l'erreur au lieu de ne pas la mettre en cache | Moyenne |
| test-regles-controle | attend la classe `w-[6.5rem] shrink-0` dans un composant | Faible |
| test-etape1-journal | libellés absents pour `imports_contacts` et `crm_contacts` en trois langues | Faible |
| seo/test-city-attach | attend la clé de cache `city-properties-v2` dans `lib/data.ts` | Faible (test figé) |
| seo/test-correctifs-controle | « clé de cache : ville résolue » | Moyenne (cache SEO) |

## 5. Contrôle neutre de la série 2 (une seule relecture, une seule passe de correction)

L'agent a cherché à faire sortir des noms et à envoyer un lien au mauvais vendeur. Ce qu'il a prouvé par un essai, et ce qui a été fait :

**Corrigé, avec un test « neutre » dans `test-serie2` :**
- **A-1 (sérieux)** : « Claire Lang here », « Pierre Weiss cherche » partaient en clair. Ces paires de noms deviennent maintenant « [nom] [nom] ».
- **A-2 (important)** : formules non reconnues chez le visiteur. Désormais reconnues : « mr », « Hr. », « Fr. », « Madam », « Mister », « Här », « Madamm », « je m appelle », « Mein Name lautet », « nom de famille », « ask », « landlord », « Besitzer », « de la part de », « Signé », les particules (« de Wiltz », « d'Wiltz »), et une formule corrigée d'une faute de frappe.
- **A-3 (important)** : adresses avec côte, route, place, Grand-Rue ou « Strasse » en deux mots, et arobase « chez ... point lu ». « Place de parking » reste lisible.
- **A-4 (moyen)** : un texte brut tronqué recollé par un futur appel passait. Il est maintenant refusé : aucune suite de trois mots du texte d'origine absente du texte nettoyé ne peut partir.
- **A-5 (moyen)** : formules en/de/fr d'annonce manquantes (Kontakt, Ansprechpartner, Verkäufer, Vermieter, Landlord, ask, Joignez, Téléphonez à, Interlocuteur...).
- **A-6 (faible)** : « Keller » et « olivier » sont gardés et signalés. Tout masquage d'office est signalé sur l'écran d'aperçu.
- **A-7 (faible)** : remplacer un nom masqué demande un nouvel accord.
- **B-1 (moyen)** : l'e-mail montré dans le récapitulatif est comparé à celui de la fiche au moment de l'envoi. S'il a changé, rien ne part.
- **B-2 (faible)** : une demande du vendeur ne se confirme plus après la fin du mandat.
- **B-4 (faible)** : une demande ne dépend plus du rôle « Vendeur » sur la fiche ; c'est la partie de l'affaire qui compte.
- **D-1 (moyen)** : adresses refusées : « 12 an Mamer », « 3 im Zentrum », « 1 bei Luxembourg », « rue 12 Luxembourg », « Wee 1 Mersch », « Val 4 Hesperange », « Ring 5 Strassen ».
- **D-4 (faible)** : tout refus de la passerelle affiche « traduction bloquée » sur la fiche off-market.

**Non corrigé, noté :**
- B-3 : suppression en cascade sans alerte (risque 5).
- Bandeau off-market en couleurs Tailwind `amber`, comme le bandeau « créé » voisin en `emerald` (seul le message était autorisé dans ce dossier).
- Point C supposé sur `lib/email/campagnes.ts:271` (risque 8).

Détail dans `controle-neutre.md`.

## 6. Ce qui part aujourd'hui vers les IA

1. Un seul point de passage, `lib/ia/passerelle.ts`, pour Eléna, la recherche, la traduction et l'import. Un test échoue si un appel le contourne. VÉRIFIÉ.
2. Textes d'annonce (traduction, import) : l'écran « Voici exactement ce qui part vers l'IA » montre le texte nettoyé et les mots signalés. Tu peux masquer un mot d'un clic. Rien ne part sans « J'accepte d'envoyer ce texte ». L'accord est signé par le serveur, vaut 15 minutes et ne vaut que pour ce texte précis, valeurs masquées comprises (`lib/ia/accord.ts`). Un traitement sans accord est refusé avec un message clair. VÉRIFIÉ.
3. Eléna et la recherche (aucun accord possible pour un visiteur) :
   - retirés : e-mails, téléphones, IBAN, adresses, cadastre, dates de naissance, noms annoncés et paires de noms ;
   - un mot inconnu du site devient « [mot] » ;
   - un passage encore douteux devient « [passage retiré] ». VÉRIFIÉ.
4. Contrôle final sur tout ce qui part, quel que soit l'appel. VÉRIFIÉ.
5. Le journal garde la date, la fonction, les noms de champs et le coût, jamais le contenu (SQL 62).

## 7. Fichiers SQL à exécuter, dans l'ordre

Tous sont dans `supabase/manual`, en transaction, avec seulement des ajouts et un retour arrière en fin de fichier. Le code fonctionne sans eux.

1. **62_ia_champs_envoyes.sql** : 2 lignes OK.
2. **63_alertes_notifications.sql** : 6 lignes OK.
3. **65_vendeurs_relances_prix.sql** : 5 lignes OK.
4. **66_publications_reseaux.sql** : 3 lignes OK.
5. **67_espace_vendeur.sql** (modifié le 26, jamais exécuté) : lien rattaché à l'affaire (`affaire_id`), motif de coupure, alerte vue. 8 lignes OK.
6. **68_vendeurs_crm_et_recherche.sql** (nouveau) : statut « Parti ailleurs » du CRM, relances décidées, délai et villages des acquéreurs. 4 lignes OK.
7. **64_rappels_planifies.sql**, en dernier : seulement APRÈS la mise en ligne du code et après avoir rangé le secret dans le coffre Vault de Supabase sous `alertes_cron_secret`. 5 lignes OK.

## 8. Clés à créer (noms exacts)

- `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` : à générer avec `node scripts/generer-cles-vapid.mjs`, puis à mettre dans Vercel.
- `ALERTES_CRON_SECRET` : 32 caractères aléatoires au moins, à mettre dans Vercel ET dans Vault sous `alertes_cron_secret`.
- `MAPA_ALERTE_RELAIS_EMAIL` : adresse de Frédéric pour le relais d'une alerte restée sans réponse.
- L'accord IA utilise une clé déjà présente (`SUPABASE_SERVICE_ROLE_KEY`, sinon `CRON_SECRET`). Sans aucune des deux, aucun accord n'est possible et rien ne part.

## 9. Parcours d'essai à faire toi-même

1. Lance la ligne Terminal en fin de bilan et note les résultats.
2. Exécute les SQL 62, 63, 65, 66, 67, 68 et vérifie chaque tableau de contrôle. Après la mise en ligne, exécute le 64.
3. Traduction : sur un bien, clique Traduire. L'aperçu s'affiche. Masque un mot, puis accepte. Modifie ensuite la description : l'aperçu doit se fermer et un nouvel accord est demandé.
4. Espace vendeur : crée une affaire de vente avec « Client Exemple 1 » comme partie vendeur, puis « Préparer le lien ». Vérifie le récapitulatif (bien, mandat, nom, e-mail), puis crée et envoie le lien. Passe l'affaire en « acte signé » : l'alerte « lien coupé » doit apparaître, et le lien ne s'ouvre plus.
5. Avant-première : pendant l'attente, Publier et Restaurer sont refusés. Écris PUBLIER dans « Publier quand même » : le bien est publié et une ligne apparaît au journal.
6. Estimateur : « Belair 2 » et « 12 an Mamer » sont refusés ; « 1 rue de l'Exemple » est accepté.
7. Contact vendeur : « Parti ailleurs », puis vérifie la page Vendeurs.
8. Off-market : enregistre un bien, le message « traduction bloquée » doit s'afficher.
9. Eléna : « Bonjour, je m'appelle Zorbax Quintillon » ; le nom ne doit apparaître nulle part dans le journal.

## 10. Ce qui attend ta décision

- **Traduction off-market** : veux-tu le même écran d'accord que pour les biens (modification de `app/admin/offmarket/`) ?
- **Mot masqué d'office** : veux-tu pouvoir le rendre à l'IA depuis l'aperçu ?
- **Ordre de l'estimateur** : non modifié, comme demandé.
- **Visuel des publications**, **points pour l'avocat** : inchangés depuis le bilan précédent.

## 11. Commits locaux (branche nuit-2026-12-25-vendeurs, rien de poussé)

- b99fdff, 78444fa, 2f94edd, 499b74f, 136edce, 4fecbc1 : phases 0 à 6.
- b00c36d : série 1 de corrections ; 1935ac1 : bilan de la série 1.
- Série 2 : commits suivants.

Sauvegardes :
- tag `avant-serie2-20261226` et `~/Projects-Claude/sauvegardes/avant-serie2-20261226.bundle` (vérifié) ;
- plus anciens : tag `avant-nuit-20261225` et son bundle.

Les anciens fichiers non suivis sont restés hors de tous les commits.

## Blocages rencontrés (aucun contourné)

- La barrière du projet a refusé 11 commandes en tout :
  - 9 avant la série 2 ;
  - le 10e : une commande `node -e` contenant un motif entre accolades, refusée comme « motif vers le coffre » ;
  - le 11e : une recherche dans les scripts de test qui contenait des termes de chargement de fichiers de clés.

  Aucune n'a été relancée sous une autre forme. Les recherches suivantes ne portaient que sur les appels réseau.
- Le contrôle de pré-commit du projet a refusé le premier commit de la série 2. Il prenait pour une clé Anthropic la valeur factice de 23 caractères « cle-de-test-sans-valeur », donnée à `ANTHROPIC_API_KEY` dans `scripts/test-serie2.mts`. Ce n'était pas une vraie clé. Je l'ai remplacée par « cle-test », comme le demande le message du contrôle, puis j'ai relancé le commit. Le contrôle a ensuite accepté le commit sans autre remarque.
- `.env.local` est illisible dans le bac à sable : `test:security`, test-host-redirect et test-legacy ne peuvent pas tourner ici.
- Pas de réseau : la compilation est impossible (polices Google), donc `test:seo` est incomplet.
- Rien n'a été déployé, aucun SQL exécuté, aucun paquet installé, aucun fichier existant supprimé.

## Ligne pour Terminal.app

Vérifié dans `package.json` :
- `build` = `next build` : aucune étape avant ou après, pas d'envoi Sentry (`withSentryConfig` absent de `next.config.ts`). Il télécharge seulement les polices Google.
- `test:security` = lecture locale de fichiers, sans appel réseau.
- `test:seo` = Playwright sur un serveur en mémoire (127.0.0.1).

Aucun de ces scripts ne publie ni n'envoie quoi que ce soit.

```
cd ~/Projects-Claude/mapa-property-nextjs && pnpm build && pnpm test:security && pnpm test:seo
```
