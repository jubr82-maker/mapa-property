# Inventaire des portes d'entrée du site (7 décembre 2026)

Relevé fait dans le code, sur le commit a8cc711 (celui de la production). Il décrit l'état **avant** les corrections de l'étape 1. La dernière partie dit ce qui a été corrigé ensuite.

## Comment lire les tableaux

- **Public** : n'importe quel visiteur peut l'appeler.
- **Admin complet** : adresse e-mail de la liste admin ET deuxième facteur vérifié (niveau aal2), contrôlés par le serveur.
- **Clé de session** : la base applique ses propres règles d'accès (RLS) à la personne connectée.
- **Clé publique** : la clé visible dans le navigateur, limitée par les règles d'accès de la base.
- **Clé de service** : la clé secrète du serveur, qui passe au dessus des règles d'accès. Elle ne doit servir qu'après une vérification.
- <span style="color:#C0392B">**ROUGE**</span> : vérification absente, partielle, ou laissée au navigateur.

## 1. Le proxy (`proxy.ts`)

| Porte | Qui | Vérification | Données | Clé | Constat |
|---|---|---|---|---|---|
| `/admin` et `/admin/...` | admin | session validée par Supabase (`getUser`), liste d'adresses, aal2, délai d'inactivité | cookies de session, journal de connexion | publique (session), service pour le journal | Bon. <span style="color:#C0392B">**ROUGE**</span> : délai d'inactivité de 4 heures, trop long |
| Toutes les autres pages | public | aucune (pages publiques) | liste des biens publiés et archivés | publique | Bon |
| `/api/...` | non couvert par le proxy | chaque route se protège elle même | | | Normal, voir plus bas |

Les actions serveur ne sont pas protégées par le proxy : chacune doit vérifier elle même.

## 2. Routes API de l'admin (`app/api/admin`)

| Route | Méthodes | Vérification | Données | Clé | Constat |
|---|---|---|---|---|---|
| cms/content | PATCH, POST | requireAdminRoute (admin complet) | textes du site | session | Bon |
| cms/tokens | PATCH, POST | requireAdminRoute | couleurs et polices | session | Bon |
| cms/revalidate | POST | requireAdminRoute | aucune (rafraîchit des pages) | aucune | Bon |
| estimations | POST | requireAdminRoute | estimation_requests | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : textes et nombres sans limite |
| estimations/[id] | PATCH, DELETE | requireAdminRoute | estimation_requests | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : notes et prix sans limite, identifiant non contrôlé |
| exports/estimations, exports/estimations/[id] | GET | requireAdminRoute | coordonnées et estimations | service après vérification | Bon, mais export non inscrit au journal |
| exports/estimations/[id]/avis-de-valeur | GET, POST | requireAdminRoute | estimation, ventes réalisées | service après vérification | Bon |
| exports/leads, exports/leads/[id] | GET | requireAdminRoute | coordonnées des contacts | service après vérification | Bon, mais export non inscrit au journal |
| exports/liste-attente | GET | requireAdminRoute | coordonnées | service après vérification | Bon, mais export non inscrit au journal |
| exports/mandats, exports/mandats/[id] | GET | requireAdminRoute | coordonnées, mandats | service après vérification | Bon, mais export non inscrit au journal |
| exports/offmarket-requests, exports/offmarket-requests/[id] | GET | requireAdminRoute | coordonnées, recherches | service après vérification | Bon, mais export non inscrit au journal |
| performance/psi | GET | requireAdminRoute | mesures de vitesse | service après vérification | Bon |
| properties/[id]/photos | POST | requireAdminRoute | property_images | session | Bon |
| remuneration/reglages | PUT | requireSalesAdmin (admin complet) | réglages de rémunération | session | Bon |
| revalidate | POST | requireAdminRoute, ou secret partagé | aucune (rafraîchit des pages) | aucune | <span style="color:#C0392B">**ROUGE**</span> : secret comparé de façon simple (pas à temps constant), nombre de chemins sans limite |
| upload-video | POST | requireAdminRoute | fichier vidéo sur R2 | clés R2 | <span style="color:#C0392B">**ROUGE**</span> : nom du fichier repris de l'ordinateur |
| ventes-realisees, ventes-realisees/[id] | POST, PATCH, DELETE | requireSalesAdmin | ventes réalisées | session | Bon |

## 3. Tâches de nuit (`app/api/cron`)

| Route | Vérification | Données | Clé | Constat |
|---|---|---|---|---|
| daily | secret CRON_SECRET, comparaison à temps constant, refus si le secret est absent | purge, mesures, résumé | service | Bon |
| backup | idem | toutes les tables (lecture), R2 (écriture chiffrée) | service, clés R2 | Bon |
| controle-site | idem | pages publiques, tables controle_* | service | Bon |
| controle-google | idem | Search Console, tables controle_* | service | Bon |
| apimo-sync | idem, non planifiée | biens | service | Bon |
| bce-rates | idem, non planifiée | taux | service | Bon |

## 4. Routes API publiques

| Route | Méthode | Turnstile | Limite de débit | Données | Clé | Constat |
|---|---|---|---|---|---|---|
| contact | POST | oui | en mémoire | leads, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : longueurs sans limite, débit non partagé |
| lead | POST | oui | en mémoire | leads, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : idem |
| liste-attente | POST | oui | en mémoire | leads, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : idem |
| arcova-waitlist | POST | oui | en mémoire | arcova_waitlist, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : idem |
| nda-request | POST | oui | en mémoire | leads, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : idem |
| nda-offmarket | POST | oui | en mémoire | nda_requests, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : idem, et adresse IP enregistrée en clair |
| offmarket-request | POST | oui | en mémoire | offmarket_requests, leads, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : longueurs sans limite, débit non partagé |
| estimate | POST | oui | en mémoire | estimation_requests, e-mail | service | <span style="color:#C0392B">**ROUGE**</span> : tout le formulaire reçu est enregistré tel quel, sans limite |
| chatbot (Eléna) | POST | oui, à la création d'une demande | en mémoire, plus plafond par jour et budget | chatbot_logs, leads, Claude | service | <span style="color:#C0392B">**ROUGE**</span> : coordonnées, page et langue sans limite |
| contact-reveal | POST | <span style="color:#C0392B">**ROUGE**</span> : seulement si le navigateur envoie un jeton | en mémoire | téléphone et e-mail de l'agence | aucune | À corriger |
| email-preferences | POST | non (jeton secret de 24 octets) | en mémoire | préférences e-mail | publique, par fonction | Bon, débit non partagé |
| search-ia | POST | non (aucune écriture) | en mémoire | aucune | aucune | Bon, débit non partagé |
| track | POST | non (après accord du visiteur) | en mémoire | tracking_events, property_views | service | <span style="color:#C0392B">**ROUGE**</span> : textes sans limite, sel de secours écrit dans le code |
| track-view | POST | non | en mémoire | property_views | service | <span style="color:#C0392B">**ROUGE**</span> : empreinte du visiteur calculée sans sel |
| health | GET | non | non | aucune donnée, état seulement | aucune | Bon |
| indexnow-key/[key] | GET | non (clé publique par nature) | non | aucune | aucune | Bon |
| property-gone | GET | non | non | aucune | aucune | Bon |

## 5. Actions serveur de l'admin

Toutes vérifient l'admin complet **avant** toute lecture ou écriture, sauf celles du parcours de connexion (tableau suivant).

| Fichier | Actions | Vérification | Données | Clé | Constat |
|---|---|---|---|---|---|
| arcova/actions | updateWorkflowStatus, addAdminNote, setNextFollowUp | requireAdmin | arcova_waitlist | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : statut libre, textes et dates non contrôlés |
| blog/actions | createBlogPost, updateBlogPost, deleteBlogPost, uploadBlogImage | requireAdmin | blog_posts, images | session | <span style="color:#C0392B">**ROUGE**</span> : longueurs partielles |
| blog/ending-actions | saveStandardEnding | requireAdmin | fin d'article | session | Bon |
| controle-google/actions | markIndexRequested | requireAdmin | demandes d'indexation | session | Bon |
| documents/actions | uploadDocument, toggleDocumentPublic, deleteDocument | requireAdmin | documents | session | Bon, type lu dans le contenu ; identifiants non contrôlés |
| elena-questions/actions | markUnansweredHandledAction | assertAdminAction | elena_unanswered | service après vérification | Bon |
| email-actions | sendTestEmailAction, acknowledgeOutageRequestsAction | assertAdminAction | admin_alerts, e-mail | service après vérification | Bon |
| estimations/actions | sendRefinement | requireAdmin | estimation_requests, e-mail au client | service après vérification | Bon, identifiant non contrôlé |
| faq/actions | saveFaq, deleteFaq, moveFaq | requireAdmin | faqs | session | Bon |
| leads/actions | convertLeadToMandat, exportLead, updateLeadNotes, updateWorkflowStatus, addAdminNote, setNextFollowUp, deleteLead | requireAdmin | leads, mandats | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : statut libre, textes sans limite |
| liste-attente/actions | updateWorkflowStatus, addAdminNote, setNextFollowUp | requireAdmin | leads (liste d'attente) | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : idem |
| mandats/actions | updateMandat, exportMandat, deleteMandat, updateWorkflowStatus, addAdminNote, setNextFollowUp | requireAdmin | mandats | service après vérification | <span style="color:#C0392B">**ROUGE**</span> : updateMandat acceptait n'importe quelle colonne |
| offmarket/actions | createOffmarket, updateOffmarket, deleteOffmarket, duplicateOffmarket, updateRequestStatus, updateRequestNotes, updateRequestWorkflowStatus, addRequestAdminNote, setRequestNextFollowUp | assertAdminAction ou requireAdmin | properties_offmarket, offmarket_requests | session, service après vérification | <span style="color:#C0392B">**ROUGE**</span> : longueurs sans limite |
| pilotage-actions | runPerformanceNowAction, runBackupNowAction, runControleStepAction | assertAdminAction | mesures, sauvegarde | service après vérification | Bon |
| properties/actions | updateProperty, createProperty, archiveProperty, restoreProperty, deleteProperty, purgePropertyMedia, setPropertyPublished, setPropertyFeatured, updatePropertyVideoUrl | assertAdminAction | properties, property_images | session | <span style="color:#C0392B">**ROUGE**</span> : longueurs partielles, adresse de vidéo libre |
| properties/alt-actions | savePhotoAlts | requireAdmin | property_images | session | Bon |
| properties/claude-actions | translateWithClaude, saveClaudeCredit, saveClaudeKeyExpiry, saveClaudeBudget | requireAdmin, limite par compte | textes d'annonce, Claude | session | Bon |
| properties/import-actions | importListing | requireAdmin, limite par compte | properties, Claude | session | Bon |
| properties/[id]/photos/actions | uploadPropertyPhoto, importPastedPhoto, previewPhotoEnhancement, applyPhotoEnhancement, revertPhotoEnhancement, savePropertyPhotos, deletePropertyPhoto | assertAdminAction | images | session | <span style="color:#C0392B">**ROUGE**</span> : type du fichier laissé au convertisseur (un SVG était accepté puis converti), chemin à supprimer non contrôlé |
| recherches/actions | saveSearch, setSearchStatus, deleteSearch | requireAdmin | recherches, données du client | session | Bon |
| reviews/actions | createReview, updateReview, deleteReview | requireAdmin | reviews | session | Bon |
| settings/modeles/actions | saveListingTemplate, resetListingTemplate | requireAdmin | modèles d'annonces | session | Bon |

### Parcours de connexion (ouvert par nature, contrôles propres)

| Action | Contrôle | Constat |
|---|---|---|
| loginAction | Turnstile, mot de passe, liste d'adresses | <span style="color:#C0392B">**ROUGE**</span> : aucun blocage après plusieurs échecs |
| forgotPasswordAction | Turnstile, liste d'adresses, réponse identique dans tous les cas | <span style="color:#C0392B">**ROUGE**</span> : aucune limite de débit, adresse du lien construite avec un en-tête envoyé par le navigateur |
| mfaStatusAction, mfaVerifyAction | session et liste d'adresses | <span style="color:#C0392B">**ROUGE**</span> : pas de blocage propre au site après plusieurs codes faux |
| enrollStartAction, enrollConfirmAction | session, liste d'adresses, aal2 exigé dès qu'un facteur existe | Bon |
| resetPasswordAction | lien reçu, liste d'adresses, aal2 exigé si un facteur existe | Bon |
| logoutAction | session | Bon |
| unenrollAction, changePasswordAction | assertAdminAction (admin complet) | Bon |
| passkeyLoginStartAction, passkeyLoginReportAction, passkeyLoginCompleteAction | Turnstile, tentative ouverte, liste d'adresses | Bon, débit non partagé |
| passkeyRegisteredAction, passkeyRenameAction, passkeyDeleteAction | assertAdminAction (admin complet) | Bon |

## 6. Pages de l'admin

Le proxy protège déjà toutes ces pages. La règle du projet demande une deuxième vérification dans la page elle même, pour que l'admin reste fermé même si le proxy est mal réglé un jour.

| Page | Vérification dans la page | Données | Clé | Constat |
|---|---|---|---|---|
| /admin, activite, analytics, journal, performance, sante, trafic, visiteurs | requireAdminPage | chiffres, journaux | service après vérification | Bon |
| leads, leads/[id], liste-attente, liste-attente/[id], arcova, arcova/[id] | requireAdminPage | coordonnées | service après vérification | Bon, consultation non inscrite au journal |
| mandats, mandats/[id], estimations, estimations/[id] | requireAdminPage | coordonnées | service après vérification | Bon, consultation non inscrite au journal |
| offmarket, offmarket/[id]/edit, offmarket/[id]/requests, offmarket/requests, offmarket/requests/[id] | requireAdminPage | biens confidentiels, coordonnées | session, service après vérification | Bon, consultation non inscrite au journal |
| recherches, recherches/new, recherches/[id] | requireAdminPage | recherches, données du client | session | Bon, consultation non inscrite au journal |
| documents, faq, faq/new, faq/[id], elena-questions, controle-google, blog/fin-standard, settings/modeles, securite | requireAdminPage | contenus | session | Bon |
| remuneration, remuneration/reglages | requireSalesAdminPage | rémunération | session | Bon |
| contenu | session seulement | textes du site | session | <span style="color:#C0392B">**ROUGE**</span> : ni liste d'adresses ni aal2 dans la page |
| blog, blog/new, blog/[id]/edit | aucune | articles | session | <span style="color:#C0392B">**ROUGE**</span> |
| properties, properties/new, properties/[id] | aucune | biens, brouillons compris | session | <span style="color:#C0392B">**ROUGE**</span> |
| reviews, reviews/new, reviews/[id]/edit | aucune | avis | session | <span style="color:#C0392B">**ROUGE**</span> |
| settings | aucune | adresse du compte | session | <span style="color:#C0392B">**ROUGE**</span> |
| estimations/new | session seulement | formulaire vide | session | <span style="color:#C0392B">**ROUGE**</span> |
| offmarket/new | aucune | formulaire vide | aucune | <span style="color:#C0392B">**ROUGE**</span> |
| ventes-realisees, ventes-realisees/[id]/edit | session seulement | ventes, commissions | session | <span style="color:#C0392B">**ROUGE**</span> |
| mfa | requireAdminPendingMfa (mot de passe déjà vérifié) | appareils du compte | session | Bon, prévu ainsi |
| login, forgot-password, reset-password | aucune, page publique par nature | aucune | aucune | Bon |
| /admin/auth/callback | code à usage unique de Supabase | session | publique | <span style="color:#C0392B">**ROUGE**</span> : retour accepté vers toute adresse commençant par /admin, même /adminxyz (interne, faible) |
| /admin/manifest.webmanifest | aucune, fichier public sans donnée | nom et icônes | aucune | Bon |

Même sans vérification dans la page, les règles d'accès de la base (`is_mapa_admin()`, qui exige la liste et aal2) refusaient les données à une personne connectée sans deuxième facteur. Le risque réel était donc faible, mais une seule barrière ne suffit pas.

## 7. Pages publiques qui lisent une donnée privée

| Page | Vérification | Données | Clé | Constat |
|---|---|---|---|---|
| preferences-email/[token] | jeton secret de 24 octets, contrôlé par une fonction de la base | adresse masquée, sujets choisis | publique, par fonction | Bon |
| test-bandeaux, test-scroll | fermées en production (404) | bien fictif | publique | Bon |
| robots.txt, sitemap.xml, sitemaps/[file] | public par nature | biens publiés | publique | Bon |

## 8. Ce que les corrections de l'étape 1 changent

Voir `docs/bilan-etape1.md` pour la liste des failles, leur niveau et leur état. La liste automatique des portes est refaite à chaque test par `scripts/test-etape1-portes.mts` : une nouvelle page admin, une nouvelle route ou une nouvelle action sans vérification fait échouer le test.

Portes ajoutées ou changées par l'étape 1 :

| Porte | Qui | Vérification | Données | Clé |
|---|---|---|---|---|
| /admin/connexions, acknowledgeConnectionAction | admin | admin complet | admin_connections, admin_alerts | service après vérification |
| /admin/journal-securite, acknowledgeMassAccessAction | admin | admin complet | security_journal (lecture), admin_alerts | service après vérification |
| /api/admin/exports/journal-securite (GET) | admin | requireAdminRoute (admin complet) | security_journal | service après vérification |
| toutes les routes /api/admin et toutes les actions admin | admin | en plus de l'admin complet : refus après 30 minutes sans activité, dans la garde elle même | inchangées | inchangée |
| /admin/presence (GET) | admin | requireAdminRoute | aucune, garde la session ouverte pendant une saisie | session |
| signOutEverywhereAction (page Sécurité) | admin | admin complet | sessions du compte | session |
| /api/csp-report (POST) | public, par nature | 16 Ko au plus, 20 envois par 10 minutes et par instance, format vérifié | csp_reports : règle et nom de site seulement | service, par fonction |
| passkeyRegisterStartAction, passkeyRegisteredAction | admin | admin complet, réponse de l'appareil vérifiée par le serveur | Passkeys du compte | session |
| passkeyLoginStartAction, passkeyLoginCompleteAction | personne qui se connecte | Turnstile, limite commune, blocage après échecs, réponse de l'appareil vérifiée par le serveur, liste d'adresses | session | publique (session) |
| /api/contact-reveal (POST) | public | Turnstile obligatoire, limite commune | téléphone et e-mail de l'agence | aucune |
| /api/cron/backup | tâche de nuit | CRON_SECRET, à temps constant | sauvegarde, puis contrôles du site et de Google | service, clés R2 |
| /api/cron/controle-site, /api/cron/controle-google | plus planifiées, gardées en secours | CRON_SECRET, à temps constant | tables controle_* | service |
| proxy.ts | public | ne tourne plus sur 78 adresses publiques fixes, sans donnée privée ; couvre toujours tout /admin ; refuse les articles inconnus | liste des articles publiés | publique |
