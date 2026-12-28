# Phase 3 : consignes de correction

S'ajoute à consignes-agents.md (lecture avec Read, premier refus = arrêt, fichiers et scripts interdits, etc.), qui s'applique en entier. Plusieurs agents corrigent en même temps, chacun dans son lot.

## Partage

Un défaut appartient au lot qui possède le FICHIER à corriger, quelle que soit sa lettre dans l'inventaire. Lis dans inventaire.md toutes les parties, à la recherche des défauts de tes fichiers (le fichier est long : par morceaux). Ne modifie jamais un fichier d'un autre lot : si ta correction en a besoin, écris-le dans ton fichier d'état, section « Demandes à un autre lot », et préviens l'agent principal dans ta réponse finale.

| Lot | Fichiers | SQL |
|---|---|---|
| 1 Clients et CRM | lib/crm, lib/security/{formulaires-crypto,lead-crypto,field-crypto}.ts, lib/admin/recherche-empreinte.ts, app/admin/{leads,mandats,recherches,contacts,liste-attente,arcova,affaires,vendeurs}, app/api/admin/exports, app/api/admin/affaires, scripts/chiffrer-existant.mts | 78, 79 |
| 2 Conformité | lib/conformite, app/admin/conformite, app/api/admin/conformite, app/api/cron/sanctions, scripts de copie KYC | 82 |
| 3 IA | lib/ia, lib/claude, lib/elena, lib/chatbot, lib/search, lib/listing, lib/import-listing, app/api/{chatbot,search-ia}, app/admin/elena-questions, components/chatbot, app/admin/properties/{claude,alt,import}-actions.ts | 83 |
| 4 Formulaires et API publiques | app/api publiques sauf celles des lots 3 et 5, components/forms, components/contact-reveal.tsx, components/vendeur, lib/lead-insert.ts, lib/{honeypot,turnstile,rate-limit}.ts, lib/validators, lib/tracking, lib/contact, lib/geo, lib/forms, lib/security/{captcha,piege,piege-lecture,fingerprint}.ts, lib/apimo | 85 |
| 5 E-mails et vendeur | lib/email, lib/vendeur, app/admin/emails, app/admin/email-actions.ts, app/admin/estimations/*actions.ts, app/admin/properties/[id]/espace-vendeur, app/api/{email-preferences,garder-contact,espace-vendeur}, components/email, lib/push, lib/reseaux, lib/quiz, app/admin/reseaux | 81 |
| 6 Accès, stockage, secrets | proxy.ts, next.config.ts, vercel.json, lib/backup, lib/documents, lib/storage-signed-url.ts, lib/r2.ts, lib/images, lib/supabase*.ts, le reste de lib/security, lib/admin/{require-admin,admin-access,admin-emails,sales-auth,session-cookie,idle,auth-log,connections,device,recovery,security-config}.ts, app/admin/{documents,connexions,journal-securite,alertes-securite,securite}, app/admin/*-actions.ts restants, app/api/cron sauf sanctions, app/api/admin restants, app/api/health, docs/securite, docs/sauvegarde.md, .env.example, scripts de sauvegarde et de restauration, scripts/securite-ia/cherche-cles.mjs, scripts/security, scripts/test-fuites.mjs, scripts/test-etape1-documents.mts, scripts/test-tout.mjs | 80, 48b |
| 7 Site public | app/[locale], app/*.ts(x), app/globals.css, components publics restants (home, layout, legal, property, search, seo, simulators, consent, tracking, ui, blog, city...), lib/{legal,seo,consent,blog,faq,acquisition,format}*, lib/data*, lib/sitemaps.ts, lib/cities et voisins, lib/finance*, public, les textes publics de messages | 84 |
| 8 Reste de l'admin | le reste de app/admin, components/admin, lib/admin, lib/estimation, lib/pilotage, lib/payroll, lib/property*, lib/revalidate-property.ts, les textes admin_* de messages demandés par les autres lots | 86 |
| 9 Contrôles | tous les scripts test-*, controle-*, check-*, helpers (fake-supabase...), tests/seo, lib/acquisition/__tests__, proof-*, eslint.config.mjs, tsconfig.json, package.json (sans installer ni retirer de paquet) | |

messages/*.json est commun : modifie seulement tes clés, par petits Edit, dans TOUTES les langues.

## Les trois vagues (consigne de priorité de Julien, 28/12/2026)

- Vague 1, les bloquants seulement : A1 et A2 (lot 1), B1 (lot 3), F1 (lot 4), G1 et G2 (lot 5, y compris app/admin/contacts/_components/FicheView.tsx pour G2), E1 à E3 (lot 6).
- Vague 2, un seul agent, une fois la vague 1 finie, dans cet ordre exact : IA80, IA81, IA30, IA64, A44 (I196 est le même défaut que A44). Ils peuvent effacer ou toucher des données réelles de clients, remettre un bien en ligne sans accord, ou envoyer un document provisoire à un client. Pour chacun : un contrôle sur la fausse base qui échoue AVANT la correction et passe APRÈS, et un commit séparé.
  A44 : bloquer l'envoi de TOUT document qui contient encore un texte à valider. Lister pour le bilan chaque texte provisoire trouvé, avec son fichier et sa ligne, sans inventer la phrase finale.
- Vague 3, tous les lots : le reste, IMPORTANT puis MINEUR. Personne ne commence un autre « important » avant la fin de la vague 2.

## Ordre et preuve

1. BLOQUANT, puis IMPORTANT, puis MINEUR. Un commit par correction (plusieurs défauts mineurs de même nature et d'un même endroit peuvent partager un commit). Une coupure ne doit jamais faire perdre plus d'une correction.
2. Avant de corriger un défaut important ou bloquant : écris le contrôle en mémoire et constate qu'il ÉCHOUE sur le code actuel. Corrige. Constate qu'il passe. Nouveaux contrôles : `scripts/test-audit-<lot>-<sujet>.mts`, à toi seul, sans réseau ni fichier de clés, avec des personnes inventées, sortie 1 en cas d'échec.
3. Si la lecture montre que le défaut n'existe pas, ne corrige rien : écris « faux défaut » avec la preuve.
4. Un contrôle existant qui impose l'ancien comportement : le changer appartient au lot 9, sauf s'il échoue à cause de TA correction ; tu le mets alors à jour dans le même commit, aussi strict ou plus strict.
5. Aucun contrôle plus faible, aucune adresse de page changée, aucune règle du projet enfreinte (next-intl, variables CSS, pas d'emoji, pas de throw si une clé manque).
6. Corrige la cause, au plus simple. Pas de refonte, pas de nouvelle dépendance.
7. Après chaque groupe : `pnpm exec tsc --noEmit`, puis les contrôles qui touchent tes fichiers. Une erreur de type dans un fichier d'un autre lot : attends et relance, ne la corrige pas.

## SQL

- Dans supabase/manual/, avec ton numéro et un nom clair. Tu ne lances jamais rien. En tête : à quoi il sert, ce qu'il change, ce qu'il ne change pas, quand le lancer (AVANT ou APRÈS la mise en ligne du code), comment vérifier, comment revenir en arrière.
- Relançable sans dégât, dans une transaction, avec copie préalable dans une table de sauvegarde (règles actives, aucun droit pour anon ni authenticated) dès qu'il modifie des données. `to_regclass` pour une table peut-être absente.
- Le site ne doit jamais tomber en panne parce que le SQL n'est pas encore lancé, ni perdre une demande de client.

## Décisions qui n'appartiennent pas aux agents

Durées de conservation, textes juridiques, chiffres commerciaux (frais de notaire, endettement, tarifs), choix d'un prestataire, suppression de données : ne tranche pas. Prépare le code si possible, éteint ou en attente, et écris la question et ta proposition dans ton fichier d'état, section « Décisions de Julien ». Une phrase publique contredite par le code (par exemple « Google Analytics à venir ») peut être corrigée si elle ne change aucun engagement juridique.

## Suivi

Fichier `docs/audit-20261228/etat-lot-<n>.md`, à jour à chaque commit : `| Défaut | État | Preuve |`, avec UN de ces états : CORRIGÉ (commit et contrôle), PRÉPARÉ POUR JULIEN (fichier SQL ou texte), RESTANT (raison et qui agit), FAUX DÉFAUT (preuve), DOUBLON DE (numéro). CHAQUE défaut de tes fichiers y figure, sans exception. Puis « Demandes à un autre lot », « Décisions de Julien », « Refus et écarts ».

Commits : `git add` des seuls fichiers nouveaux, puis `git commit -m "..." -- <tes fichiers>`, français clair, ligne Co-Authored-By. La garde lit aussi le texte des commandes : un message de commit n'a pas à nommer un fichier de clés.

Réponse finale, 20 lignes au plus : nombre de défauts par état, bloquants et importants non corrigés avec la raison, demandes aux autres lots, décisions de Julien, contrôles lancés avec leur résultat, refus et écarts.
