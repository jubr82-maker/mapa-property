# En-têtes de sécurité et cookies (étape 1, 07/12/2026)

## 1. Ce que le site envoie au navigateur

Fichier : `next.config.ts`. Ces réglages s'appliquent à toutes les adresses du site.

| En-tête | Valeur | À quoi ça sert |
|---|---|---|
| Strict-Transport-Security | 2 ans, sous-domaines compris, `preload` | le navigateur refuse toute version non chiffrée du site |
| X-Frame-Options et `frame-ancestors` | le site lui-même seulement | personne ne peut afficher MAPA dans un cadre d'un autre site pour piéger un clic |
| X-Content-Type-Options | `nosniff` | un fichier n'est jamais traité comme autre chose que son type déclaré |
| Referrer-Policy | `strict-origin-when-cross-origin` | un autre site ne voit que le nom du site, jamais la page ni ses paramètres |
| Permissions-Policy | caméra, micro, position, paiement, USB, Bluetooth, capteurs et partage d'écran coupés | aucune page du site ne les utilise (vérifié par un test) ; seules les Passkeys de l'admin sont permises |
| Cross-Origin-Opener-Policy | `same-origin-allow-popups` | un autre site ne peut pas garder la main sur une fenêtre du site |
| Content-Security-Policy | politique déjà en place, inchangée | bloque les sources non prévues |
| Content-Security-Policy-Report-Only | nouvelle politique stricte | observe sans bloquer |

**HSTS et `preload`.** L'en-tête contient déjà `preload`. L'inscription dans la liste des navigateurs se fait à la main sur hstspreload.org. Elle est difficile à annuler (plusieurs mois) et concerne TOUS les sous-domaines de mapaproperty.lu. À faire seulement si chaque sous-domaine fonctionne en https. Ce n'est pas urgent : l'en-tête protège déjà chaque personne dès sa première visite.

## 2. La politique stricte : liste exacte des sources

Fichier : `lib/security/csp.ts`. Un test (`scripts/test-etape1-entetes.mts`) parcourt le code et échoue si un nouveau service externe est chargé sans être dans la liste.

| Source | Pourquoi |
|---|---|
| le site lui-même | pages, polices, styles, statistiques Vercel |
| `challenges.cloudflare.com` | Turnstile (anti-robots) |
| `static.cloudflareinsights.com`, `cloudflareinsights.com` | statistiques Cloudflare, après accord |
| `www.googletagmanager.com`, `*.google-analytics.com`, `*.analytics.google.com` | Google Analytics, après accord |
| l'adresse Supabase du projet | photos et vidéos seulement ; le navigateur ne parle plus jamais à la base |
| l'adresse publique R2 | vidéos et image d'accueil |
| `media.apimo.pro`, `*.apimo.pro` | anciennes photos de biens, à retirer avec Apimo |
| `images.unsplash.com` | images d'illustration |
| `tile.openstreetmap.org` | fond de carte des fiches de biens |

Différences avec la politique actuelle : plus de `unsafe-eval`, plus d'autorisation générale « toutes les images et vidéos en https », plus d'appel à la base depuis le navigateur.

Limite connue : `unsafe-inline` reste autorisé pour les scripts. Next.js écrit des scripts dans les pages gardées en cache. Pour s'en passer, il faudrait calculer chaque page à chaque visite, ce qui ferait exploser la consommation Vercel. La protection contre le vol de session vient donc surtout des cookies (partie 4).

## 3. Passer en mode bloquant

1. Mettre en ligne et exécuter le SQL 45.
2. Laisser passer une semaine. Pendant ce temps, ouvrir au moins une fois : l'accueil, une fiche de bien avec sa carte, une fiche avec vidéo, un article, le formulaire de contact, et l'admin (photos, documents).
3. Regarder dans l'admin, page Sécurité, la carte « Sources autorisées sur le site ».
   - **Aucun écart** : passer à l'étape 4.
   - **Un site connu** (par exemple une image d'article hébergée ailleurs) : déposer l'image sur le site, ou ajouter l'adresse dans `lib/security/csp.ts`, puis remettre en ligne.
   - **Un site inconnu** : ne pas l'ajouter. Cela peut venir d'un logiciel installé chez un visiteur, ou d'un code ajouté par un pirate. Suivre `plan-de-reprise.md` s'il revient souvent.
4. Dans Vercel, ajouter la variable `CSP_STRICT` avec la valeur `1` (environnement Production), puis redéployer.
5. Refaire les visites de l'étape 2. En cas de problème : retirer la variable et redéployer. Rien d'autre à faire.

Ce qui est gardé d'un rapport : la règle et le nom du site bloqué. Jamais la page visitée, ni l'adresse IP, ni le navigateur.

## 4. Cookies de l'admin

| Cookie | Secure | HttpOnly | SameSite | Rôle |
|---|---|---|---|---|
| `sb-...-auth-token` (session Supabase) | oui | **oui, nouveau** | lax | session de connexion |
| `mapa_admin_presence` (remplace `mapa_admin_activity`) | oui | oui | lax | déconnexion après 30 minutes, pages et exports |
| cookie d'appareil | oui | oui | lax | reconnaître un appareil connu |
| `mapa_admin_recovery` | oui | oui | lax | preuve du lien de mot de passe oublié, une heure, une seule fois |
| `mapa_passkey_attempt` | oui | oui | strict | tentative de connexion par empreinte, 5 minutes |

**Ce qui était faible.** La session était lisible par le code de la page, parce que la connexion par empreinte ou Face ID se terminait dans le navigateur. Un script injecté aurait pu la copier.

**Ce qui change.** Le navigateur n'affiche plus que la fenêtre d'empreinte. Le serveur demande le défi, vérifie la réponse et ouvre la session dans des cookies que le code de la page ne peut pas lire. Les Passkeys déjà enregistrées restent valables.

**Pourquoi `lax` et pas `strict`.** Avec `strict`, un lien reçu par e-mail (mot de passe oublié, alerte) ouvrirait l'admin sans session, et le lien de mot de passe ne fonctionnerait plus. `lax` bloque déjà les envois venus d'un autre site, et Next.js refuse en plus toute action serveur dont l'origine n'est pas le site.

**Plusieurs onglets.** La date de la dernière activité est partagée entre les onglets de l'admin (une date seulement, dans le navigateur). Un onglet oublié ne ferme donc pas la session pendant le travail dans un autre. La fermeture pour inactivité et le bouton « Déconnexion » ne concernent que l'appareil utilisé.

**À la mise en ligne.** Une session ouverte depuis plus de 30 minutes sera fermée une fois, car le cookie d'activité change de nom : il suffit de se reconnecter.
