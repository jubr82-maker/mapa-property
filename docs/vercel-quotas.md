# Quotas Vercel (offre Hobby)

Mis en place le 23/10/2026 (tag `sauvegarde-avant-optim-vercel-2026-10-23` pour l'état précédent). But : rester durablement sous chaque limite gratuite.

## Ce qui consomme

- **Écriture ISR** : chaque régénération d'une page écrit son HTML, son RSC et ses segments. Elle a lieu quand le délai de secours expire (à la visite suivante) ou après un `revalidatePath` / `revalidateTag`.
- **Transfert depuis l'origine** : chaque page servie par une fonction ou régénérée. Le poids de la page compte directement.
- **Transformations d'images** : une par image, largeur, format et qualité, à la première demande, puis en cache 31 jours.
- **CPU actif** : rendu des pages dynamiques et des régénérations.

## Règles à respecter

1. **Pages publiques : secours de 30 jours** (`export const revalidate = 2592000`, et la même valeur dans les `unstable_cache`). Jamais de minuterie courte (1 h, 1 jour). Le contenu se rafraîchit à l'enregistrement dans l'admin.
2. **Revalidation ciblée seulement** (`lib/revalidate-property.ts`) :
   - pour un bien : sa fiche dans les 3 langues, sa ville (ancienne et nouvelle, étiquette `city-properties:<ville>`), la liste des biens, le sitemap ;
   - l'accueil seulement si le bien est mis en avant ;
   - les « biens similaires » seulement sur les fiches qui le montrent ;
   - FAQ, recherches et blog : seulement les pages concernées.
3. **Ne jamais réintroduire** :
   - `revalidatePath("/", "layout")` ni `revalidatePath("/[locale]", "layout")` ;
   - le motif de route `revalidatePath("/[locale]/villes/[ville]", "page")`, qui revalide toutes les villes à la fois ;
   - une minuterie courte ;
   - `experimental.inlineCss`, qui double le CSS dans chaque page et chaque fichier RSC.
4. **Aucune revalidation** pour les actions sans contenu public : lead, estimation, liste d'attente, suivi, Santé, connexion admin.
5. **Adresses inconnues, paramètres et filtres : aucune entrée ISR.** Les identifiants inconnus passent par la 404 dynamique (`proxy.ts`) et `mandats/[type]` est fermé (`dynamicParams = false`). `robots.txt` bloque `/admin`, `/api`, les paramètres de suivi (utm, gclid, fbclid, msclkid) et les filtres de `/biens`.
6. **Traductions** : la mise en page n'envoie au navigateur que `chatbot`, `contact`, `cookies`, `nav` et `rgpd`. Chaque page ajoute les siennes avec `withPageMessages` (`components/i18n/withPageMessages.tsx`). Le test `scripts/seo/test-client-messages.mts` vérifie qu'il n'en manque aucune.
7. **Images** :
   - format webp seul, qualité 75, cache de 31 jours ;
   - largeurs `deviceSizes` [640, 828, 1080, 1200, 1920] et `imageSizes` [64, 128, 256, 384] ;
   - un `sizes` juste sur chaque `<Image>` responsive ;
   - logos, icônes et petites images décoratives en `unoptimized`.
   - Jamais d'image non dimensionnée.
8. **Aucun appel périodique** :
   - pas de polling ni de `setInterval` réseau ;
   - deux tâches par jour au plus (`vercel.json`), PageSpeed une fois par jour au plus ;
   - le bouton « Mesurer maintenant » reste manuel.
9. **Fichiers statiques** : `Cache-Control: public, max-age=31536000, immutable`. Un fichier de `public/` que l'on remplace doit changer de nom, sinon l'ancien reste en cache un an.

## Exceptions connues

- **Pages rendues à chaque visite**, sans cache CDN, comme avant le 23/10/2026 :
  - `/biens`, qui lit les filtres de l'adresse ;
  - `recherches/[reference]`, qui n'a pas de `generateStaticParams`. Pour la passer en ISR, il faudrait d'abord que `proxy.ts` refuse les références inconnues, sinon chaque 404 créerait une entrée ISR.
  - `blog/[slug]` est en ISR depuis l'étape 1.
- **Contenu et couleurs du CMS** (étiquettes `site-content`, `site-design-tokens`) : un enregistrement régénère toutes les pages. C'est nécessaire, parce que ces textes et couleurs apparaissent partout. Il vaut donc mieux grouper ces modifications.

## Consommation estimée après correction

Mesures sur le build (318 pages publiques) :

- **Pages ISR** : 238 pages à 1 h et 6 à 1 jour avant, 244 pages à 30 jours après. 80 pages restent statiques.
- **Poids moyen d'une page** (HTML, RSC et segments) : 1 093 Ko avant, 300 Ko après (moins 73 %). Le CSS intégré à fr.html passe de 114 Ko à 0.
- **Variantes par image** : 13 largeurs en 2 formats, soit 26, avant ; 9 largeurs au plus en webp seul après.

Estimations par jour, à fréquentation égale. « Avant » correspond aux 30 derniers jours divisés par 30. Hypothèse : ISR facturé par tranche de 8 Ko.

| Ressource | Avant | Après (estimé) | Cible |
|---|---|---|---|
| Écritures ISR | 11 200 | 800 à 1 300 | moins de 1 500 |
| Transfert depuis l'origine | 326 Mo | environ 90 Mo | moins de 100 Mo |
| Transformations d'images | 123 | 45 au plus | moins de 60 |
| Lectures ISR | 18 600 | environ 5 000 | moins de 20 000 |
| CPU actif | 4,3 min | environ 1,5 min | moins de 4 min |
| Écritures du cache d'images | 930 | environ 330 | limite de 3 300 |
| Requêtes CDN | 6 600 | environ 6 600 | limite de 33 000 |
| Appels de fonctions | 4 800 | environ 4 000 | limite de 33 000 |

**Écritures ISR.** Le délai de secours régénère au plus 244 pages en 30 jours, soit environ 300 unités par jour. Chaque modification d'un bien ajoute environ 480 unités : une quinzaine de pages, et seulement celles qui sont visitées ensuite. La cible tient jusqu'à 2 modifications de bien par jour en moyenne. Un jour de saisie importante la dépasse ponctuellement, sans risque sur la moyenne du mois.

**À surveiller dans Vercel**, rubrique Usage, une semaine après la mise en ligne : les écritures ISR et le transfert depuis l'origine, qui ont le moins de marge.

## Étape 0 (06/12/2026) : calcul actif

Constat de Julien : 2 h 56 de calcul actif sur les 4 h autorisées en 30 jours (offre gratuite), soit environ 5 min 50 s par jour. Au-delà, Vercel peut mettre le site en pause.

Rappel : sur Vercel, seul le temps où le processeur travaille est compté. L'attente d'une réponse (base Supabase, API Claude, serveur mail) ne coûte presque rien. Ce qui coûte : rendre une page HTML, compresser ou chiffrer, analyser du texte.

### Ce qui consomme (analyse du code)

| Source | Quand | Poids estimé |
|---|---|---|
| `proxy.ts` | chaque adresse de page (hors fichiers, `/api`, `/_next`), y compris les pages servies depuis le cache ; recherche du bien pour `/biens/<adresse>` | faible par appel, mais le plus fréquent |
| `/biens` (filtres dans l'adresse) | chaque visite | moyen |
| `blog/[slug]` | chaque visite (pas de cache) | moyen, **corrigé à l'étape 1** |
| `services/simulateurs/financement` | chaque visite (lit les paramètres de l'adresse) | moyen |
| `recherches/[reference]` | ISR 30 jours (`revalidate`), mais sans `generateStaticParams` : chaque référence est rendue à sa première visite, puis servie depuis le cache | faible |
| Images (`next/image`) | une transformation par image, largeur et format à la première demande, puis 31 jours de cache (règle 7) ; aucune génération d'image de partage à la volée | faible |
| `services/capacite-emprunt` | chaque visite (`force-dynamic` sans raison) | moyen, **corrigé** |
| Contrôle du site (`/api/cron/controle-site`, 02:00) | chaque nuit, jusqu'à 270 s ; visite les pages du site, ce qui fait aussi travailler `proxy.ts` et les pages dynamiques | le plus lourd des tâches de nuit |
| Contrôle Google (03:00) | chaque nuit, jusqu'à 270 s, surtout de l'attente réseau | moyen |
| Sauvegarde (01:00) | chaque nuit : export, compression, chiffrement | moyen |
| Tâche quotidienne (05:00) | rapports, mesure PageSpeed, taux BCE, purge | faible |
| Suivi des visites (`/api/track`, `/api/track-view`) | à chaque page vue avec consentement ; 3 appels sur une fiche de bien | faible par appel, fréquent, **réduit** |
| Eléna, recherche intelligente, import | à chaque message ou clic ; surtout de l'attente de Claude | faible |
| PDF (avis de valeur, exports) | admin seulement, à la demande | faible |
| Pages de l'admin | à chaque ouverture (rendu à la demande, normal) | faible |

### Réductions appliquées

| Changement | Avant | Après | Gain estimé |
|---|---|---|---|
| `services/capacite-emprunt` : `force-dynamic` remplacé par ISR 30 jours, régénérée par `lib/pilotage/bce.ts` (RATE_PAGES) à l'arrivée d'un nouveau mois de taux | rendu complet à chaque visite, 3 langues | servie depuis le cache, au plus 3 régénérations par mois | environ 0,1 s de calcul par visite évitée ; avec 30 visites par jour, environ 1,5 min par mois |
| Vue d'un bien comptée dans `/api/track` (événement `property_view`) au lieu d'un appel séparé à `/api/track-view` | 3 appels de fonction par fiche vue (page_view, property_view, track-view) | 2 appels | 1 appel de moins par fiche vue avec consentement, environ 10 à 20 ms chacun ; `/api/track-view` reste en place pour les pages déjà ouvertes |

Aucune régression visible pour le visiteur : même contenu, même compteur de vues (même empreinte, mêmes doublons refusés), même consentement.

### À essayer d'abord sur un déploiement de test (non fait)

1. **Contrôle du site moins souvent**. Fait à l'étape 1 (une fois par semaine), voir plus bas.
2. **Règle n° 8 de ce document** : 2 tâches de nuit au plus dans `vercel.json`. Fait à l'étape 1, voir plus bas.
3. **`blog/[slug]` en ISR**. Fait à l'étape 1, voir plus bas.
4. **`/biens` en page statique avec filtres côté navigateur** : la liste des biens publiés est petite ; les filtres pourraient s'appliquer dans le navigateur. Changement important de la page, à tester.
5. **`services/simulateurs/financement`** : lire les paramètres de l'adresse dans le navigateur pour servir la page depuis le cache.
6. **`proxy.ts`** appliqué à moins d'adresses. Fait à l'étape 1, voir plus bas.
7. **Sauvegarde** : compression au niveau 6. Fait à l'étape 1, voir plus bas.

À surveiller dans Vercel, rubrique Usage, « Fluid Active CPU », une semaine après la mise en ligne.

## Étape 1 (07/12/2026) : réductions appliquées

Un commit par réduction. Pour en annuler une seule : `git revert <commit>` (le titre du commit commence par « Etape 1, phase 9 »), puis redéployer. Les gains sont des **estimations** faites en lisant le code, sauf mention contraire : le vrai chiffre se lit dans Vercel, une semaine après.

### 1. Sauvegarde compressée au niveau 6

- **Avant** : niveau 9. **Après** : niveau 6. Les anciennes sauvegardes se relisent comme avant.
- **Mesure faite sur un Mac**, avec 10,6 Mo de données inventées : 130 ms au niveau 9, 55 ms au niveau 6, fichier 2,4 % plus gros.
- **Gain estimé** : la moitié du calcul de compression, soit quelques secondes par mois. C'est petit.
- **À vérifier** : le lendemain, Santé du site affiche la sauvegarde de la nuit réussie, avec une taille proche de la veille.

### 2. Deux tâches de nuit au lieu de quatre

- **Avant** : sauvegarde (01:00), contrôle du site (02:00), contrôle Google (03:00), tâche quotidienne (05:00). **Après** : sauvegarde puis contrôles (01:00), tâche quotidienne (05:00).
- La sauvegarde passe toujours en premier et écrit son résultat avant le reste. Les contrôles utilisent le temps qui reste, 270 secondes au plus au total. Un contrôle non fini reprend la nuit suivante, au même endroit.
- **Gain estimé** : deux démarrages de fonction en moins par nuit (quelques secondes par nuit), et surtout une limite : les contrôles ne peuvent plus occuper que 270 secondes par nuit au lieu de 540. C'est du temps d'horloge, dont une petite partie seulement est du calcul compté.
- **À vérifier** : dans Vercel, Settings, Cron Jobs, il reste 2 tâches. Le lendemain, Santé du site, journal des tâches : une ligne « backup » réussie, puis « controle_site » ou « controle_google ». Le détail « paused » avec un compteur est normal.
- Les anciennes adresses `/api/cron/controle-site` et `/api/cron/controle-google` existent toujours en secours, protégées par `CRON_SECRET`.

### 3. Contrôle du site une fois par semaine

- **Avant** : chaque nuit, toutes les pages du site étaient relues. **Après** : une fois par semaine. Google est toujours interrogé chaque nuit, sauf la nuit du contrôle du site si le temps manque.
- **Gain estimé** : 26 relectures de moins par mois. Chacune demande plusieurs centaines de pages au site et analyse leur contenu. Avec 30 à 60 secondes de calcul par relecture, cela fait **13 à 26 minutes par mois**. C'est la plus grosse réduction de la liste, et la moins sûre : le code ne dit pas combien de calcul une relecture consomme vraiment.
- **Ce qu'on perd** : une page cassée est signalée en 7 jours au plus au lieu de 1. Après un changement important, lancer le contrôle à la main : admin, Contrôle Google, « Lancer le contrôle maintenant ».
- **Réglage** : `CONTROLE_SITE_EVERY_DAYS` dans `lib/pilotage/config.ts` (1 = chaque nuit).
- **À vérifier** : dans Santé du site, « controle_site » apparaît une nuit par semaine (deux nuits de suite si le passage a été coupé), « controle_google » les autres nuits.

### 4. Articles du Journal en cache

- **Avant** : chaque visite d'un article lisait la base deux fois et refabriquait la page. **Après** : l'article est fabriqué à sa première visite, puis servi depuis le cache pendant 30 jours.
- **Ce qui le rafraîchit** : enregistrer l'article, ses questions fréquentes ou la fin d'article standard. Changer le titre, l'adresse, la commune, la date ou la publication rafraîchit aussi le bloc « articles liés » des autres articles. Corriger seulement le texte ne touche que l'article.
- **Adresse d'article inconnue** : page « introuvable » fabriquée à la demande, jamais gardée en cache (`lib/published-blog-slugs.ts`, appelé par `proxy.ts`).
- **Panne de la base** : l'ancienne version de l'article reste en ligne. Un article jamais visité afficherait une erreur temporaire, pas un faux « introuvable » gardé 30 jours.
- **Gain estimé** : environ 0,1 s de calcul par visite. Avec 30 visites d'articles par jour, environ 1,5 minute par mois.
- **À vérifier** : ouvrir un article dans les trois langues ; corriger un mot dans l'admin et recharger l'article (la correction apparaît) ; changer le titre d'un article et vérifier le bloc « articles liés » d'un autre ; ouvrir `/fr/blog/nimporte-quoi` (page introuvable) ; publier un article et l'ouvrir tout de suite (au pire, attendre 30 secondes).

### 5. `proxy.ts` appliqué à moins d'adresses

- **Avant** : le proxy tournait à chaque page demandée. **Après** : il ne tourne plus sur 26 pages fixes dans les trois langues, soit 78 adresses exactes (contact, questions fréquentes, pages légales, services, liste du Journal, liste des recherches, agence, off-market). Tout le reste passe encore par lui : l'admin, l'accueil, la liste et les fiches des biens, les articles, les villes, les anciennes adresses, les adresses inconnues et tout le domaine `www`.
- **Ce qu'on perd** : deux petites choses sur ces 78 adresses. Le proxy y ajoutait un en-tête `Link` avec les autres langues : la même information est déjà dans la page et dans le sitemap. Il y posait aussi un cookie de langue : une personne arrivée par un lien direct vers `/en/contact` avec un navigateur en français, qui tape ensuite l'adresse du site sans langue, verra le français. Le choix fait avec le sélecteur de langue reste gardé.
- **Gain estimé** : quelques millisecondes par visite de ces pages, soit **moins d'une minute par mois**. C'est petit, et il reste surtout un appel de moins par page.
- **Nouvelle page fixe** : rien à faire, elle passe par le proxy. Pour l'en retirer, l'ajouter à la liste de `config.matcher` (le test compare la liste du proxy avec celle du sitemap).
- **À vérifier** : ouvrir `/fr/contact`, `/en/faq` et `/de/legal/rgpd` (page dans la bonne langue) ; ouvrir `/contact` (arrive sur `/fr/contact`), `/en/our-agency` (arrive sur `/en/qui-sommes-nous`), `/fr/nimporte-quoi` (page introuvable) et `www.mapaproperty.lu/fr/contact` (arrive sans `www`).
