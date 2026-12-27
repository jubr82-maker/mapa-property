# Preuve des captures, lot C (quiz, semaine, feuilles de style)

Lu le 27 décembre 2026 avec l'outil de lecture seulement, sans aucune commande. 75 fichiers ouverts : 71 en entier, 4 en partie (des fichiers de textes ou de chiffres, signalés dans le tableau).

## Résultat

- Aucun fichier de clés n'est lu par les fichiers de ce lot.
- Aucune vraie variable Supabase n'est lue : les deux variables utilisées sont effacées (construire-1227.tsx:46) puis remplacées par des valeurs fausses (fake-supabase.ts:73 à 75) avant le premier chargement du code du site (construire-1227.tsx:50).
- Aucune requête hors de la machine n'est possible par les deux chemins vus ici : `fetch` est remplacé (fake-supabase.ts:77 à 86) et toute connexion par adresse et port est refusée (construire-1227.tsx:33 à 38). Le navigateur des captures refuse toute adresse qui ne commence pas par `file:` (capturer.mjs:30).
- Deux points à connaître, sans effet dans ce lot : les variables `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` ne sont pas effacées par construire-1227.tsx. Elles ne sont lues que dans une fonction que les captures de ce lot n'appellent pas (lib/push/envoi.ts:29 et 30). `NEXT_PUBLIC_SITE_URL` n'est pas effacée non plus : c'est l'adresse publique du site, pas une clé.

## Scripts et faux environnement

| Chemin | Fichier lu | Variable d'environnement | Réseau | Remarque |
|---|---|---|---|---|
| scripts/captures-nuit/construire-1227.tsx | app/globals.css (116), 8 feuilles de l'admin (119, 120), messages/fr, en ou de.json (217). Donne les adresses de 3 polices et du dossier public (117, 212) | Efface 9 variables (46). Écrit `FIELD_ENCRYPTION_KEY` avec une valeur tirée au hasard (47). N'en lit aucune | Aucune requête. Refuse les connexions par adresse et port (33 à 38) | Écrit les pages HTML (210, 244). Le canal local par fichier reste permis (36) |
| scripts/captures-2b/capturer.mjs | Liste le dossier html (25), ouvre ses pages en `file:` (32) | `CAPTURES_DOSSIER` (20), `CAPTURES_TELEPHONE` (22) : dossier et largeur, pas des clés | Toute adresse autre que `file:` est refusée (30) | Lance Chromium (26), écrit les images (35) |
| scripts/test-helpers/fake-supabase.ts | rien | Écrit les 3 variables Supabase avec des valeurs fausses (73 à 75). N'en lit aucune | Remplace `fetch` (77). Fausse adresse servie en mémoire ; toute autre adresse est refusée (79 à 86) | `external` (15, 82) permettrait une réponse simulée ; construire-1227.tsx ne le règle pas |
| scripts/test-helpers/fake-next.ts | Donne les chemins des remplaçants (15 à 24), chargés par Node | rien | rien | Remplace 7 modules au chargement (26 à 32). Remplaçants lus par un autre agent |

## Points d'entrée du lot

| Chemin | Fichier lu | Variable d'environnement | Réseau | Remarque |
|---|---|---|---|---|
| lib/quiz/quiz.ts | rien (textes importés, 5 à 7) | rien | rien | Module de calcul, exemple fictif (109) |
| lib/quiz/image.tsx | rien directement (polices et logos par lib/reseaux/image.tsx, 9) | rien | rien dans ce fichier | Pendant le rendu : `ImageResponse` de next/og (85), appelé par construire-1227.tsx:240 |
| components/quiz/QuizReponse.tsx | rien | rien | rien | Rendu seulement |
| app/[locale]/quiz/[code]/page.tsx | rien | rien directement | Client Supabase par `quizPublic` (30) : fausse base | Pendant le rendu. `generateMetadata` (19) n'est pas appelée par les captures |
| app/admin/reseaux/quiz/page.tsx | rien | rien directement | Client Supabase (17) : fausse base | Pendant le rendu |
| app/admin/reseaux/quiz/[id]/page.tsx | rien | rien directement | Client Supabase (19) : fausse base | Pendant le rendu |
| app/admin/reseaux/semaine/page.tsx | rien | rien directement | Client Supabase (28, 33 à 35) : fausse base | Pendant le rendu |

## Fichiers importés

| Chemin | Fichier lu | Variable d'environnement | Réseau | Remarque |
|---|---|---|---|---|
| lib/reseaux/image.tsx | Au chargement : public/fonts/BigShouldersDisplay-Bold.ttf (11), public/fonts/Archivo-Regular.ttf (12), public/logo_mapa_nuit.png (15), public/logos/mapa-logo-fond-clair-1600.png (16) | rien | rien | Polices et logos seulement. `imagePublication` (33) n'est pas appelée par les captures de ce lot |
| lib/quiz/donnees.ts | rien | rien directement | Client Supabase (19, 25, 59) pendant le rendu : fausse base | Écritures (37, 38, 51) : au clic seulement |
| lib/supabase-service.ts | rien | `NEXT_PUBLIC_SUPABASE_URL` (16), `SUPABASE_SERVICE_ROLE_KEY` (17) : effacées puis remplacées par des valeurs fausses avant d'être lues | Crée le client Supabase (15) vers la fausse adresse | Lu à chaque appel, jamais au chargement |
| lib/reseaux/semaine.ts | rien | rien | Client Supabase reçu (56) pendant le rendu : fausse base | Autres lectures et écritures (62, 66, 79, 89, 99, 108) : pas appelées par les pages de ce lot |
| lib/reseaux/publications.ts | rien | rien | Client Supabase reçu (22) pendant le rendu : fausse base | Le reste (30, 44, 85 à 87, 115, 121) et l'appel des notifications (119) ne sont pas appelés par les pages de ce lot |
| lib/reseaux/liens.ts | rien | rien | Client Supabase reçu (46) : route des liens seulement, pas les captures | L'adresse du site (13) est un texte, rien n'y est envoyé |
| lib/reseaux/catalogue.ts | rien (textes importés, 5 à 7) | rien | rien | L'adresse du site (49) est un texte |
| lib/push/envoi.ts | rien | `VAPID_PUBLIC_KEY` (29), `VAPID_PRIVATE_KEY` (30) : NON effacées, mais lues seulement dans `clesVapid`, que ce lot n'appelle pas | `fetch` vers un service de notification (61), Supabase (39, 46, 54, 70, 88) : fonctions que ce lot n'appelle pas | Si la fonction était appelée, `fetch` est remplacé et refuse, et la liste d'appareils fictive est vide (construire-1227.tsx:97) |
| lib/push/chiffrement.ts | rien | rien | rien | Calcul seulement, clés reçues en paramètre, pas appelé ici |
| lib/seo.ts | rien | `NEXT_PUBLIC_SITE_URL` (6), au chargement : non effacée, adresse publique | rien | Les adresses http (47 à 53, 57) sont des textes |
| lib/og.ts | rien | `NEXT_PUBLIC_SITE_URL` (6), au chargement : non effacée, adresse publique | rien | Fabrique des adresses en texte |
| lib/seo-page-meta.ts | rien (textes importés, 11 à 13) | rien | rien | Balises de page, fonctions non appelées par les captures |
| components/i18n/withPageMessages.tsx | rien | rien | rien | next-intl/server : remplacé |
| lib/i18n-client-messages.ts | rien | rien | rien | |
| app/admin/_k/Retour.tsx | rien | rien | rien | |
| app/admin/_k/SuiviPages.tsx | rien | rien | rien | Mémoire de l'onglet du navigateur seulement (14, 41) |
| lib/admin/retour.ts | rien | rien | rien | |
| lib/admin/require-admin.ts | rien | rien | Session Supabase (33 à 46) : lib/supabase-ssr-server remplacé | Pendant le rendu |
| lib/admin/admin-emails.ts | rien | rien | rien | Adresses de l'agence écrites dans le code |
| lib/admin/admin-access.ts | rien | rien | rien | |
| lib/admin/activity.ts | rien | rien | Session Supabase (23) : client reçu du remplaçant | next/headers : remplacé. `resetAdminActivity` (37) non appelée |
| lib/admin/security-config.ts | rien | rien | rien | |
| lib/admin/idle.ts | rien | rien | rien | |
| lib/datetime.ts | rien | rien | rien | |
| components/ui/NomPropre.tsx | rien | rien | rien | |
| lib/format/insecables-regles.mjs | rien | rien | rien | |
| app/admin/reseaux/quiz/_components/Editeur.tsx | rien | rien | Actions du serveur (48, 58) : au clic seulement | |
| app/admin/reseaux/quiz/_components/Visuels.tsx | rien | rien | Adresses d'images internes (18, 44, 94) | Remplacées par des images fabriquées sur place (construire-1227.tsx:239 à 242) |
| app/admin/reseaux/quiz/actions.ts | rien | rien directement | Supabase (18, 27) : au clic seulement | Chargé, non exécuté |
| app/admin/reseaux/semaine/actions.ts | rien | rien directement | Supabase (26, 29, 32, 35) : au clic seulement | Chargé, non exécuté |
| components/admin/EtapesPublication.tsx | rien | rien | Actions du serveur (21, 52) : au clic seulement | |
| app/admin/reseaux/semaine/_components/Ajout.tsx | rien | rien | Action du serveur (36) : au clic seulement | |
| app/admin/reseaux/semaine/_components/Gestes.tsx | rien | rien | Action du serveur (51) : au clic seulement | |
| components/ui/DateField.tsx | rien | rien | rien | |
| lib/forms/date-field.ts | rien | rien | rien | |
| lib/crm/contacts-outils.ts | rien | rien | rien | `import type` non suivis : lib/conformite/doublons, lib/conformite/listes |
| lib/conformite/noms.ts | rien | rien | rien | |
| lib/format/numbers.ts | rien | rien | rien | |
| lib/validators/input.ts | rien | rien | rien | Lit seulement une demande reçue (55), non appelé ici |
| lib/taxonomy/property-types.ts | rien | rien | rien | `import type` non suivi : lib/listing/families |
| lib/taxonomy/property-type-labels.ts | rien (textes importés, 6 à 8) | rien | rien | |
| lib/data/luxembourg-prices.ts | rien | rien | rien | Chiffres publics écrits dans le code |
| lib/data/announced-discount.ts | rien | rien | rien | |
| lib/data/observatoire-appartements.ts | rien (chiffres importés, 12) | rien | rien | |
| lib/data/observatoire-appartements-2026t2.json | rien | rien | rien | Données, ne s'exécute pas. Lu en partie : lignes 1 à 40 |
| messages/quiz/fr.json | rien | rien | rien | Textes |
| messages/quiz/en.json | rien | rien | rien | Textes |
| messages/quiz/de.json | rien | rien | rien | Textes |
| messages/reseaux/fr.json | rien | rien | rien | Textes |
| messages/reseaux/en.json | rien | rien | rien | Textes |
| messages/reseaux/lb.json | rien | rien | rien | Textes |
| messages/fr.json | rien | rien | rien | Textes, ne s'exécute pas. Lu en partie : lignes 1 à 40 |
| messages/en.json | rien | rien | rien | Textes, ne s'exécute pas. Lu en partie : lignes 1 à 40 |
| messages/de.json | rien | rien | rien | Textes, ne s'exécute pas. Lu en partie : lignes 1 à 40 |

## Feuilles de style

Aucune adresse http(s), aucun `url(...)` et aucun `@import` externe dans les 10 feuilles.

| Chemin | Fichier lu | Variable d'environnement | Réseau | Remarque |
|---|---|---|---|---|
| app/globals.css | Importe tailwindcss (1) et app/tailwind-theme.css (2). Fait lire à Tailwind app, components, lib, messages et i18n, sauf app/admin, app/api, components/admin et lib/admin (11 à 19) | rien | rien | Ne lit pas tout le dépôt : `source(none)` (1) |
| app/tailwind-theme.css | rien | rien | rien | |
| app/admin/admin-tailwind.css | Importe tailwindcss (6) et le thème (7) | rien | rien | Copiée telle quelle par construire-1227.tsx:120, sans passer par Tailwind : ces deux lignes locales ne sont pas traitées |
| app/admin/admin-theme.css | rien | rien | rien | |
| app/admin/admin-mobile.css | rien | rien | rien | |
| app/admin/admin-menu.css | rien | rien | rien | |
| app/admin/nuit.css | rien | rien | rien | |
| app/admin/emails/_components/emails.css | rien | rien | rien | |
| app/admin/alertes-securite/_components/alertes-securite.css | rien | rien | rien | |
| app/admin/reseaux/_components/reseaux.css | rien | rien | rien | |

## Fichiers que je n'ai pas pu lire

Aucun refus. Aucune lecture en erreur.

## Ce que je n'ai pas suivi

- La fin de 4 fichiers de données : messages/fr.json, messages/en.json, messages/de.json et lib/data/observatoire-appartements-2026t2.json (lignes 1 à 40 seulement).
- Les fichiers de scripts/test-helpers/stubs/ : lus par un autre agent. La conclusion sur la session de l'admin dépend de cette lecture.
- Les autres fichiers importés par construire-1227.tsx (estimation, chiffrement des champs, menu de l'admin, réglages, e-mails, questionnaire) : hors de ce lot. Il reste à vérifier dans ces lots qu'aucun rendu n'appelle les notifications (lib/push/envoi.ts).
- Les outils de node_modules, non ouverts : Tailwind, next/og, Playwright, supabase-js, tsx. Je ne peux donc pas prouver ici quels fichiers Tailwind ouvre exactement, ni si next/og cherche une police de secours en ligne quand une lettre manque. Dans ce dernier cas, la demande passerait par `fetch`, ici remplacé et refusé.
- La protection de construire-1227.tsx couvre `fetch` et les connexions par adresse et port. Elle ne couvre pas les autres moyens (UDP, recherche de nom, programme lancé à part). Aucun fichier de ce lot ne les utilise.
- Cette preuve vient de la lecture du code : je n'ai pas lancé les captures.
