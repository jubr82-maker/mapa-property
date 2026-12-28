# Inventaire complet des défauts, audit du 28 décembre 2026

Point de départ : commit b9e9d17, tag `avant-audit-complet-20261228`.
Gravité : BLOQUANT, IMPORTANT, MINEUR. L'état de chaque défaut (corrigé, préparé pour Julien, restant) est dans `bilan.md`.

## A. Données clients

<!-- PARTIE A -->

## B. Envois vers une IA

<!-- PARTIE B -->

## C. Accès

<!-- PARTIE C -->

## D. Secrets

<!-- PARTIE D -->

## E. Stockage

<!-- PARTIE E -->

## F. Formulaires publics et API publiques

<!-- PARTIE F -->

## G. E-mails

<!-- PARTIE G -->

## H. Contrôles eux-mêmes

<!-- PARTIE H -->

## I. Qualité

<!-- PARTIE I -->

## J. Site public

_Partie en cours : premier lot (consentement, textes légaux, en-tête, pied de page, feuille de style). La suite est ajoutée par lots._

### Tableau des défauts

| N° | Gravité | Fichier:ligne | Défaut | Preuve | Correction proposée |
|---|---|---|---|---|---|
| J1 | IMPORTANT | components/consent/ConsentGatedAnalytics.tsx:64-68 | Après un retrait de l'accord, Vercel Analytics continue de mesurer les pages jusqu'au prochain rechargement. Le commentaire (lignes 21-27) dit le contraire. | Le composant `Analytics` ajoute un script au document et n'a aucun nettoyage au démontage (node_modules/@vercel/analytics/dist/react/index.mjs:148-161 et 223-233). Sans `route`, le suivi automatique n'est pas coupé (ligne 228). Seul GA4 a un interrupteur (ligne 49). | Passer `beforeSend` qui rend `null` sans accord ou sur une page à jeton, pour Analytics et Speed Insights ; recharger la page après un retrait, ce qui coupe aussi la balise Cloudflare. |
| J2 | IMPORTANT | lib/legal/rgpd.ts:56, 165, 257 | La mesure d'audience est annoncée comme fondée sur l'intérêt légitime, alors que le site demande l'accord. | La section 10 de la même page (ligne 122) et lib/tracking/track.ts:136 disent : rien sans accord. Les deux affirmations se contredisent dans les 3 langues. « Anonyme » est inexact aussi : le cookie mp_sess est un identifiant gardé 90 jours (lib/tracking/session-cookie.ts:12). | Écrire « consentement » et décrire mp_sess. Texte à valider par Julien. |
| J3 | IMPORTANT | lib/legal/rgpd.ts:70-88 (et en, de) | Google n'est cité ni comme destinataire ni dans les transferts hors UE, alors que GA4 est chargé après accord. Cloudflare Web Analytics et Vercel Speed Insights ne sont pas cités non plus dans la section Cookies. | ConsentGatedAnalytics.tsx:69-85 ; section 5 : Supabase, Vercel, Cloudflare (sans la mesure), IONOS, Anthropic seulement. | Ajouter Google (GA4), le rôle de mesure de Cloudflare et Speed Insights, avec la garantie de transfert. Texte à valider. |
| J4 | IMPORTANT | lib/legal/cgu.ts:63, 83, 155, 173, 248, 268 | Les CGU disent que « tout accès » est enregistré 13 mois et rangent la « mesure d'audience anonyme » dans les cookies nécessaires. Elles citent aussi un « panier off-market » qui n'existe pas. | La mesure n'existe qu'après accord (track.ts:136) ; aucun panier dans les fichiers du site. Contradiction avec la politique RGPD, section 10. | Aligner les CGU sur la politique RGPD dans les 3 langues. |
| J5 | IMPORTANT | lib/legal/cgv.ts:21-26, affiché par app/[locale]/legal/cgv/page.tsx:37 | La page CGV publique dit que ces CGV sont « une base de travail » qui doit « impérativement être validée par un avocat » avant tout usage. Un client peut s'en servir pour les contester. | Texte affiché en haut de la page, dans les 3 langues ; page indexée (lib/sitemaps.ts:68). | Décision de Julien : faire valider puis retirer l'avertissement, ou retirer la page du site. |
| J6 | IMPORTANT | lib/legal/intelligence-artificielle.ts:25-56 | La page dit expliquer « précisément où et comment » l'IA est utilisée, mais ne cite ni la recherche en texte libre, ni la traduction des annonces, ni le fournisseur (Anthropic). | La politique RGPD (rgpd.ts:80) cite ces deux usages et le fournisseur. | Ajouter ces usages et le fournisseur dans les 3 langues. |
| J7 | IMPORTANT | components/layout/Header.tsx:218-252 | Les sous-menus du haut ne s'ouvrent qu'au survol de la souris. Au clavier, ils restent fermés. | Le bouton (ligne 225) ne fait que `setFerme(false)` ; la liste est `invisible` et n'apparaît que par `group-hover` (lignes 232-234). Aucun `focus-within` ni `aria-expanded`. | Ouvrir au clic, à Entrée et au focus, avec `aria-expanded` et fermeture par Échap. Le même bouton servira aux tablettes de 1366 px et plus, où le survol n'existe pas. |
| J8 | IMPORTANT | components/layout/HeaderBurger.tsx:118-135 | Le menu fermé reste dans la page avec ses boutons : au clavier, le focus part dans un menu invisible, à toutes les largeurs. | Portail toujours monté, caché par `opacity-0` et `aria-hidden`, sans `inert` ; éléments cliquables lignes 143-230. À l'ouverture, le focus n'est pas déplacé dans la fenêtre. | Ajouter `inert` quand il est fermé ; placer le focus à l'ouverture et le rendre au bouton à la fermeture. |
| J9 | IMPORTANT | components/consent/CookieConsentBanner.tsx:217-226 | Les interrupteurs de la bannière cookies n'ont pas de nom pour un lecteur d'écran. | `role="switch"` sans `aria-label` ni `aria-labelledby` ; le titre est un simple `<p>` (ligne 199). | Relier chaque interrupteur à son titre. |
| J10 | MINEUR | components/consent/CookieConsentBanner.tsx:142-150 | Bannière rouverte ou détaillée : « Tout refuser » disparaît. Le retrait demande de décocher puis d'enregistrer, alors que l'accord se donne en un clic. | Seul le bouton « Enregistrer » est rendu quand `expanded` est vrai. Au premier écran, « Accepter » est plein et « Refuser » seulement bordé (lignes 155 et 162). | Garder « Tout refuser » dans la vue détaillée, avec le même style que « Accepter ». |
| J11 | MINEUR | components/consent/CookieConsentBanner.tsx:88-99 | Fenêtre `aria-modal` sans gestion du focus : le clavier continue dans la page cachée derrière. | Aucun `focus()` dans le composant. | Placer le focus dans la fenêtre et l'y garder. |
| J12 | MINEUR | lib/consent/store.ts:54-61 | Le choix des cookies est gardé sans limite de durée. La date est enregistrée mais jamais relue. | `read()` (lignes 31-50) ne contrôle que `version`. | Redemander après une durée fixée par Julien, dans store.ts et dans decided-script.ts. |
| J13 | MINEUR | lib/legal/rgpd.ts:30 | Date « Mise à jour : 2026-12-07 » alors que la durée des alertes de sécurité vient d'un ajout du 25 décembre. Aucune durée n'est donnée pour les conversations avec Eléna. | Ligne 66 et lib/pilotage/config.ts:83-84 ; conversations : config.ts:77 et 88-90. | Mettre la date à jour et ajouter la durée des conversations. |
| J14 | MINEUR | lib/legal/rgpd.ts:122 | La politique parle de « cookies » pour le mode jour/nuit et le choix de cookies, qui sont en réalité gardés dans le stockage local du navigateur. | app/[locale]/layout.tsx:197, lib/consent/store.ts:61. | Écrire « cookies et stockage local ». |
| J15 | MINEUR | lib/legal/mentions.ts:14, 16, 18 | Le copyright cite `https://www.mapaproperty.lu` ; l'adresse officielle est sans www. | proxy.ts:46-49 redirige www. | Retirer `www.`. |
| J16 | MINEUR | components/layout/Footer.tsx:38, messages/fr.json:86 | Le lien « Honoraires PDF » ouvre une page, pas un PDF, et double le lien « Honoraires ». | `href: "/legal/honoraires"` aux lignes 28 et 38. | Renommer ou retirer. |
| J17 | MINEUR | messages/fr.json:571 | Le plan de financement compte 7 % de frais de notaire, alors que le site annonce environ 8 % partout ailleurs. | lib/legal/honoraires.ts:92 et public/llms.txt:91. | Une seule valeur. À vérifier : ce texte est-il encore affiché ? |
| J18 | MINEUR | app/globals.css:133 | Bordures et interrupteurs peu visibles en mode jour. | Cuivre sur crème : 1,6:1 ; filet à 14 % : environ 1,3:1 ; seuil conseillé pour un élément d'interface : 3:1. | Utiliser `--line-strong` renforcé pour les champs et interrupteurs. |
| J19 | MINEUR | app/globals.css:251-253 | `color-scheme: light dark` suit le réglage de l'appareil et non le thème choisi sur le site. | Le thème est la classe `.dark`. | `light` sur `:root`, `dark` sur `:root.dark`. |
| J20 | MINEUR | app/[locale]/layout.tsx:248 | Pas de lien « Aller au contenu ». | Aucun lien avant `<Header />` et `main` sans `id`. | Ajouter ce lien, traduit. |
| J21 | MINEUR | scripts/seo/test-alts.mts:34 | Contrôle en échec. Il cherche une écriture exacte du code ; le code est bon. | Il attend `title,` suivi de `)}`, or l'appel est maintenant dans `typographie(...)` et finit par `))}` (app/[locale]/blog/[slug]/page.tsx:115-125). | Vérifier le résultat produit plutôt que l'écriture. |

<!-- PARTIE J SUITE -->
