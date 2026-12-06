# Bilan de l'étape 0 (6 décembre 2026)

Branche `etape0-20261206`, partie du commit `83d9ef4` (branche `admin-remuneration-correctifs-2026-11`, tag `avant-etape0-20261206`). 16 commits, un par phase, plus les corrections de contrôle. Rien n'est poussé, rien n'est déployé, aucun SQL n'a été exécuté.

## Avancement par phase

### Phase 0 : sauvegarde (80 %)
- Commit de départ `83d9ef4`, branche `admin-remuneration-correctifs-2026-11`.
- Aucun fichier modifié ni non suivi au départ (`git status` vide) : il n'y avait rien à copier dans `travail-en-cours-2026-12-06-avant-etape0`.
- Tag `avant-etape0-20261206` posé.
- Bundle complet créé et vérifié (« okay »), mais dans `~/Projects-Claude/Backups-MAPA-a-deplacer/` : le dossier `~/Backups-MAPA` est interdit en écriture depuis l'environnement de travail. À déplacer (voir « Ce que Julien doit faire »).
- Branche `etape0-20261206` créée.

### Phase 1 : e-mails en panne (90 %)
- Bandeau rouge en haut de l'accueil de l'admin et de Santé du site dès 2 envois de suite en échec, ou un échec sans succès depuis plus de 24 h : « Les e-mails du site ne partent plus depuis le [date]. Motif : ... ». Chaque code est traduit en phrase claire (EAUTH : « le serveur mail refuse le mot de passe de la boîte d'envoi, il faut le mettre à jour dans IONOS puis dans Vercel »). Le bandeau disparaît dès qu'un envoi réussit.
- Compteur rouge « Demandes reçues pendant la panne » sur l'accueil : contacts, liste d'attente, estimations, demandes off-market et liste ARCOVA reçues pendant la panne, avec un lien vers chaque fiche et un bouton « J'ai traité ces demandes ». Limite : la demande est comptée parce qu'elle arrive pendant la panne (journal des envois), pas parce que son propre e-mail est relié à l'échec, car les tables de demandes ne gardent pas ce lien.
- Santé du site : « Dernière sauvegarde de la nuit réussie le [date] », lue dans le journal des tâches (`cron_runs`, tâche backup, où la sauvegarde écrit déjà son résultat), sans les lancements manuels. Bandeau rouge au-delà de 36 h.
- Bouton « Envoyer un e-mail de test » (accueil et Santé), manuel, résultat en clair.
- Tests : faux serveur SMTP local qui répond EAUTH ; le lead reste enregistré, le bandeau et le compteur apparaissent (13 sur 13).

### Phase 2 : Eléna sur Claude (90 %)
- Ordre : sujets verrouillés, recherche de biens, hors sujet, question reconnue par règles (texte exact validé, sans appel payant), puis Claude `claude-haiku-5-5`.
- Claude reçoit uniquement le contenu validé : réponses d'Eléna, questions fréquentes publiées, texte publié des pages de service (résumé et questions), liste des pages publiques, biens publiés. Il doit citer ses sources. Le code refuse toute réponse qui contient un nombre absent des sources citées (prix, surface, date, pourcentage) : il la remplace par le texte exact de l'entrée citée, ou par « pas d'information » et le formulaire de contact.
- Masquage avant tout envoi et avant tout enregistrement : [email], [téléphone], [adresse], [iban], [nom] ; testé en français, anglais et allemand.
- Limites : 500 caractères, 20 messages par conversation, 40 par jour et par visiteur (empreinte salée, l'adresse IP n'est plus gardée en clair, même dans le limiteur en mémoire), 3 dollars par jour pour Eléna. Message poli et bouton vers le formulaire de contact.
- Page admin « Questions sans bonne réponse » : question masquée, date, langue, bouton « Rédiger une réponse validée » (formulaire des questions fréquentes, page Eléna, question préremplie), bouton « C'est traité ».
- Bulle vide corrigée dans le cas restant : une réponse d'erreur sans texte (limite atteinte, erreur serveur) affichait une bulle vide ; elle affiche maintenant un message clair.
- Tests : 22 sur 22.

### Phase 3 : plus aucun Mistral (100 %)
- Import d'annonce : lecture par `claude-haiku-5-5`, traduction par `claude-sonnet-5-5`.
- Recherche intelligente : `claude-haiku-5-5`, texte masqué, valeurs revérifiées par l'analyseur.
- Reconnaissance d'Eléna : règles simples (aucun appel réseau).
- Bouton de traduction Mistral retiré ; le bouton Claude reste.
- Traduction des biens off-market à l'enregistrement : passée de Mistral à `claude-sonnet-5-5` (elle passait encore par Mistral).
- Supprimés : `lib/mistral.ts`, `lib/translate.ts`, `lib/search/mistral-fallback.ts`, l'action du bouton Mistral. Réglages admin et politique de confidentialité : Anthropic à la place de Mistral AI.
- Comment sont traduits aujourd'hui :
  - Articles du Journal : aucun outil. Julien saisit lui-même le titre, le texte et la description en anglais et en allemand dans le formulaire de l'article (admin, Journal). Rien ne passe par Mistral.
  - Pages des communes : leurs textes sont écrits en trois langues dans le code (`lib/cities.ts`) pendant les sessions de développement, puis publiés au déploiement. Aucune traduction automatique sur le site.
- La variable `MISTRAL_API_KEY` peut être retirée de Vercel.

### Phase 4 : compteur Claude et alerte (90 %)
- Chaque appel enregistre usage, modèle, jetons, coût en dollars et en euros, jamais le contenu.
- Accueil de l'admin : budget du mois restant, dépense du jour et du mois en grand, tableau par usage (Eléna, traduction, import, recherche).
- Alerte : bandeau rouge sur l'accueil (calculé à l'ouverture, indépendant de l'e-mail) et e-mail, une fois par jour au plus. Vérifiée après chaque appel enregistré, y compris après le bouton de traduction (`app/admin/properties/claude-actions.ts`, ligne 95), au plus une fois toutes les 10 minutes par instance.
- Décision à valider : un seuil minimal de 0,50 dollar a été ajouté. Sans lui, les premiers jours (moyenne à zéro), le moindre centime déclencherait l'alerte. Pour l'enlever : `OVERUSE_MIN_USD = 0` dans `lib/claude/spend.ts`.

### Phase 5 : calcul Vercel (70 %)
- Analyse complète dans `docs/vercel-quotas.md` (section étape 0).
- Appliqué :
  - Simulateur de capacité d'emprunt : passé de « rendu à chaque visite » à « cache de 30 jours », régénéré à l'arrivée d'un nouveau mois de taux. Gain estimé : environ 0,1 s de calcul par visite, soit environ 1,5 min par mois pour 30 visites par jour.
  - Vue d'une fiche de bien : 2 appels de fonction au lieu de 3 (le compteur de vues est fait dans le même appel que le suivi). Gain : environ 10 à 20 ms par fiche vue avec consentement.
- À essayer d'abord sur un déploiement de test : contrôle du site moins souvent (le plus lourd des travaux de nuit), regroupement des 4 tâches de nuit (la règle du document en prévoit 2), articles du Journal en cache, liste des biens filtrée dans le navigateur, simulateur de financement en cache, `proxy.ts` sur moins d'adresses, compression des sauvegardes au niveau 6.

### Phase 6 : sécurité des données (90 %)
- `R2_BACKUP_JURISDICTION=eu` : le client des sauvegardes utilise `https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com` ; sans la variable, rien ne change. Marche à suivre pas à pas dans `docs/sauvegarde.md`.
- `lib/security/field-crypto.ts` : AES-256-GCM, clé `FIELD_ENCRYPTION_KEY`, lié au champ ; tests aller-retour, mauvaise clé, texte modifié. Appliqué à aucune donnée.
- Historiques techniques : plus d'adresse IP ni de navigateur (révélation du contact), plus de message d'erreur de base ni de réponse Apimo (leads, mandats, ventes, off-market, suivi, lectures publiques) : code et type seulement.
- Points de sécurité remarqués, non traités (pour le chantier sécurité de l'étape 1) :
  1. L'empreinte des vues de biens (`property_views`) est calculée sans sel à partir de l'IP et du navigateur : réversible par force brute. Garder la même empreinte évite les doublons ; à changer en une fois, avec un sel.
  2. Un sel de secours est écrit en dur si `TRACKING_IP_SALT` manque : vérifier que la variable existe dans Vercel.
  3. Les anciennes lignes du journal d'Eléna (`chatbot_logs`) contiennent les questions non masquées d'avant ce chantier : prévoir une durée de conservation ou une purge (non fait, règle 9).
  4. Anthropic est une société américaine : faire valider la mention du transfert hors Union européenne dans la politique de confidentialité (données personnelles masquées avant l'envoi).
  5. Les limiteurs de débit sont en mémoire, par instance : pas de limite globale.
  6. Révélation du contact : Turnstile facultatif.
  7. Les leads sont stockés en clair : le module de chiffrement est prêt pour les futures données sensibles.
  8. Restent les failles hautes de dépendances listées dans `SECURITE-2026-11.md`, et le retrait de Sentry.
  9. L'arbre `.claude/worktrees` contient d'anciennes copies du code (958 erreurs de lint) : à nettoyer.

### Phase 7 : tri du formulaire d'annonce (85 %)
- Six parties (L'essentiel, Le bien en chiffres, Textes et traductions, Photos et vidéo, Mise en avant, Options avancées repliées) et un seul bouton Enregistrer. Les photos gardent leur enregistrement automatique et la vidéo son bouton, juste sous le formulaire.
- Appliqué exactement :
  - Accroche retirée.
  - Un seul champ « Charges locatives ».
  - Statut Brouillon ou Publié, avec « Vendu » en bandeau.
  - Classe d'isolation affichée sur la fiche publique ; GES retiré du formulaire.
  - Étiquette « Exclusivité » retirée.
  - Une seule surface principale par type, recopiée dans la colonne lue par les cartes et Google.
  - Stationnement en un seul bloc (intérieurs, extérieurs, total).
  - Listes fermées : type groupé par famille, étage.
  - Champs lus nulle part retirés de l'écran.
- SQL 44 : copie de tous les biens, puis reprise des valeurs. Les anciennes colonnes restent en base.
- Points à vérifier tranchés au plus simple :
  1. Accroche : retirée (lue nulle part sur le site) ; les valeurs restent en base et ne sont plus traduites.
  2. Surface : la surface principale du type est la seule saisie et elle est recopiée dans « surface » à l'enregistrement. Si elle est vide, l'ancienne surface de référence la préremplit.
  3. Isolation et GES : isolation affichée sur la fiche (obligatoire au Luxembourg), GES retiré.
  4. Statut et bandeau Vendu : un seul moyen, le bandeau. Ancien « Vendu » devient Publié avec bandeau Vendu (Loué pour une location), ancien « Retiré » devient Brouillon (il restait invisible, il le reste). L'interrupteur de la liste des biens reste inchangé.
  5. Exclusivité : retirée de la liste ; le mandat exclusif pose toujours l'étiquette. Une étiquette déjà enregistrée reste affichée comme « ancienne étiquette », jamais effacée.
  6. Garage : fusionné dans « Emplacements intérieurs ». Le texte de l'annonce écrit « Emplacement intérieur pour le stationnement » au lieu de « Garage pour une voiture ».
  7. Charges : un seul montant. Il est écrit dans les prestations pour une vente, dans le paragraphe du loyer pour une location (plus jamais deux fois).
  8. Transaction : toujours choisie à la création seulement (inchangé, le plus simple).
  9. Référence interne et État du bien : retirés de la création (lus nulle part).
  10. Données du modèle : inchangées ; les plus rares sont rangées dans les options avancées.
  11. Import : continue de remplir les champs masqués (sans effet visible, rien n'est perdu).
  - Disponibilité : « Disponible immédiatement » est fusionné dans la date (date vide = disponible immédiatement, comme proposé dans le document).
- Non fait : le contrôle « annonce de test enregistrée puis lue sur la fiche publique dans les 3 langues ». Il demande la base et un serveur local, impossibles ici (voir Blocages). Le comportement est couvert par des tests sans base (12 sur 12).

### Phase 8 : SEO et GEO (85 %)
- Canonique : les métadonnées sont désormais toujours dans `<head>` (réglage `htmlLimitedBots`). La liste `/biens` filtrée, rendue à chaque visite, recevait sa balise en fin de page, envoyée en flux. Cause probable du doublon signalé ; à confirmer dans Search Console (inspection d'une adresse filtrée) après le déploiement.
- Qui sommes-nous : H1 « Notre agence immobilière au Luxembourg » (« Our real estate agency in Luxembourg », « Unsere Immobilienagentur in Luxemburg ») ; la devise devient sous-titre.
- Agence et Luxembourg-Ville : entre 1 013 et 1 244 mots par langue, uniquement à partir de faits sourcés dans le dépôt ; première phrase qui, quoi, où. À relire dans `docs/textes-a-valider-etape0.md` (sources listées).
- Page auteur `/fr`, `/en`, `/de/auteur/julien-brebion` : directeur immobilier, dans l'immobilier depuis avril 2018, LinkedIn et Instagram, Person reliée à l'agence. Liens depuis le Journal, chaque article, l'agence et Qui sommes-nous.
- Titres et descriptions : 273 pages statiques et villes mesurées dans les 3 langues (`scripts/seo/measure-meta.mts`, sans build). 12 titres corrigés, 0 restant hors de 30 à 60 caractères. Toutes les descriptions entre 79 et 155 caractères. Les fiches de biens et les articles (titres tirés de la base) ne sont pas mesurés ici.

| Page | Langue | Titre avant (caractères) | Titre après (caractères) | Motif |
|---|---|---|---|---|
| /biens | fr | Tous nos biens, MAPA Property (29) | Biens à vendre et à louer au Luxembourg, MAPA Property (54) | titre court |
| /faq | de | Häufige Fragen, MAPA Property (29) | Häufige Fragen zu Immobilien in Luxemburg, MAPA Property (56) | titre court |
| /legal/cgu | en | Terms of use, MAPA Property (27) | Terms of use of the website, MAPA Property (42) | titre court |
| /legal/mentions-legales | en | Legal notice, MAPA Property (27) | Legal notice and publisher information, MAPA Property (53) | titre court |
| /legal/mentions-legales | de | Impressum, MAPA Property (24) | Impressum und Angaben zum Herausgeber, MAPA Property (52) | titre court |
| /recherches | de | Unsere aktuellen Immobiliensuchen in Luxemburg, MAPA Property (61) | Aktuelle Immobiliensuchen in Luxemburg, MAPA Property (53) | titre long |
| /services/broker-international | en | International real estate broker in Luxembourg, MAPA Property (61) | International real estate broker, Luxembourg, MAPA Property (59) | titre long |
| /services/rendement-locatif | en | Rental yield simulator (22) | Rental yield simulator, MAPA Property (37) | titre court |
| /services/rendement-locatif | de | Mietrendite-Rechner (19) | Mietrendite-Rechner, MAPA Property (34) | titre court |
| /mandats/exclusif | de | Exklusivmandat, MAPA Property (29) | Exklusiver Verkaufsauftrag in Luxemburg, MAPA Property (54) | titre court |
| /mandats/simple | fr | Mandat Simple, MAPA Property (28) | Mandat de vente simple au Luxembourg, MAPA Property (51) | titre court |
| /mandats/simple | en | Simple Mandate, MAPA Property (29) | Simple sales mandate in Luxembourg, MAPA Property (49) | titre court |

### Phase 9 : préférences dans chaque e-mail (100 %)
- Lien personnel (jeton aléatoire de 24 octets, un par adresse) en bas des accusés de réception (contacts, estimations, proposition d'avis de valeur), en texte et en HTML. Aucun lien dans les e-mails internes.
- Page `/fr`, `/en`, `/de/preferences-email/<jeton>` : rester inscrit pour tout, choisir les sujets, ou se désinscrire de tout (date enregistrée). Par défaut tout est coché. Jamais indexée, jamais suivie.
- Tous les e-mails : fond crème, texte sapin, filet cuivre, logo, version texte gardée. Remarque : le cadre intérieur est en crème clair (#FBF7EC) pour la lisibilité ; à remplacer par #F0E6CC si Julien le souhaite (`lib/email/layout.ts`).

### Phase 10 : fichier SQL unique (100 %)
`supabase/sql/44_etape0.sql` : rejouable. Il contient :
- les tables `admin_alerts`, `elena_unanswered` et `email_preferences` ;
- les fonctions par jeton ;
- `claude_usage` et `cron_runs` vérifiées ;
- les règles d'accès admin ;
- la copie des biens, le passage Vendu vers Publié avec bandeau et la reprise des champs fusionnés ;
- un tableau final OK ou MANQUANT.

Non exécuté. Contrôle statique : 6 sur 6.

### Phase 11 : contrôles (60 %)
- Types : aucune erreur.
- Lint : aucune erreur dans les fichiers touchés. 38 erreurs déjà présentes ailleurs dans le code, et 958 dans les anciennes copies `.claude/worktrees`.
- Tests :
  - les 9 suites de l'étape 0 passent (87 tests), ainsi que les anciennes suites mises à jour ;
  - sécurité : 778 sur 779, le seul échec lit l'ancienne compilation de novembre ;
  - `test-blog-seo` : 1 échec déjà présent avant le chantier ;
  - `test:types` et `test:geo` ne se lancent pas ici (le bac à sable interdit le canal de `tsx`).
- Compilation complète : non lancée, elle demande le réseau (polices Google, base Supabase).
- Contrôle visuel : non lancé (serveur local refusé, réseau nécessaire). Le script `scripts/proof-etape0.mjs` est prêt : invisible, 375, 768 et 1440 px, texte coupé, fond noir, bandeaux rouges.
- Texte coupé : plus aucun `truncate` ni `line-clamp` sur le site ni dans l'admin (sauf la page de test `test-scroll`, non publiée).

## Résultat de l'agent de contrôle neutre

Deux passages, par un agent qui n'a pas fait le travail. État après le second passage :

| Point | Résultat |
|---|---|
| 0.1, 0.3, 0.5, 0.6 | FAIT |
| 0.2 copie du travail en cours | NON FAIT : rien à copier (arbre propre), et dossier ~/Backups-MAPA interdit en écriture |
| 0.4 bundle | NON FAIT à l'emplacement demandé : bundle vérifié dans ~/Projects-Claude/Backups-MAPA-a-deplacer/ |
| 1.1, 1.3, 1.4, 1.5 | FAIT |
| 1.2 compteur | PARTIEL : comptage par période de panne, pas par e-mail réellement échoué |
| 2.1, 2.2, 2.3, 2.4, 2.5 | FAIT (réserve : seules les pages de service ont leur texte comme source, les autres pages sont des liens) |
| 3.1, 3.2, 3.3, 3.5 | FAIT |
| 3.4 | FAIT dans ce bilan |
| 4.1, 4.2, 4.4 | FAIT |
| 4.3 alerte | PARTIEL selon l'agent : seuil de 0,50 dollar non demandé. Il a aussi écrit que l'alerte n'est pas vérifiée après le bouton de traduction : c'est inexact, l'appel est présent (`claude-actions.ts`, ligne 95) |
| 5.1 | PARTIEL au second passage, complété ensuite (recherches et images ajoutées au document) |
| 5.2, 5.3 | FAIT |
| 6.1, 6.2 | FAIT |
| 6.3 console | PARTIEL au second passage (lib/data.ts), corrigé ensuite (commit 89d2bec) |
| 6.4 | FAIT dans ce bilan |
| 7 (champs et SQL) | FAIT |
| 7 points tranchés | FAIT dans ce bilan |
| 7 annonce de test lue dans les 3 langues | NON FAIT : base et serveur nécessaires |
| 8.1 | FAIT dans le code, non vérifié sur une page rendue |
| 8.2, 8.3, 8.4 | FAIT |
| 8.5 | PARTIEL : pages dynamiques tirées de la base non mesurées ; tableau dans ce bilan |
| 9.1 à 9.4 | FAIT |
| 10 | FAIT |
| Règles 1, 2, 3, 5, 6, 7, 8, 9, 10 | FAIT |
| Règle 4 (navigateur invisible) | NON FAIT : aucun contrôle visuel possible ici |
| Règle 11 (couleurs) | PARTIEL : le formulaire admin garde ses anciennes teintes (déjà là avant), cadre crème clair dans les e-mails |
| Règle 12 (texte coupé) | FAIT dans le code, non vérifié visuellement |

## Blocages rencontrés

- Écriture dans `~/Backups-MAPA` refusée par l'environnement : bundle créé ailleurs et vérifié.
- Serveur local refusé par les règles d'autorisation (copie du projet sans `.env.local`), et réseau nécessaire (polices Google, base) : pas de contrôle visuel, pas d'annonce de test lue.
- Compilation complète : demande le réseau, non lancée.
- `tsx` en ligne de commande (`pnpm test:types`, `test:geo`) : canal interdit par l'environnement.
- Aucune action interdite tentée : pas de push, pas de déploiement, pas de SQL, pas d'appel réseau réel, pas d'installation de paquet. Le projet appelle Claude sans la bibliothèque officielle (fetch direct, déjà le cas avant) : aucun paquet n'a manqué.

## Ce que Julien doit faire, dans l'ordre

0. Déplacer la sauvegarde, dans Terminal.app :
   `mkdir -p ~/Backups-MAPA && mv ~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-property-2026-12-06-avant-etape0.bundle ~/Backups-MAPA/ && git -C ~/Projects-Claude/mapa-property-nextjs bundle verify ~/Backups-MAPA/mapa-property-2026-12-06-avant-etape0.bundle`
   puis, en local : `pnpm build`, `node --import tsx scripts/security/test-security.ts`, `pnpm test:types`, `pnpm test:geo`.
1. Exécuter `supabase/sql/44_etape0.sql` dans l'éditeur SQL Supabase (fichier entier, Run) et vérifier que chaque ligne du tableau final affiche OK.
2. Variables Vercel (noms seulement) :
   - à retirer : `MISTRAL_API_KEY` ;
   - à vérifier : `ANTHROPIC_API_KEY`, `TRACKING_IP_SALT`, `NEXT_PUBLIC_SITE_URL` ;
   - à ajouter quand le chiffrement servira (fiches KYC) : `FIELD_ENCRYPTION_KEY` ;
   - à ajouter après création du bucket européen (docs/sauvegarde.md) : `R2_BACKUP_JURISDICTION`, et les nouvelles valeurs de `R2_BACKUP_BUCKET`, `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY` ;
   - mettre à jour dans IONOS puis dans Vercel : `SMTP_PASSWORD` (panne EAUTH).
3. Déploiement, une seule ligne dans Terminal.app (méthode habituelle, fusion rapide seulement, jamais `main`) :
   `cd ~/Projects-Claude/mapa-deploy-sauvegarde && git status --short && git tag avant-prod-20261206a && git merge --ff-only etape0-20261206 && git tag prod-20261206a-$(git rev-parse --short HEAD) && vercel deploy --prod && git push origin deploiement-sauvegarde etape0-20261206 avant-prod-20261206a prod-20261206a-$(git rev-parse --short HEAD)`
4. Pages à vérifier en ligne après le déploiement :
   - Admin : accueil (bandeau et compteur si la panne dure, dépense Claude), Santé du site (dernière sauvegarde de la nuit), « Envoyer un e-mail de test », Questions sans bonne réponse, une fiche de bien dans l'admin (six parties).
   - Site : /fr/agence-immobiliere-luxembourg, /fr/villes/luxembourg-ville, /fr/qui-sommes-nous, /fr/auteur/julien-brebion (et /en, /de), une fiche de bien (classe d'isolation, surface), /fr/biens?country=LU (une seule balise canonique dans le code source de la page), Eléna (une question hors base), un formulaire de contact avec une adresse personnelle (e-mail reçu, fond crème, lien de préférences), puis la page de préférences.
   - Search Console : demander l'inspection d'une adresse /biens filtrée.
   - Lancer `scripts/proof-etape0.mjs` (voir l'en-tête du fichier).

## Textes à relire

`docs/textes-a-valider-etape0.md` :
- les textes longs de l'agence et de Luxembourg-Ville, dans les trois langues, avec leurs sources ;
- le nouveau H1 de Qui sommes-nous ;
- la page auteur ;
- les messages d'Eléna ;
- les bandeaux de l'admin ;
- la page de préférences et le pied des e-mails ;
- la phrase de la politique de confidentialité sur Anthropic ;
- les titres Google modifiés.

## Journal

Entrée du 06/12/2026 dans `docs/journal-projet.md`.
