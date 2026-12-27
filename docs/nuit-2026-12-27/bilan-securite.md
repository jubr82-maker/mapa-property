# Bilan de la correction de sécurité, 27 décembre 2026

Branche `nuit-2026-12-27-admin`. Rien n'est poussé, rien n'est en ligne. Aucun contrôle existant n'a été modifié.

## En bref

- Les 17 actions vérifient maintenant la session admin dès leur première ligne.
- L'écriture sur les demandes d'estimation prend la clé du serveur dans son propre fichier.
- Aucun autre cas trouvé dans le travail de la nuit.
- **À confirmer par vous** : `pnpm test:security`. Je ne l'ai pas lancé, comme demandé. Ma copie de ses règles retrouve exactement vos 18 échecs sur l'ancien code, et aucun sur le nouveau.

L'ancien code n'était pas ouvert à tous : la session était déjà vérifiée, mais dans une fonction intermédiaire que le contrôle ne suit pas.

## 1. Actions corrigées

Avant : l'action appelait une fonction intermédiaire, qui vérifiait la session. Pour `choisirRaisonAction`, `changerFacturationAction` et `changerVisiteAction`, une valeur était même contrôlée avant la session.

Après : chaque action commence par `const admin = await requireAdmin(); if (!admin.ok) return { ok: false, erreur: "session" };`, puis transmet ce résultat.

| Fichier | Actions |
|---|---|
| `app/admin/emails/outlook-actions.ts` | `copierModeleAction`, `deposerModeleAction` |
| `app/admin/estimations/avis-actions.ts` | `enregistrerAvisAction`, `envoyerAvisAction`, `brouillonAvisAction`, `emailAvisAction`, `marquerEnvoyeAction` |
| `app/admin/estimations/visite-actions.ts` | `choisirRaisonAction`, `changerFacturationAction`, `devisEnvoyeAction`, `changerVisiteAction`, `confirmerTarifAction`, `envoyerRapportAction` |
| `app/admin/reseaux/semaine/actions.ts` | `ajouterPublicationAction`, `etapeAction`, `resultatAction`, `retirerPublicationAction` |

Dans le calendrier de la semaine, la fonction intermédiaire n'avait pas besoin de la session : elle ne fait plus que rafraîchir les pages.

Pour vous, rien ne change à l'écran. Une seule différence interne : la session est lue une fois par action. Avant, l'envoi du rapport et le devis la relisaient en cours de route.

## 2. Écriture par la clé du serveur

| Fichier | Fonction | Avant | Après |
|---|---|---|---|
| `lib/estimation/avis-serveur.ts:99` | `noterAvisParti` | recevait le client de la base en paramètre | le prend elle-même avec `supabaseService()` |

Les trois appels sont adaptés, dans `avis-actions.ts` et `envoi-actions.ts`.

`import "server-only"` n'est pas ajouté : le paquet n'est pas installé dans le projet. D'autres fichiers du site l'importent pourtant déjà, car Next.js en contient une copie. On pourrait donc sans doute l'ajouter sans rien installer, mais je ne l'ai pas essayé.

## 3. Même contrôle sur le travail de la nuit

Nouveau contrôle : `scripts/test-gardes-actions.mts`. Il n'ouvre aucun fichier de clés.

- **Actions** : 236 actions dans tout le site, hors connexion, aucun défaut. Les 34 actions des 10 fichiers changés depuis `046dd21` commencent toutes par la garde.
- **Écritures directes** sur les 7 tables : aucun défaut.
- **Essai réel en mémoire** : 18 actions appelées sans session, sans second facteur, puis avec un compte hors liste. Toutes refusent et rien n'est écrit.

**Cas supplémentaires trouvés : aucun.**

Limites :

- Les écritures dont la table est une variable (`insertScelle`) ou qui passent par une fonction de la base échappent à ma copie, et aussi à `test:security`. L'agent a relu celles de la nuit : elles sont correctes.
- Ma copie est moins stricte que l'original sur les routes de l'admin, et ne couvre pas la connexion. `test:security` contrôle toujours les deux.

## 4. Vérifications

- Types et lint des fichiers touchés : aucune erreur.
- Aucun échec : gardes (7), honoraires (9), corrections 2 (27), 3 (23), 4 (30) et 5 (23), avis (18), parcours et tarifs (22), journée, quiz et liens (22).

## Commandes pour Julien (Terminal.app)

Tapez ou collez seulement ces lignes dans le Terminal. Le texte d'une mission se colle dans Claude : dans le Terminal, il donne l'erreur `event not found`.

Fenêtre 1 :

```
cd ~/Projects-Claude/mapa-property-nextjs
pnpm build && pnpm test:security && pnpm test:seo
```

Quand tout est passé, fenêtre 2, à laisser ouverte :

```
cd ~/Projects-Claude/mapa-property-nextjs
pnpm start -p 3100
```

Puis, dans la fenêtre 1. C'est le contrôle `test:fuites`, avec vos variables, dont il n'affiche jamais les valeurs :

```
node --env-file=.env.local scripts/test-fuites.mjs
```

À la fin, Ctrl + C dans la fenêtre 2.

## 5. Rapport de l'agent de contrôle

- Point 1 : validé.
- Point 2 : validé. Aucun composant du navigateur ne charge ce fichier.
- Point 3 : partiel. Le code est bon, mais mon nouveau contrôle a les limites écrites plus haut.
- Contrôles existants : aucun modifié depuis le tag. À savoir : plus tôt dans la nuit, `scripts/security/menu-admin-checks.ts` avait été adapté à deux nouvelles pages du menu (commit `52fd570`).

Défauts restants, du plus grave au moins grave, sans cas fautif trouvé :

1. Les écritures indirectes échappent aux deux contrôles (d'avant).
2. Ma copie est moins stricte sur les routes et la connexion.
3. Mon contrôle « jamais chargé par le navigateur » ne suit que les imports directs.
4. Une espace manque dans trois définitions de type. Sans effet.

## Refus

- **Pour moi** : une commande de lecture refusée par le garde, car elle contenait le nom d'une clé parmi ses mots de recherche. J'ai abandonné cette recherche. J'ai fait séparément le statut, le tag et la lecture des sections B et L, que la mission demandait, sans ce nom.
- **Pour l'agent** : une commande groupée refusée, non relancée. Il n'a donc pas suivi automatiquement tous les imports du navigateur, ni cherché dans tout le site les écritures dont la table est une variable.

## Commits et tag

Tag de départ : `avant-correction-securite-20261227` sur `ba5db64` (rien n'était à commiter).

- `c0bc3ba` Gardes des actions et écriture par la clé du serveur
- `d846844` Nouveau contrôle
- puis le commit de ce bilan
