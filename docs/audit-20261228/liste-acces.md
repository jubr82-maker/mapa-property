# Liste des accès (domaine C), 28 décembre 2026

Lecture du code seulement. Aucune correction. Les défauts sont dans `inventaire.md`, partie C.

## Comment lire

- « Garde complète » : utilisateur lu chez Supabase (`getUser`), adresse dans la liste fermée des deux administrateurs, session active depuis moins de 30 minutes, second facteur validé (aal2). C'est la même décision dans `requireAdminPage`, `requireAdmin`, `requireAdminRoute`, `assertAdminAction`, `requireSalesAdmin` et `requireSalesAdminPage`.
- « l.22 » : ligne de la garde dans le fichier.
- Contrôles : **portes** = `scripts/test-etape1-portes.mts` ; **gardes** = `scripts/test-gardes-actions.mts` ; **sécurité** = `scripts/security/test-security.ts` ; **fuites** = `scripts/test-fuites.mjs` (les deux derniers sont lancés par Julien seulement).

## 1. Routes de l'admin sous app/api/admin (30 fichiers)

Toutes : garde complète avant toute lecture ou écriture, second facteur exigé. Toutes sont découvertes et exécutées sans connexion, avec un compte étranger et sans second facteur par **portes** (chaque méthode déclarée) et par **sécurité**.

| Route | Méthode et ligne de la garde | Objet demandé vérifié |
|---|---|---|
| affaires/documents | GET l.22 | oui : la partie doit appartenir à l'affaire (l.35) |
| cms/content | PATCH, POST l.48 | clés de contenu |
| cms/revalidate | POST l.34 | sans objet |
| cms/tokens | PATCH, POST l.43 | clés de contenu |
| conformite/documents-signes/[id] | GET l.19 | identifiant contrôlé, journal avant ouverture |
| conformite/export-aed | POST l.28, puis code récent et Passkey | affaire |
| conformite/modeles/[cle] | GET l.38 | liste fermée |
| conformite/pieces/[id] | GET l.20 | identifiant contrôlé, journal avant ouverture |
| estimations | POST l.27 | création |
| estimations/[id] | PATCH l.34, DELETE l.135 | identifiant contrôlé |
| exports/contacts | POST l.66, puis code récent et Passkey | toute la liste |
| exports/estimations | GET l.61 | toute la liste |
| exports/estimations/[id] | GET l.49 | identifiant contrôlé |
| exports/avis-de-valeur | GET l.58, POST l.68 | identifiant contrôlé |
| exports/avis-indicatif | GET l.17 | identifiant contrôlé |
| exports/journal-securite | GET l.18 | toute la liste |
| exports/leads | GET l.63 | toute la liste |
| exports/leads/[id] | GET l.65 | identifiant contrôlé |
| exports/liste-attente | GET l.56 | toute la liste |
| exports/mandats | GET l.72 | toute la liste |
| exports/mandats/[id] | GET l.64 | identifiant contrôlé |
| exports/offmarket-requests | GET l.60 | toute la liste |
| exports/offmarket-requests/[id] | GET l.61 | identifiant contrôlé |
| performance/psi | GET l.11 | sans objet |
| properties/[id]/photos | POST l.20 | identifiant et origine contrôlés |
| remuneration/reglages | PUT l.20 (`requireSalesAdmin`) | sans objet |
| revalidate | POST l.35 à 47 (secret, sinon garde complète) | chemin |
| upload-video | POST l.38 | sans objet |
| ventes-realisees | POST l.19 (`requireSalesAdmin`) | création |
| ventes-realisees/[id] | PATCH l.21, DELETE l.93 | répond « ok » même si aucune ligne n'existe (C11) |

Fichier éteint : `performance/bundle/route.ts.disabled`, garde ancienne et trop large (C9).

## 2. Routes de nuit sous app/api/cron (8 fichiers)

Secret comparé à temps constant avant toute opération, refus si le secret n'est pas configuré. Découvertes et exécutées par **portes** et **sécurité**.

alertes POST l.13 (secret séparé) ; apimo-sync GET l.64 ; backup GET l.17 ; bce-rates GET l.11 ; controle-google GET l.16 ; controle-site GET l.16 ; daily GET l.14 ; sanctions GET l.18.

## 3. Routes de l'admin hors de app/api

| Route | Garde | Contrôle automatique |
|---|---|---|
| admin/presence GET | complète, l.9 | test-etape1-connexions l.225, sans second facteur seulement |
| admin/reseaux/image/[cle]/[langue]/[format]/[n] GET | complète, l.13 | test-reseaux l.87, trois refus |
| admin/reseaux/quiz/[id]/image/[langue]/[piece] GET | complète, l.13 | test-journee-quiz-liens l.64, trois refus |
| admin/auth/callback GET | publique par nature (lien signé reçu par e-mail) | aucun vu (C3) |
| admin/sw.js, admin/manifest.webmanifest GET | publiques, aucune donnée | aucun vu (C3) |

Aucun contrôle ne découvre ces routes tout seul (C3).

## 4. Routes publiques

| Route | Méthode | Protection |
|---|---|---|
| arcova-waitlist, contact, lead, liste-attente, nda-offmarket, nda-request, offmarket-request, estimate | POST | débit limité, taille bornée, Turnstile, champ piège (sauf lead) |
| chatbot | POST | 30 par minute, 40 par jour, Turnstile à l'accord |
| contact-reveal | POST | Turnstile obligatoire |
| csp-report, search-ia, track, track-view | POST | taille bornée |
| email-preferences, email-preferences/un-clic/[token] | POST | jeton |
| garder-contact, garder-contact/un-clic/[jeton] | POST | jeton (empreinte) ; corps lu sans limite (C10) |
| espace-vendeur/confirmer, espace-vendeur/demande | POST | jeton (empreinte) |
| health, indexnow-key/[key], property-gone | GET | aucune donnée privée |
| l/[code] | GET | compte un clic, sans limite de débit (C12) |
| sitemap.xml, sitemaps/[file] | GET | liste fermée, aucune donnée privée |

## 5. Actions serveur (57 fichiers « use server »)

Aucune action n'est déclarée dans un composant ou une page (vérifié dans le manifeste du dernier build local : toutes viennent d'un fichier `...actions.ts`).

Toutes les actions ci-dessous, sauf la connexion : garde complète en première instruction, résultat testé, avant toute lecture ou écriture. Toutes sont découvertes et exécutées par **portes** dans les trois refus (243 actions) et par **gardes** (236 actions hors connexion).

| Fichier (sous app/admin) | Lignes des gardes |
|---|---|
| affaires/actions.ts | 54, 122, 148, 178, 243, 253, 289, 366 |
| alertes-securite/actions.ts | 19, 26, 34, 45, 52 |
| arcova/actions.ts | 135, 144, 153 |
| blog/actions.ts | 130, 149, 182, 207 |
| blog/ending-actions.ts | 25 |
| conformite/actions.ts | 37, 63, 89, 111 |
| conformite/alertes/actions.ts | 21, 31, 44 (puis responsable ou suppléant, refait dans `_components/serveur.ts` l.43, 183, 274) |
| conformite/documents-actions.ts | 31 |
| conformite/dossiers/actions.ts | 21 à 127 |
| conformite/espace-actions.ts | 61, 94, 117 |
| conformite/listes-actions.ts | 32 |
| conformite/parcours/actions.ts | 26 à 142 |
| conformite/protection-des-noms/actions.ts | 18 |
| connexions/actions.ts | 11 |
| contacts/actions.ts | 104, 130, 141, 153, 163, 174, 185, 197, 207, 217, 235, 249, 263, 291, 320, 330 |
| contacts/controles-actions.ts | 37, 45, 57, 69, 82, 93, 137 |
| contacts/importer/actions.ts | 136, 151, 163, 179, 192 |
| contacts/[ref]/kyc/actions.ts | 15 |
| controle-google/actions.ts | 16, 44 |
| documents/actions.ts | 108, 114, 123 |
| elena-questions/actions.ts | 11 |
| email-actions.ts | 22, 39 |
| emails/actions.ts | 27, 38, 50, 61, 75, 101, 116, 127, 137, 147, 154, 164, 181, 205 |
| emails/outlook-actions.ts | 35, 42 |
| estimations/actions.ts | 53 |
| estimations/avis-actions.ts | 56, 69, 99, 131, 142, 157 |
| estimations/envoi-actions.ts | 18 |
| estimations/visite-actions.ts | 64, 77, 83, 92, 99, 106 |
| estimations/prix-annonces/actions.ts | 16 |
| faq/actions.ts | 63, 127, 146 |
| journal-securite/actions.ts | 11 |
| journee-actions.ts | 15, 32, 40 |
| leads/actions.ts | 214, 350, 393, 402, 411, 420, 429 |
| liste-attente/actions.ts | 145, 154, 163, 173 |
| mandats/actions.ts | 192, 278, 310, 319, 328, 337 |
| menu-actions.ts | 12 (résultat testé dans `lib/admin/menu-prefs.ts` l.42) |
| nav-actions.ts | 17, 34 |
| offmarket/actions.ts | 569, 642, 992, 1001, 1010, 1019, 1028, 1037, 1046 |
| pages-villes/actions.ts | 52, 75, 117, 132 |
| pilotage-actions.ts | 20, 40, 68 |
| properties/actions.ts | 351, 664, 831, 848, 883, 912, 940, 953, 962, 971 |
| properties/alt-actions.ts | 28 |
| properties/claude-actions.ts | 50, 57, 132, 150, 164 |
| properties/import-actions.ts | 85, 97 |
| properties/ordre/actions.ts | 26, 65 |
| properties/[id]/espace-vendeur/actions.ts | 28, 36, 46, 56, 63, 72, 80, 87, 94, 101, 108 |
| properties/[id]/photos/actions.ts | 135, 175, 205, 226, 247, 276, 295 |
| recherches/actions.ts | 89, 220, 245 |
| reglages-prix/actions.ts | 47, 71, 90 |
| reseaux/actions.ts | 22 |
| reseaux/quiz/actions.ts | 15, 24 |
| reseaux/semaine/actions.ts | 24, 29, 34, 39 |
| reviews/actions.ts | 53, 68, 95, 118, 126 |
| settings/modeles/actions.ts | 39, 68 |
| vendeurs/actions.ts | 19, 29, 41, 53, 63, 73 |

### Actions de connexion (publiques par nature)

- `auth-actions.ts` : loginAction, logoutAction, forgotPasswordAction, resetPasswordAction, enrollStartAction, enrollConfirmAction, mfaVerifyAction, mfaStatusAction. Gardes propres (Turnstile, débit limité, second facteur pour changer le mot de passe quand un facteur existe). changePasswordAction, signOutEverywhereAction et unenrollAction : garde complète.
- `passkey-actions.ts` : passkeyLoginStartAction, passkeyLoginCompleteAction, passkeyLoginReportAction (voir C2). Les quatre actions de gestion des Passkeys : garde complète.

## 6. Pages de l'admin (114)

Le nombre est la ligne de la garde. Sauf mention, c'est `requireAdminPage` : garde complète, second facteur exigé, avant toute lecture de la base. Les `generateMetadata` ne lisent que des traductions. Contrôle : **portes** découvre les 114 pages, mais n'en exécute que 15 et lit le texte des autres (C5).

### Sans la garde complète

| Page | Garde | Raison |
|---|---|---|
| login, forgot-password | aucune | publiques ; aucune donnée client (aide interne visible sur la seconde, C23) |
| reset-password | utilisateur et adresse admin, l.26-29 | lien reçu par e-mail ; aucune donnée client (C23) |
| mfa | `requireAdminPendingMfa`, l.19 | mot de passe validé, second facteur attendu |

### Garde complète

- Accueil et suivi : accueil 41 ; activite 32 ; analytics 9, performance 9, visiteurs 9 (renvois) ; controle-google 71 ; journal 42 ; journal-securite 23 ; rapport-du-jour 20 ; sante 52 ; trafic 21 ; premiers-pas 17 ; lexique 15 ; rubrique/[nom] 18.
- Sécurité : alertes-securite 19 ; alertes-securite/[id] 30 ; alertes-securite/fuite 15 ; connexions 22 ; securite 22 ; protection des noms (conformite/protection-des-noms) 15.
- Affaires : affaires 22 ; nouvelle 25 ; [ref] 26 ; [ref]/envoi 27 (C21) ; [ref]/partie 24 (C21).
- Conformité : conformite 27 ; alertes 17, puis responsable 20 ; alertes/[ref] 18, puis responsable ; alertes/nouvelle 21 ; dossiers 21 ; dossiers/[ref] 23 ; [ref]/kyc 14 ; [ref]/parcours 16 ; parcours/[question] 28 ; parcours/recap 25 ; journal 13 ; registres/[registre] 16 ; reglages 13.
- Contacts : contacts 46 ; [ref] 33 ; [ref]/modifier 16 ; [ref]/kyc 16 ; [ref]/kyc/[etape] 17 ; doublons 38 ; importer 19 ; nouveau 13 ; reprise 13.
- Demandes : leads 98 ; leads/[id] 76 ; liste-attente 62 ; liste-attente/[id] 83 ; arcova 77 ; arcova/[id] 66 ; mandats 64 ; mandats/[id] 113 ; elena-questions 22 ; reseaux-leads 20 ; vendeurs 24 ; rendez-vous-vendeur 36.
- E-mails : emails 24 ; envoi/[id] 30 (C21) ; envoi/nouveau 19 ; modeles/[id]/[langue] 29 ; signature 17.
- Estimations : estimations 23 ; [id] 103 ; new 13 ; parcours 17 ; prix-annonces 17 ; reglages-prix 26.
- Biens : properties 26 ; [id] 43 ; [id]/espace-vendeur 21 ; new 18 ; ordre 23 ; offmarket 33 ; offmarket/new 13 ; offmarket/[id]/edit 25 ; offmarket/[id]/requests 23 ; offmarket/requests 87 ; offmarket/requests/[id] 78 ; recherches 23 (C22) ; recherches/[id] 14 ; recherches/new 13.
- Ventes et rémunération : ventes-realisees 103 ; ventes-realisees/[id]/edit 25 ; remuneration 39 et remuneration/reglages 19 (`requireSalesAdminPage`, même décision).
- Contenu et réglages : blog 16 ; blog/new 14 ; blog/[id]/edit 21 ; blog/fin-standard 17 ; contenu 63 ; couleurs 20 ; documents 13 ; faq 30 ; faq/new 14 ; faq/[id] 15 ; pages-villes 22 ; pages-villes/[slug] 20 ; reviews 19 ; reviews/new 12 ; reviews/[id]/edit 17 ; settings 24 ; settings/modeles 14.
- Réseaux : reseaux 18 ; [cle] 18 ; quiz 18 ; quiz/[id] 18 ; semaine 25.

Layouts de l'admin : aucune lecture de donnée. La garde est dans chaque page, pas dans le layout.

## 7. Pages du site

Publiques par nature. Aucun contrôle d'accès ne les découvre, sauf mention.

| Page | Accès et données |
|---|---|
| espace-vendeur/[jeton] | jeton (empreinte), limite de débit avant lecture, bien tiré du jeton. Contrôle : test-espace-vendeur |
| espace-vendeur/confirmer/[jeton] | l'ouverture ne confirme rien, un bouton le fait |
| garder-contact/[jeton] | l'ouverture n'enregistre rien |
| preferences-email/[token] | lecture seule, e-mail masqué |
| quiz/[code] | quiz validés seulement. Contrôle : test-journee-quiz-liens |
| recherches, recherches/[reference] | colonnes publiques des recherches publiées ou trouvées |
| off-market, off-market/[id], off-market/arcova | vue publique seulement (C24) |
| biens, biens/[slug], villes/[ville], services/marches-actifs | biens publiés seulement |
| blog, blog/[slug], accueil | articles, avis et biens publiés seulement |
| test-bandeaux, test-scroll | fermées en production par la page et par proxy.ts |
| journal, services/mandat-exclusif, services/mandat-recherche | renvois |
| [...rest], page-introuvable | 404 |
| agence-immobiliere-luxembourg, auteur/julien-brebion, contact, faq, legal (cgu, cgv, honoraires, intelligence-artificielle, mentions-legales, rgpd), liste-attente, mandats/[type], mentions-acquisition, qui-sommes-nous, services (index, acheter, broker-international, capacite-emprunt, estimer, estimer/immeuble-de-rapport, louer, rendement-locatif, simulateurs, simulateurs/financement, vendre) | textes, formulaires, taux et tarifs publics |
