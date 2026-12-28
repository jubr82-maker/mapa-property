# Inventaire complet des défauts, audit du 28 décembre 2026

Point de départ : commit b9e9d17, tag `avant-audit-complet-20261228`.
Gravité : BLOQUANT, IMPORTANT, MINEUR. L'état de chaque défaut (corrigé, préparé pour Julien, restant) est dans `bilan.md`.

## A. Données clients

_Partie en cours : premier lot. La suite est ajoutée par lots._

### Tableau des défauts

| N° | Gravité | Fichier:ligne | Défaut | Preuve | Correction proposée |
|---|---|---|---|---|---|
| A1 | BLOQUANT | app/admin/leads/actions.ts:296-315 ; app/admin/mandats/actions.ts:80, 113, 235 | La table `mandats` garde en clair le nom, l'e-mail, le téléphone, la ville, l'adresse du bien et les notes du client. | L'insertion et les trois modifications partent sans `scellerFormulaire`. `mandats` n'est pas dans CHAMPS_FORMULAIRES (lib/security/formulaires-crypto.ts:28-41). La conversion recopie en clair un lead qui, lui, est chiffré. | Chiffrer et reprendre l'existant : voir « Chiffrer mandats » plus bas. |
| A2 | BLOQUANT | app/admin/recherches/actions.ts:182-195 | La table `property_search_private` garde en clair le nom, l'e-mail, le téléphone, l'adresse actuelle et les notes du client qui cherche. | `upsert` direct des valeurs saisies ; table créée sans contrainte (supabase/manual/execution/18_recherches_en_cours.sql:63-73) ; absente de CHAMPS_FORMULAIRES. | Même traitement que `mandats`. La clé de la table est `search_id`, pas `id` : scripts/chiffrer-existant.mts pagine par `id` et doit l'accepter. |
| A3 | IMPORTANT | lib/security/formulaires-crypto.ts:134-136 | Si FIELD_ENCRYPTION_KEY est absente ou mal écrite, les demandes du site sont enregistrées en clair, sans erreur. | `if (!key) return ligne;`. app/api/health ne contrôle pas cette clé. Le CRM, lui, refuse d'écrire (lib/conformite/chiffrement.ts). | Garder la demande (ne jamais perdre un client) mais déclencher une alerte de sécurité, et la montrer dans Santé. |
| A4 | IMPORTANT | supabase/manual/56 et précédents | La base n'empêche pas une valeur en clair dans `leads`, `estimation_requests`, `offmarket_requests`, `nda_requests`, `arcova_waitlist`. | Les contraintes `LIKE 'f1:%'` n'existent que sur les tables du CRM, de conformité et `admin_taches`. | Après reprise complète : contraintes `NOT VALID` puis `VALIDATE`. À décider avec A3 (sans clé, l'écriture serait refusée). |
| A5 | IMPORTANT | supabase/manual/execution/02_bloc_A.sql ; migrations 20260510 et 20260511 | Des règles d'accès laissent un visiteur anonyme écrire directement dans la base, en clair, sans passer par le site (ni chiffrement, ni anti-robot) : `leads`, `arcova_waitlist`, `nda_requests`, `mandate_requests`, `mandates_requests`, `offmarket_requests`, `estimation_requests`. | `leads_insert_borne`, `arcova_waitlist_insert_borne`, `nda_requests_insert_public`, `offmarket_requests_public_insert`, `estimation_requests_insert_anon`. Le SQL 45 (lignes 497-517) dit de les retirer en commentaire ; aucun SQL lu ne le fait. Elles servaient à l'ancien site, plus en ligne. | SQL pour Julien : supprimer ces règles et retirer INSERT à `anon`. Le site écrit avec la clé serveur. État réel à confirmer par la requête de lecture. |
| A6 | IMPORTANT | lib/crm/anonymiser.ts:39-57 | L'anonymisation d'un contact est incomplète : la personne reste retrouvable. | Restent : `reference_apimo`, `origine_table`, `origine_id`, `vend_commune`, `vend_prix`, note des contrôles manuels (`crm_controles_manuels`), copie complète des deux fiches dans `crm_fusions`, fiches absorbées par fusion, `crm_recherche_details`, et les tables d'origine (`leads`, `estimation_requests`, `mandats`, `property_search_private`, `offmarket_requests`, `nda_requests`, `arcova_waitlist`, `email_preferences`). | Couvrir toutes ces tables, en retrouvant la personne par son empreinte AVANT de l'effacer. Le refus des e-mails (`email_preferences`) doit rester, sous forme d'empreinte. |
| A7 | IMPORTANT | lib/crm/anonymiser.ts:54-58 | L'échec de l'effacement des messages ou de l'historique est caché, et un second essai est refusé. | Les erreurs sont seulement journalisées puis `ok: true` ; ligne 27 : `deja_anonymise`. | Effacer d'abord les tables liées, marquer `anonymise_le` en dernier, renvoyer l'erreur. |
| A8 | IMPORTANT | lib/crm/import-apimo-serveur.ts:387-417 ; lib/crm/contacts.ts:1155-1200 | Une personne anonymisée peut revenir toute seule. | Import Apimo : la fiche est reconnue par `reference_apimo` ou `origine_id` (gardés), puis `completer` remplit ses champs vides sans regarder `anonymise_le`. Reprise des demandes : l'empreinte est effacée mais le lead d'origine existe encore, donc un nouveau contact est créé. | Refuser de compléter une fiche anonymisée ; effacer aussi les tables d'origine (A6). |
| A9 | IMPORTANT | lib/pilotage/config.ts:73-90 | Aucune durée de conservation pour la plupart des données de clients. | Rien pour `leads`, `estimation_requests`, `mandats`, `property_search_private`, `offmarket_requests`, `nda_requests`, `arcova_waitlist`, `email_preferences`, `elena_unanswered`, `email_log`, `form_events`, `bo_audit_log`, `securite_evenements`, `crm_fusions`. Pour les dossiers KYC, la fin de conservation est calculée (5 ans) mais rien n'efface ni ne prévient. | Durées à fixer par Julien, puis liste « à effacer » dans l'admin, avec confirmation. |
| A10 | IMPORTANT | app/admin/leads/actions.ts:161-171 | Supprimer un lead laisse la même personne ailleurs, en clair. | Le lien `mandats.lead_id` passe à vide, le mandat nominatif reste ; le contact CRM et la copie `offmarket_requests` aussi. | Prévenir avant la suppression et proposer d'effacer les copies liées. |
| A11 | IMPORTANT | supabase/manual/48b_suppression_copies_anciennes.sql | Des copies de sauvegarde gardent des données de clients en clair, y compris celles que le site a chiffrées depuis. | Tables `*_backup_20261002` et `*_sauvegarde_20261005`. La reprise du chiffrement ne les traite pas. `leads_notifications_backup_20261002` (créée par 20261005_effacement_donnees_test.sql:50) est oubliée du 48b. | Ajouter la table oubliée ; Julien lance le 48b. |
| A12 | IMPORTANT | supabase/manual/44 (lignes 75-83) ; lib/crm/avant-premiere.ts:100 | `email_preferences` garde l'e-mail et le jeton en clair. Celui qui lit la table peut modifier les choix de chaque client. | Jeton de 32 caractères lu par `.eq("token", jeton)`. Le SQL 60, plus récent, ne garde que l'empreinte de ses jetons. | Garder l'empreinte du jeton et de l'e-mail, l'e-mail chiffré. Les liens déjà envoyés doivent continuer à marcher. |
| A13 | IMPORTANT | scripts/test-fuites.mjs:199-211 | Le contrôle des fuites ne regarde pas environ 50 tables qui contiennent des données de personnes. Il peut être au vert alors qu'une table est ouverte. | Voir « Tables oubliées par test-fuites ». | Compléter la liste, et faire échouer le contrôle si une table du SQL n'est classée nulle part. |
| A14 | IMPORTANT | app/api/contact, app/api/offmarket-request, app/api/nda-offmarket, app/api/arcova-waitlist (route.ts) | L'accord RGPD n'est ni vérifié ni daté pour ces quatre formulaires. | Aucun `rgpd_consent_at` ni contrôle d'accord, alors que nda-request, liste-attente, estimate et chatbot l'exigent. | Même règle partout. Voir aussi le domaine F. |
| A15 | IMPORTANT | app/admin/leads/actions.ts:250 | Un lead en partie illisible peut être converti en mandat avec un nom ou un e-mail remplacé par le texte « donnée illisible ». | Seuls le téléphone et le message sont comparés à LEAD_LOCKED ; pas l'e-mail, le prénom ni le nom. | Contrôler tous les champs copiés. |
| A16 | MINEUR | supabase/manual/49, 58, 67 | Textes libres de conformité et de suivi en clair : justification du risque, conditions de décision, motif de refus (dont « soupçon »), registres, avis de visite, étapes du vendeur. | Colonnes sans contrainte `f1:` et absentes de CHAMPS_CHIFFRES. Lecture réservée aux deux administrateurs. | Chiffrer d'abord `justification_risque`, `conditions_decision`, `registre_incidents_donnees.description` et `registre_demandes_autorites.objet`. |
| A17 | MINEUR | app/api/track/route.ts | Un texte de recherche tapé par le visiteur est gardé tel quel 13 mois ; il peut contenir un nom ou un numéro. | `event_data` accepte jusqu'à 30 champs de 300 caractères, sans `maskPii`. | Masquer avant l'enregistrement. |
| A18 | MINEUR | app/api/lead/route.ts, contact/route.ts | L'objet du message est gardé en clair (`leads.subject`, copié dans `source`), alors qu'il accepte un texte libre. | `RULES.subject` ; `subject` absent de CHAMPS_FORMULAIRES. | Liste fermée d'objets, ou chiffrement. |
| A19 | MINEUR | supabase/migrations/20260510_night_run.sql | Tables sans usage qui peuvent contenir des noms, e-mails et adresses en clair : `mandate_requests`, `mandates_requests`, `leads_notifications`. | Aucune des routes lues n'y écrit. | Compter les lignes, puis suppression par Julien. |
| A20 | MINEUR | admin_auth_log, bo_audit_log (SQL 06) | L'adresse IP des connexions à l'admin est gardée en clair, 12 mois pour l'une, sans limite pour l'autre. | Colonnes `ip` et `user_agent`. Seuls les administrateurs sont concernés. | Durée pour `bo_audit_log`, ou empreinte. |
| A21 | MINEUR | app/admin/leads/actions.ts (conversion) | La conversion d'un lead en mandat, qui recopie une identité, n'est pas notée au journal de sécurité. | Aucun `logSensitive` dans `convertLeadToMandat`. | Ajouter la ligne, sans donnée. |
| A22 | MINEUR | lib/crm/vues-contacts.ts:37 | Le nom d'une vue enregistrée reste en clair ; il peut contenir le nom d'un client. Les filtres, eux, sont chiffrés. | `sceller` ne chiffre que `filtres`. | Chiffrer aussi `nom`. |

<!-- PARTIE A SUITE -->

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
