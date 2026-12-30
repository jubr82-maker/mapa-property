# Bilan des corrections du 30 décembre 2026

Branche `corrections-20261230`. Rien n'a été envoyé ni mis en ligne. Aucun SQL écrit ou modifié pendant cette mission n'a été exécuté.

« Vérifié » veut dire : contrôlé par un test ou par lecture du code. Aucune page n'a été ouverte dans un navigateur et aucun build n'a été lancé : l'aspect à l'écran et à l'impression est donc « non vérifié ».

## 1. Phase par phase

### Phase 0, départ propre : vérifié
Le fichier du SQL 88 est enregistré sans changement (1b930349). L'étiquette `avant-corrections-20261230` et la branche sont créées.

### Phase 1, Pack Vidéo : vérifié
- La grille est la même sur les pages des mandats de vente, la page Honoraires et chez Eléna, en trois langues.
- Mandat autonome : même tarif, sans publication ni publicité. Rien n'est écrit sur la déduction.
- Le SQL 89 est écrit et non exécuté. Tant qu'il ne l'est pas, Eléna peut donner l'ancienne réponse en ligne, car la base passe avant les fichiers du site.
- Test : `pnpm test:pack-video`.

### Phase 2, préavis et reconduction : vérifié
Un test compte zéro occurrence des neuf mots dans `app`, `components`, `lib`, `messages` et `public`. Ce qui reste ailleurs :

| Fichier | Mots | Raison |
|---|---|---|
| `supabase/sql/24_faq_reprise.sql`, lignes 81, 83, 85 | préavis et ses traductions | SQL déjà exécuté, non modifié. Le SQL 88 a corrigé ces réponses |
| `supabase/sql/37_elena_reponses.sql`, lignes 342, 344 | préavis et ses traductions | même raison |
| `supabase/manual/88_textes_estimation_recherche_gestion.sql`, ligne 159 | préavis | contrôle qui cherche le mot |
| `scripts/test-textes-nuit.mts`, `scripts/test-mandats-404.mts`, `scripts/test-corrections-1230.mts` | tous | tests qui vérifient leur absence |
| `scripts/output/` (quatre fichiers) | anciens textes | fichiers d'essai, exclus de git |

Les 14 jours de rétractation et les 15 jours après une mise en demeure sont restés.

### Phase 3, PDF juridiques : fait en partie
- **Vérifié :** les boutons PDF sont retirés, remplacés par « Imprimer ou enregistrer en PDF » dans les trois langues, sur les six pages juridiques. Plus aucun lien du code ne mène à un PDF juridique.
- **Non vérifié :** l'aspect de la page imprimée.
- **Impossible depuis le code :** il n'y avait aucun PDF juridique dans `public/`. Les deux PDF, `MAPA_Honoraires.pdf` et `MAPA_Mentions_Legales.pdf`, étaient servis par le stockage Supabase, dossier « Documents ». Il n'y avait donc rien à supprimer avec git, et le site ne peut pas rediriger une adresse de Supabase. Ces deux adresses peuvent encore répondre.
- La page des mentions du simulateur n'a pas de bouton d'impression : elle n'avait pas de PDF.

### Phase 4, mentions légales et dates : vérifié
- L'adresse admin@mapagroup.org apparaît deux fois par langue, suivie de « ou par le formulaire de contact ». La partie Hébergement n'a pas été touchée.
- Aucun IBAN ni BIC dans les textes des pages publiques.
- La date vient de git au moment du build. Sans git, une date fixe écrite dans le contenu est utilisée. Si la mise en ligne se fait depuis un dossier sans historique git, c'est la date fixe qui s'affiche.
- Pour une modification qui ne change pas le texte d'une page, écrire `[texte inchangé]` dans le message d'enregistrement : la date ne bouge pas.
- Les contrôles de `pnpm test:security` refusaient cette adresse. Ils l'acceptent maintenant, elle seule et sur cette page seule. Un numéro ou une autre adresse y sont toujours refusés.

### Phase 5, textes et chiffres : vérifié
- **Délais :** zéro « 24 h » ou « 48 h » dans les textes du site, les pages juridiques, Eléna, les e-mails clients, `llms.txt` et les textes écrits dans le code. Un test le vérifie. Il reste des commentaires et des noms techniques jamais affichés (par exemple `requested_24h`). « 24 heures avant », pour l'avant-première, n'est pas un délai de réponse : non modifié.
- **7 % :** « Droits d'enregistrement et de transcription ». Aucun chiffre changé.
- **Simulateur :** frais de gestion par défaut à 5 %.
- **250 km :** « jusqu'à 250 km inclus » partout.
- **Mandat de recherche :** les pourcentages ne sont plus sur les pages de présentation, ni dans les questions fréquentes, ni chez Eléna. Ils restent sur la page Honoraires et dans le lexique interne de l'admin.
- **SQL 90, ajouté :** cinq réponses d'Eléna sur l'estimation et la question « Combien coûte un mandat de recherche ? » (deux pages) auraient gardé un autre texte dans la base. Il est écrit et non exécuté.

### Phase 6, admin : vérifié, sauf l'aspect à l'écran
- **Montants :** prix HT, TVA, Total, sur trois lignes. Le mot TTC a disparu des écrans. Le taux affiché est celui de la vente : 17 % en général, ou un autre taux si la vente en a un. Pour un total de ventes à des taux différents, la ligne s'appelle seulement « TVA ».
- Dans le récapitulatif, la part de l'agent et celle de MAPA restent en HT seul.
- **Documents envoyés aux clients :** aucun document ni e-mail contenant « TTC » n'a été trouvé, aucun n'a été modifié. Dans l'admin, le libellé « Total TTC » des données de facturation à recopier s'appelle maintenant « Total ».
- **« Rafraîchir le site » :** présent aux deux endroits, réservé à l'admin connecté, inscrit au journal. Non essayé sur un vrai site.
- **Aide de la réponse et flèches grisées :** faites. L'info-bulle est aussi lue par un lecteur d'écran.

### Phase 7, baromètre : vérifié
Un groupe de moins de 5 demandes n'apparaît plus du tout. SQL 87 corrigé, non exécuté.

### Phase 8, police des titres : vérifié dans le code
Pour le visiteur : pendant le chargement, les titres s'affichent dans une police étroite proche de la vraie, donc le texte bouge moins quand la vraie police arrive. La police principale n'a pas changé. Le message « Failed to find font override values for font Big Shoulders » devrait disparaître : à constater au prochain build.

### Phase 9, Google et Meta : lecture seule
- **Ce que le site charge :** seulement Google Analytics 4, par `components/consent/ConsentGatedAnalytics.tsx`. Aucun Google Tag Manager, aucun Google Ads, aucun pixel Meta dans le code.
- **Quand :** seulement après l'accord « Statistiques ». L'accord est lu ligne 54, le script ne se charge pas sans lui lignes 86 et 87, et il est revérifié ligne 141.
- **stats.g.doubleclick.net et www.google.lu, .be, .fr, .de :** ils peuvent venir de Google Analytics, après l'accord, si l'option « Google Signals » est activée dans le compte Google. Je n'ai pas pu vérifier ce réglage.
- **connect.facebook.net et safesearchinc.com :** ils ne viennent pas du code du site. L'explication la plus probable est une extension du navigateur des visiteurs, mais ce n'est pas prouvé.

### Phase 10, tests
- 269 fichiers de test lancés, plus les types, le moteur d'estimation (16 sur 16) et l'acquisition (34 sur 34).
- Au dernier passage complet, après les corrections du contrôle neutre, 269 sur 269 ont réussi.
- Cinq fichiers réservés à Julien n'ont pas été lancés, parce qu'ils demandent les clés, le build ou la vraie base.

### Phase 11, contrôle neutre
Un contrôleur qui n'avait pas fait le travail a relu chaque phase.
- **Premier passage :** phase 2 refusée. Quatre phrases allemandes avaient un double point, et une autre une espace manquante. Il a aussi demandé des tests plus stricts et le taux de TVA sur les totaux.
- **Deuxième passage, après corrections :** phase 2 validée, ainsi que toutes les corrections. Un nouveau test cherche ces fautes de ponctuation dans tous les textes, en trois langues.
- **Sa dernière remarque,** sur un test des délais trop tolérant, a été appliquée après sa relecture : le test corrigé passe, mais le contrôleur ne l'a pas relu.
- **Réserves qui restent :** la phase 3 n'est faite qu'en partie. Le contrôle final des SQL 89 et 90 ne cherche les anciens textes qu'en français.
- **Écart du contrôleur :** deux de ses commandes contenaient un `echo`, interdit par la consigne. Aucun effet sur les fichiers.

## 2. Questions pour Julien

1. Mandat autonome : le Pack Vidéo est-il aussi déduit des honoraires si la vente se fait ?
2. Quel prix pour un appartement de plus de 150 m² ? La grille ne le dit pas.
3. Peux-tu supprimer les deux PDF dans Supabase, stockage « Documents » ? Avant, vérifie qu'aucun e-mail ou document en cours ne les utilise.
4. Les pourcentages du mandat de recherche restent sur la page Honoraires, car la consigne ne citait que les autres pages. Est-ce bien ce que tu veux ?
5. CGV, article 8 : le texte dit que les frais déjà engagés restent dus si le mandat est retiré. Est-ce compatible avec le Pack Vidéo payé à la signature ? À faire confirmer par ton avocat.
6. « Google Signals » est-il activé dans Google Analytics ? Si oui, veux-tu le garder ?
7. Chaque clic sur « Rafraîchir le site » reconstruit toutes les pages et compte dans les quotas Vercel. Cette reconstruction complète avait été retirée pour cette raison. Est-ce que cela te convient ?
8. CGV : la durée y est écrite « à partir de deux (2) mois », dans une phrase de contrat. Elle ne contredit pas le texte autorisé, je ne l'ai donc pas changée. Faut-il la remplacer ?
9. Les pages RGPD et CGV renvoient encore au bouton « Nous contacter ». Veux-tu y écrire aussi l'adresse e-mail ?

## 3. Refus et écarts

- **Recherche dans le code :** la session n'avait pas les outils Grep et Glob. Les recherches ont été faites par des agents en lecture seule qui les avaient. La protection du dépôt a refusé une recherche à l'un d'eux, trop large. Il a ensuite cherché seulement le nom d'une fonction, dans des dossiers précis.
- **Phase 3 :** ni `git rm` ni redirection, pour la raison donnée plus haut.
- **SQL 90 :** il n'était pas demandé. Sans lui, la base garderait des textes différents du site.
- **Tests existants modifiés :** plusieurs attendaient les anciens textes, prix ou libellés. Ils attendent maintenant les nouveaux. Trois défauts dataient d'avant cette mission et sont corrigés : une adresse d'exemple mal formée, la variable `DONNEES_OFFICIELLES_ESTIMATEUR` absente du document des clés, et un contrôle resté sur un ancien code.
- **Tests en lots :** `pnpm test:tout` accepte maintenant `--lot=1/6`, pour lancer les tests en plusieurs parties. Sans cette option, il lance tout comme avant.
- **Deux tests instables, plus anciens que cette mission :**
  - `test-corrections-3` cherchait « HT » dans un e-mail dont le lien contient un code tiré au hasard. Ce code contenait parfois « HT ». Corrigé : les liens ne sont plus lus.
  - `test-audit-6-documents` tire des clés au hasard et vérifie qu'elles sont reconnues. Le détecteur (`scripts/securite/controle-documents.mjs`) en laisse parfois passer une, d'un format précis et sans nom à côté. Non corrigé : c'est un vrai petit trou du détecteur, à traiter à part.

## 4. Commandes à lancer, dans cet ordre

1. `pnpm build`
2. `pnpm test:security`
3. `pnpm test:seo`
4. `pnpm test:fuites`

## 5. SQL écrits et non exécutés, à faire tester par Claude avant tout

| Fichier | Effet | Quand |
|---|---|---|
| `supabase/manual/86` (données officielles du marché, écrit la nuit du 29) | prépare une table, éteint | plus tard |
| `supabase/manual/87_barometre_demande.sql` | baromètre de la demande | plus tard |
| `supabase/manual/89_pack_video.sql` | deux réponses d'Eléna | après la mise en ligne |
| `supabase/manual/90_recherche_et_delais.sql` | sept réponses | après le 89 |

Après le 89 et le 90 : « Rafraîchir le site » dans l'admin.
