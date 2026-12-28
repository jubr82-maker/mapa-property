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
| A20 | MINEUR | lib/pilotage/audit.ts:121 ; lib/admin/auth-log.ts:55 | Le navigateur des administrateurs est gardé en clair, et `bo_audit_log` n'a pas de durée de conservation. | Colonne `user_agent`. L'adresse IP, elle, est bien remplacée par une empreinte (`securityKey`) : la première version de cette ligne disait le contraire, c'était une erreur. Seules d'anciennes lignes peuvent contenir une adresse en clair. | Durée pour `bo_audit_log` ; compter les anciennes lignes. |
| A21 | MINEUR | app/admin/leads/actions.ts (conversion) | La conversion d'un lead en mandat, qui recopie une identité, n'est pas notée au journal de sécurité. | Aucun `logSensitive` dans `convertLeadToMandat`. | Ajouter la ligne, sans donnée. |
| A22 | MINEUR | lib/crm/vues-contacts.ts:37 | Le nom d'une vue enregistrée reste en clair ; il peut contenir le nom d'un client. Les filtres, eux, sont chiffrés. | `sceller` ne chiffre que `filtres`. | Chiffrer aussi `nom`. |

<!-- PARTIE A SUITE -->

## B. Envois vers une IA

### Ce qui a été lu

- Passerelle et barrières : `lib/ia/*` en entier, `lib/claude/*`, `lib/security` (mask-pii, piege, formulaires-crypto, alertes-securite, safe-log, csp), `lib/conformite` (versia, chiffrement).
- Usages : `lib/elena` (claude-answer, respond, unanswered, limits, qa, recognize), `lib/chatbot/reply`, `app/api` (chatbot, search-ia, lead, contact, track), `lib/search` (claude-fallback, url), `lib/import-listing` (extract, fields, writing-fix, fetch-image), `lib/listing` (generate, model-server, writing-suggest), `lib/images/enhance`, `lib/estimation/value-opinion-generate`, les actions admin des biens, de l'off-market, des avis, des questions d'Eléna et de la protection des noms, et les composants qui les appellent.
- Autres tiers : `lib/apimo` (push-lead, client), `lib/google/*`, `lib/pilotage` (retention, config, psi, controle-google), `lib/indexnow`, `lib/turnstile`, `lib/reseaux` (meta, leads), `lib/push/envoi`, mesure d'audience, carte des biens.
- Scripts de traduction et de génération, `supabase/sql/45_securite.sql`, `supabase/manual/62_ia_champs_envoyes.sql`, `package.json`, `next.config.ts`, `lib/legal` (intelligence-artificielle, rgpd).
- NON lu : `lib/elena/button-paths.ts`, `lib/elena/elena-qa.json`, `lib/chatbot/locked-topics.ts` et `invite.ts`, `lib/import-listing` (token, required, summary, todo, zip), les règles d'écriture de `lib/listing`, `lib/email/*`, `lib/r2.ts`, `lib/backup`, `scripts/securite-ia/garde.mjs`, `scripts/seo/*`, `scripts/proof-*`, `proxy.ts`. Pour ces fichiers et le reste du code, l'absence d'appel direct à une IA repose sur le contrôle automatique de test-passerelle-ia, dont les limites sont en B22.

Les exemples ci-dessous sont fictifs. Ils ont été comparés à la main aux règles du code : ils n'ont pas été exécutés. La phase 3 doit commencer par en faire des tests, qui doivent d'abord échouer.

### Appels à une IA

Un seul appel réseau : `lib/claude/client.ts:95`, vers `api.anthropic.com/v1/messages`, atteint seulement par `lib/ia/passerelle.ts:267`. Les cinq usages passent par la passerelle et ses barrières.

| Appel | Usage et modèle | Champs envoyés et origine | Qui déclenche | Gardé en journal |
|---|---|---|---|---|
| lib/elena/claude-answer.ts:200, depuis app/api/chatbot/route.ts:366 | Eléna, claude-haiku-5-5 | `langue`. `contenu_publie` : consigne, réponses validées, FAQ publiées, textes des pages et tarifs, biens publiés seulement (identifiant, titre nettoyé, type, transaction, ville et pays, prix, surface, chambres). `question` : dernier message du visiteur, texte libre, 500 caractères. `historique_visiteur_N` et `historique_elena_N` : 6 tours envoyés par le navigateur | Tout visiteur, si les règles fixes n'ont pas répondu. 30 par minute et par adresse, 40 par jour, 20 messages, 3 dollars par jour | `claude_usage` : noms des champs et coût. `chatbot_logs` : question masquée par `maskPii`, réponse entière. `elena_unanswered` : question masquée |
| lib/search/claude-fallback.ts:55, depuis app/api/search-ia/route.ts:32 | Recherche, claude-haiku-5-5 | `phrase` : texte libre du visiteur, 300 caractères au plus | Tout visiteur, si l'analyseur n'a rien compris. 30 par minute et par adresse | `claude_usage` |
| lib/claude/translate-listing.ts:33, depuis app/admin/properties/claude-actions.ts:98 | Traduction en et de, claude-sonnet-5-5 | `title`, `description` (HTML), `short` : formulaire du bien | Admin, après aperçu et accord. 6 par 10 minutes | `claude_usage`, avec l'identifiant du bien |
| lib/claude/translate-fields.ts:37, depuis app/admin/offmarket/actions.ts:191 | Traduction off-market, claude-sonnet-5-5 | `title`, `description`, `short_pitch`, `hl_N` : table `properties_offmarket` | Admin à l'enregistrement, mais toujours refusé (B11) | Rien, car rien ne part |
| app/admin/properties/import-actions.ts:126 | Lecture d'une annonce collée, claude-haiku-5-5 | `texte_annonce` : texte collé, nettoyé, 15 000 caractères | Admin, après aperçu et accord. 10 par 10 minutes | `claude_usage` |

Aucune image, aucun nom de fichier ni aucune métadonnée ne part vers une IA. Aucune nouvelle tentative ne renvoie un message d'erreur à l'IA. Sans IA : rédaction d'annonces, conseils d'écriture, avis de valeur, avis clients, retouche des photos (outil local). Les deux scripts Mistral restants affichent un message et s'arrêtent. Aucune dépendance Mistral, Groq, OpenAI ou autre dans `package.json`.

### Tableau des défauts

| N° | Gravité | Fichier:ligne | Défaut | Preuve | Correction proposée |
|---|---|---|---|---|---|
| B1 | BLOQUANT | lib/ia/nettoyage.ts:255, 302 et 501 ; lib/security/mask-pii.ts:33 | Un téléphone écrit avec certains séparateurs part en clair chez Anthropic, depuis Eléna, la recherche ou une annonce. | « Rappelez-moi au 621 - 123 - 456 », « 621 / 123 / 456 », « 621,123,456 », ou avec un tiret demi-cadratin. La règle accepte un seul séparateur parmi espace, point, barre et tiret ; le contrôle final en accepte deux, sans la virgule. Contredit rgpd.ts:80. | Retirer tout ce qui n'est pas un chiffre entre deux chiffres avant de comparer, dans les trois endroits. Garder les prix et les surfaces. |
| B2 | IMPORTANT | lib/ia/barrieres.ts:131 et 186 ; lib/ia/nettoyage.ts:72-83 et 461 | Un nom de famille qui est aussi un mot courant part en clair après « famille », « Familie », « vendu par », « verkauft von », « sold by ». | « La famille Blanc vend sa maison à Mersch », « Familie Stein ». Ces formules manquent dans la liste, le mot est dans les mots courants, et un nom de contact seul n'est pas indexé dans ce cas. Aucun signal. « Vendeur : Bach » est en revanche bien masqué. | Ajouter ces formules dans les 3 langues et masquer le mot qui suit, même courant. |
| B3 | IMPORTANT | lib/ia/nettoyage.ts:21 ; components/admin/RichTextEditor.tsx:66 | La mise en forme d'une annonce cache des données aux barrières. | La description envoyée est du HTML : « Madame &lt;strong&gt;Stein&lt;/strong&gt; », « 26 &lt;b&gt;12&lt;/b&gt; 34 56 », ou un numéro séparé par des espaces insécables écrites en code. `normaliser` ne retire ni balises ni codes. | Passer aussi les barrières sur le texte sans balises ni codes HTML. |
| B4 | IMPORTANT | lib/ia/nettoyage.ts:306-309 ; lib/ia/barrieres.ts:295-300 ; lib/security/mask-pii.ts:37-44 | Des adresses exactes ne sont pas reconnues. | « Am Bach 12 », « Im Feld 8 », « cité du Bois 12 », « 12 clos du Bois », « rue de l'Alzette, n° 12 » ; manquent aussi val, résidence, domaine, passage, cour. | Compléter les types de voie en fr, de, en et lb, et accepter le numéro avant ou après. |
| B5 | IMPORTANT | lib/ia/nettoyage.ts:183 | Une date de naissance passe si le mot « le » ne suit pas « né ». | « née à Wiltz le 3 mai 1980 », « née 3 mai 1980 ». | Chercher une date dans les mots qui suivent « né », « geboren », « born ». |
| B6 | IMPORTANT | lib/ia/barrieres.ts:288 ; lib/ia/nettoyage.ts:257, 485-486 et 508 | Des numéros écrits en lettres ou groupés autrement passent. | Seuls 6 chiffres isolés de suite, en fr, en ou de, sont vus. Passent : « six cent vingt et un, cent vingt-trois... », « zwo », le luxembourgeois, le portugais. Dans une annonce : « 261234 », « 26 1234 », « 6 2 1 1 2 3 4 5 6 ». Un numéro de 6 ou 7 chiffres finissant par 00 est gardé pour un visiteur. | Reconnaître dizaines et centaines, ajouter lb et pt, contrôler les chiffres isolés et les suites de 6 chiffres hors prix. |
| B7 | IMPORTANT | lib/ia/contacts-base.ts:72-75 ; app/api/contact/route.ts:58-65 | La liste des noms de clients est incomplète. | Elle lit `crm_contacts` et `leads.first_name`, `last_name`. La page Contact n'écrit que `leads.name` : aucun de ses expéditeurs n'est protégé. Manquent aussi `estimation_requests`, `offmarket_requests`, `nda_requests`, `arcova_waitlist`, `mandats`, `property_search_private` et les titulaires des dossiers KYC. | Lire toutes ces tables. Une table illisible doit provoquer le refus. |
| B8 | IMPORTANT | lib/ia/contacts-base.ts:69 | Si l'adresse ou la clé de la base manque, la barrière s'ouvre au lieu de refuser. | Liste vide rendue avec `ok: true`. Le commentaire (lignes 8-11) dit que c'est voulu. Une panne de lecture ou de déchiffrement, elle, refuse bien. | Refuser aussi dans ce cas, sauf dans les tests avec un faux envoi. |
| B9 | MINEUR | lib/ia/contacts-base.ts:55 | La liste des noms peut sauter des lignes, et un nouveau contact n'est protégé qu'après 5 minutes. | Lecture par pages sans tri ; mémoire de 5 minutes. | Trier par clé ; vider la mémoire à la création d'un contact. |
| B10 | IMPORTANT | lib/ia/passerelle.ts:146-149 | Après une réponse d'Eléna qui donne l'adresse ou le téléphone de l'agence, ou après un message bloqué, les questions suivantes qui demandent l'IA sont refusées, tant que ce tour est dans les six derniers. | L'adresse de l'agence est retirée avant contrôle dans `contenu_publie`, pas dans l'historique. | Retirer l'adresse de l'agence aussi dans les tours d'Eléna ; enlever le tour bloqué au lieu de refuser tout l'envoi. |
| B11 | IMPORTANT | app/admin/offmarket/actions.ts:151-153, 191 et 436-449 ; components/admin/OffmarketForm.tsx | La traduction des biens off-market ne peut jamais marcher. Les textes anglais et allemands restent vides ou anciens. | Aucun accord n'est transmis à la passerelle, qui refuse toujours. Le formulaire n'a aucun champ EN ou DE. Titre et description étant toujours dans l'enregistrement, l'avis « traduction bloquée » revient à chaque sauvegarde, contrairement au commentaire (715-718). | Bouton de traduction avec aperçu et accord, comme pour les biens publics, et champs EN et DE modifiables. |
| B12 | IMPORTANT | app/api/chatbot/route.ts:124 ; lib/elena/unanswered.ts:13 | Des noms et numéros de visiteurs restent en clair dans `chatbot_logs` et `elena_unanswered`. | Seul `maskPii` est appliqué, plus faible que la passerelle : les numéros de B1 et un nom sans « je m'appelle » passent. `elena_purge_logs` (45_securite.sql:243-259) n'efface que `chatbot_logs` ; pour l'autre table, voir A9. | Même nettoyage que la passerelle avant l'enregistrement, et durée pour `elena_unanswered`. |
| B13 | MINEUR | app/admin/elena-questions/page.tsx:32 | La question d'un visiteur est mise dans une adresse de l'admin, donc dans les journaux d'accès. | Texte passé en paramètre de lien. | Passer l'identifiant de la question. |
| B14 | IMPORTANT | lib/search/url.ts:99 ; components/consent/ConsentGatedAnalytics.tsx:120-125 ; lib/tracking/track.ts:150 ; app/api/track/route.ts:100 | Le texte tapé dans la recherche, s'il n'est pas compris, part chez Google Analytics et reste 13 mois dans nos statistiques. | Il est mis dans l'adresse (`/biens?q=...`, 200 caractères bruts), et GA4 reçoit l'adresse entière. Même effet pour une ville tapée à la main (`city`). Complète A17. | Retirer `q` et `city` libres de l'adresse envoyée à la mesure d'audience et à `tracking_events`. |
| B15 | IMPORTANT | lib/legal/intelligence-artificielle.ts:25-56 (et en, de) | La page publique sur l'IA est incomplète. | Elle ne cite ni Anthropic, ni la recherche en texte libre, ni la lecture et la traduction des annonces, ni le masquage, ni le transfert hors UE. Même sujet que J6. | Corriger avec J6, dans les 3 langues. |
| B16 | IMPORTANT | lib/legal/rgpd.ts:70-88 (et en, de) | Des destinataires de données manquent dans la politique. | Apimo reçoit nom, e-mail, téléphone et message d'un client si l'envoi est actif (lib/apimo/push-lead.ts:65-80) : non cité. Manquent aussi OpenStreetMap et les services de notification. Google et la mesure d'audience : voir J3. | Ajouter ces destinataires. Texte à valider par Julien. |
| B17 | IMPORTANT | lib/legal/rgpd.ts:80 | La politique promet que les coordonnées sont masquées avant l'envoi à l'IA. Ce n'est pas toujours vrai. | B1 à B7. | Corriger le code ; ne pas affaiblir la promesse. |
| B18 | MINEUR | components/property/fiche/FicheLocationMap.tsx:70 | La carte d'un bien envoie l'adresse IP du visiteur à OpenStreetMap, sans accord ni mention. | Images chargées depuis `tile.openstreetmap.org`. | Afficher la carte au clic, ou servir les images par le site, et le dire dans la politique. |
| B19 | MINEUR | lib/ia/barrieres.ts:220 ; lib/ia/nettoyage.ts:260 | Noms courts ou composés mal reconnus. | Une initiale sans point (« O Bertrange ») passe ; un nom composé n'est connu qu'en entier ; un nom de 2 lettres (« Li ») est gardé. | Indexer chaque partie d'un nom composé ; accepter l'initiale sans point. |
| B20 | MINEUR | lib/ia/passerelle.ts:146 et 250 | Un refus de la passerelle n'est visible nulle part dans l'admin. Une seule FAQ publiée avec un téléphone ou une adresse autre que ceux de l'agence arrête toute l'IA d'Eléna en silence. | Seulement un `console.warn`. | Compter les refus et alerter, sans le texte. |
| B21 | MINEUR | app/api/search-ia/route.ts ; lib/elena/limits.ts:24 | Pas de plafond de dépense par jour pour la recherche. Celui d'Eléna laisse passer si la dépense est inconnue. | Seule limite de la recherche : 30 par minute et par adresse. `spentUsd !== null` exigé pour bloquer. | Plafond commun par jour ; dépense inconnue : refuser. |
| B22 | IMPORTANT | scripts/test-passerelle-ia.mts:147 et 163 ; lib/ia/contournements.ts:10 | Les quatre contrôles sont au vert alors que B1 à B7 existent. | Aucun cas pour ces écritures. Un nom qui est aussi un mot courant ou un village est une limite acceptée en commentaire. Ligne 163 : une réponse `ok` est acceptée. La recherche d'appels cachés ignore les fichiers .py, .sh, .jsx et une partie des scripts, et sa liste de sites d'IA est fermée. | Ajouter chaque exemple comme cas qui doit être bloqué ou masqué ; couvrir tous les fichiers. |
| B23 | MINEUR | lib/ia/passerelle.ts (paramètre `valeursConnues`) | Une protection prévue ne sert jamais. | Aucun des cinq appels ne fournit `valeursConnues`, par exemple le nom du vendeur ou l'adresse exacte du bien traduit. | La remplir pour la traduction, à partir du bien et de son mandat. |

### Autres envois vers des tiers

Avec une donnée personnelle :

| Destinataire | Ce qui part | Condition |
|---|---|---|
| Apimo (lib/apimo/push-lead.ts:65-80, depuis app/api/lead/route.ts:180-205) | Prénom, nom, e-mail, téléphone, message, référence du bien, langue | Demande sur un bien Apimo, et les 3 variables APIMO présentes. Voir B16 |
| IONOS (e-mails) | Contenu des e-mails de demande | Variables SMTP présentes. Cité dans la politique |
| Cloudflare Turnstile (lib/turnstile.ts:15-16) | Jeton et adresse IP du visiteur | Formulaires. Cité |
| Google Analytics, Vercel Analytics, Speed Insights, Cloudflare | Adresse IP, page vue ; `q` et `city` au moins pour Google (B14) | Après accord. Coupé sur les pages à jeton, sous réserve de J1 |
| OpenStreetMap | Adresse IP | Fiche d'un bien avec carte (B18) |

Sans donnée personnelle : lecture des statistiques Google, Search Console, PageSpeed, IndexNow, taux de la BCE, notifications (texte fixe). Meta est désactivé. Sentry est dans `package.json` mais aucune configuration n'est suivie dans git : rien ne part. Immotop : aucun envoi, seulement la lecture d'un texte collé et le téléchargement de ses images.

### Vérifié et bon

- Un champ non déclaré fait refuser tout l'envoi. Une liste de noms illisible, un déchiffrement raté ou une erreur de nettoyage aussi.
- L'accord donné sur un aperçu est lié au texte exact et vérifié côté serveur ; il expire après 15 minutes.
- Les valeurs chiffrées (`f1:`, `h1:`) et la fiche piège sont bloquées à la sortie.
- Un message de rôle « système » envoyé par le navigateur est écarté. L'historique reste falsifiable, mais il passe les mêmes barrières.
- `claude_usage` ne garde aucun contenu. Les biens off-market ne sont pas donnés à Eléna.
- « Tester la protection des noms » n'appelle aucune IA et n'enregistre rien.

Contrôles lancés, sans réseau : test-passerelle-ia 16 réussis, test-barriere-ia 34 réussis, test-garde-ia 303 vérifications, test-elena 40 réussis, 0 échec. Voir B22 : ce résultat ne prouve pas l'absence de trou.

### À vérifier sur la vraie base ou par Julien

- Les variables APIMO sont-elles présentes en production ? Si oui, B16 est à traiter en premier parmi les textes.
- Les variables de la base et la clé Anthropic sont-elles bien présentes en production (B8) ?
- Des lignes de `chatbot_logs`, `elena_unanswered` et `tracking_events` contiennent-elles déjà des numéros ou des noms ? Reprise à faire après la correction de B12 et B14.
- Le SQL 62 et le SQL 45 ont-ils été lancés ?
- Contrats de sous-traitance avec Anthropic et Apimo : à retrouver.

### Refus et commandes hors règle

Aucun refus. Aucune commande interdite : terminal utilisé pour `git ls-files`, `git commit` et les quatre contrôles cités.

## C. Accès

<!-- PARTIE C -->

## D. Secrets

<!-- PARTIE D -->

## E. Stockage

### Ce qui a été lu

- Code : `lib/storage-signed-url.ts`, `lib/r2.ts`, `lib/backup/*`, `lib/conformite` (fichiers, copie hors ligne, chiffrement, journal, écran dossier, documents/pieces et dossier), `lib/images/*`, `lib/import-listing` (fetch-image et zip), `lib/documents`, `lib/crm/anonymiser.ts`, `lib/pilotage` (retention et config), `lib/vendeur/espace.ts`, `lib/security/controle-fuite.ts`, les actions admin (documents, photos, off-market, pages villes, blog, conformité, RBE, sauvegarde), toutes les routes `app/api/admin/exports`, les routes de téléchargement de la conformité et des affaires, `upload-video`, la tâche `backup`, `next.config.ts`, `vercel.json`, `.vercelignore`, `.gitignore`.
- SQL : migrations de mai 2026 (documents, off-market) et du 18 septembre, corrections du 5 octobre, exécution 01 à 06, 09 à 11, 14, 21, 22, SQL 44 à 60, manuels 62 à 74.
- Scripts et notices : sauvegarde, restauration, copie KYC, relecture KYC, migration des vidéos, `docs/sauvegarde.md`, `plan-de-reprise.md`.
- NON lu : `lib/vendeur/gestion.ts`, `mandat.ts` et `actions-possibles.ts`, le reste de `lib/import-listing`, `lib/reseaux/image.ts` et `lib/quiz/image.ts` (en-têtes de cache des images), `lib/crm/pack.ts`, `lib/crm/controles.ts`, SQL 39 à 43, migrations 20260510 et 20260701, `05_bloc_C`, archivage des biens. Aucun contrôle n'a été lancé.

### Tableau des défauts

| N° | Gravité | Fichier:ligne | Défaut | Preuve | Correction proposée |
|---|---|---|---|---|---|
| E1 | BLOQUANT | supabase/migrations/20260511_documents.sql:45-48 | Le bucket `documents` (mandats, pièces KYC) est dit privé, mais une règle permet à tout le monde de lister et lire tous ses fichiers avec la clé publique du site. | Règle `documents_storage_public_read` : lecture si `bucket_id = 'documents'`, sans condition d'admin. Aucun fichier du dépôt ne la retire : 20261005_correction_regles_acces.sql:69-71 ne change que l'écriture, 02_bloc_A.sql:324-325 saute exprès les lectures publiques, 49_crm_conformite.sql:866 dit encore « une regle de lecture est publique ». | SQL pour Julien : retirer cette règle, la remplacer par une lecture réservée à `is_mapa_admin()`, bucket en `public = false`. État réel à confirmer avec `lecture-structure.sql`. |
| E2 | BLOQUANT | lib/backup/export.ts:28-49 ; docs/sauvegarde.md:22-32 | Aucun fichier du stockage n'est sauvegardé automatiquement : ni mandats, ni photos, ni vidéos, ni pièces KYC. Un bucket effacé est perdu. | L'export ne lit que les tables. Seule la copie KYC mensuelle, faite à la main, prend les fichiers de `conformite`. Pour le reste, la notice conseille un outil à lancer soi-même. | Copie des buckets vers R2, chiffrée pour `documents`, et alerte si elle est trop ancienne. |
| E3 | BLOQUANT | scripts/restore-backup.mjs:76-117 | La restauration ne peut pas marcher avec la base actuelle. | Tout est dans une seule transaction arrêtée à la première erreur. Base vide : les types maison (49_crm_conformite.sql:57-105) et les fonctions utilisées dans des contrôles (`jsonb_que_des_nombres`, 56_barriere_ia.sql:170-171) ne sont pas dans la sauvegarde (22_sauvegarde_catalogue.sql:13-14), et des tables renvoient à `auth.users`, non sauvegardée (69_menu_admin.sql:26, 20260511_admin_offmarket.sql:34). Base préparée avec les SQL : `CREATE TABLE` (ligne 87) échoue car la table existe. | Ajouter un mode « données seulement » dans une base préparée, sauvegarder types et fonctions, traiter `auth.users`, puis essai sur une base locale avec un schéma complet. |
| E4 | IMPORTANT | lib/security/controle-fuite.ts:93-106 | Le contrôle de fuite quotidien ne regarde que l'espace `conformite`. Il reste vert alors que `documents` est lisible (E1). | Boucle sur `BUCKET_CONFORMITE` seulement. La liste des tables (39-47) oublie aussi `documents`, `crm_demandes`, `vendeur_*`, `crm_envois`, `admin_taches` et `push_abonnements`. | Tester aussi `documents` et `offmarket-photos` ; compléter la liste des tables. |
| E5 | IMPORTANT | supabase/manual/execution/02_bloc_A.sql:424 | Le contrôle final du SQL signale une lecture publique du stockage par un simple « INFO ». | Une fuite de mandats y passe pour normale. | Erreur pour tout bucket hors de la liste des buckets publics voulus. |
| E6 | IMPORTANT | app/admin/documents/actions.ts:43-46 ; components/admin/DocumentsManager.tsx:32 | Mandats et pièces « kyc » déposés dans `documents` sans chiffrement. | L'envoi prend le fichier brut, alors que `conformite` chiffre tout (lib/conformite/fichiers.ts). | Chiffrer comme dans `conformite`, ou retirer « mandat » et « kyc » de ce module et renvoyer vers la conformité. Reprise des fichiers existants par script. |
| E7 | IMPORTANT | app/admin/documents/page.tsx:24-29 ; lib/storage-signed-url.ts:15 | Un lien de 60 minutes est créé pour chaque document à chaque affichage de la liste, sans ligne au journal. Quiconque a le lien peut ouvrir le fichier. | Signature en boucle, avant tout clic. | Route protégée comme pour les pièces KYC, une ligne au journal par ouverture, plus de lien en liste. |
| E8 | IMPORTANT | lib/storage-signed-url.ts:60-67 | Si la signature échoue, la fonction rend l'adresse publique permanente. | `signed ?? storedUrl`. | Rendre `null` et afficher « indisponible ». |
| E9 | IMPORTANT | lib/pilotage/config.ts:73-92 | Rien n'efface les pièces KYC à la fin de la conservation de 5 ans. | `fin_conservation` est calculée (49_crm_conformite.sql:511-526), mais aucune règle ni fonction de purge ne la lit. Les clés `ON DELETE RESTRICT`, le déclencheur 52:50-64 et le journal 49:756-770 interdisent même l'effacement. | Liste « à effacer » dans l'admin, puis effacement confirmé des fichiers et des lignes, avec trace. Durées à valider par Julien. |
| E10 | IMPORTANT | lib/conformite/ecrans/dossier.ts:1003-1007 ; app/admin/contacts/controles-actions.ts:108-121 | Remplacer une pièce KYC ou un extrait RBE laisse l'ancien fichier dans le stockage sans aucune trace dans la base. Il ne pourra jamais être retrouvé ni effacé. | La mise à jour écrase le chemin ; l'ancien n'est ni supprimé ni noté. Si l'écriture en base échoue après le dépôt, même résultat. | Garder l'ancien chemin dans un historique ; en cas d'échec, supprimer le fichier qui vient d'être déposé. |
| E11 | IMPORTANT | lib/crm/anonymiser.ts:54-58 | L'anonymisation d'un contact laisse l'extrait RBE, et annonce un succès même si une partie a échoué. | `rbe_fichier_chemin` n'est pas traité ; les erreurs sur `crm_demandes` et `crm_historique` sont seulement écrites dans la console, puis `ok: true`. | Traiter le fichier selon la règle de conservation, rendre une erreur si une étape échoue. |
| E12 | IMPORTANT | app/admin/properties/actions.ts:878-903 et 910-935 | Supprimer un bien laisse ses photos et vidéos en ligne, publiques, sans moyen de les effacer ensuite depuis l'admin. | `deleteProperty` ne touche pas au stockage ; la purge n'est possible qu'avant. L'original d'une photo améliorée n'est jamais effacé ; l'échec d'effacement d'une vidéo n'est pas traité (ligne 930). | Purger les médias avant la ligne, en listant le dossier du bien ; signaler tout échec. |
| E13 | IMPORTANT | components/admin/PhotoManager.tsx:155 | Une photo retirée d'une annonce peut rester publique sans que personne le sache. | `void onDelete(path).catch(() => undefined)` : erreur avalée ; onglet fermé avant la fin, même effet. | Effacer côté serveur après l'enregistrement et afficher l'échec. |
| E14 | IMPORTANT | app/api/admin/upload-video/route.ts | La position GPS et les autres informations d'une vidéo restent dans le fichier publié sur R2. | Le fichier mp4 est déposé tel quel ; seules les photos sont reconverties. | Retirer ces informations avant l'envoi, ou refuser une vidéo qui contient une position. |
| E15 | IMPORTANT | .gitignore ; .vercelignore ; scripts/restore-backup.mjs:10 | La commande documentée écrit toutes les données clients en clair dans `restauration.sql`, à la racine du projet. Ce fichier peut partir dans git et chez Vercel. | Aucun des deux fichiers d'exclusion ne contient `restauration.sql` ni `*.sql.gz`. | Ajouter ces motifs aux deux fichiers ; refuser une sortie dans le dossier du projet. |
| E16 | IMPORTANT | lib/backup/export.ts:35-40 | Au-delà de 1 000 lignes, la sauvegarde peut oublier ou répéter des lignes. | Tri sur la première colonne de la clé seulement. Ex. : `liens_clics` (code, jour), `prix_officiels_lignes` (import, commune), `admin_taches_cochees` (clé, jour). Le contrôle compare avec un nombre tiré du même export (nightly.ts:34-39) : il ne voit rien. | Trier sur toutes les colonnes de la clé et comparer avec un comptage fait par la base. |
| E17 | IMPORTANT | scripts/copie-hors-ligne-kyc.mts:122-157 | Une copie KYC incomplète est enregistrée comme réussie. | Les pièces introuvables et tables absentes sont seulement comptées ; le script finit sans erreur. | Finir en erreur visible et ne pas remettre le rappel mensuel à zéro. |
| E18 | IMPORTANT | scripts/relire-copie-kyc.mts ; lib/conformite/copie-hors-ligne.ts:358-367 | La copie KYC ne peut être restaurée que sur une base d'essai. Aucun outil pour un vrai sinistre. | `adresseDeTest` n'accepte que la machine locale. | Mode de reprise réelle vers un nouveau projet vide, avec confirmation tapée. |
| E19 | IMPORTANT | docs/securite/plan-de-reprise.md:57-59 | Le plan de reprise est périmé : il s'arrête au SQL 45 et compte sur une « copie mensuelle » des photos et documents qu'aucun script ne fait. | Les SQL 46 à 60, 62 à 74 et les migrations manquent. | Réécrire l'ordre complet. |
| E20 | MINEUR | lib/backup/nightly.ts | Après l'envoi, la sauvegarde n'est pas relue, et une chute du nombre de lignes n'alerte personne. | Aucune lecture après dépôt, aucune comparaison avec la veille. | Relire, déchiffrer, comparer avec la veille. |
| E21 | MINEUR | lib/pilotage/config.ts:49 ; app/admin/pilotage-actions.ts:39-50 | 30 sauvegardes manuelles font disparaître toutes les anciennes. | La rotation garde 30 fichiers, manuels compris ; un lancement toutes les 5 minutes est permis. | Compter à part, ou garder une copie par jour. |
| E22 | MINEUR | scripts/backup-supabase-to-r2.mjs:49 et 192-204 | La sauvegarde manuelle efface aussi les sauvegardes de nuit de plus de 30 jours, même si celles-ci sont arrêtées. | Préfixe `backups/`, qui contient `backups/nightly/`. | Limiter à son propre préfixe et garder toujours les dernières. |
| E23 | MINEUR | scripts/backup-supabase-to-r2.mjs ; scripts/restore-backup.mjs:171 et 180 | Le mot de passe de la base passe dans la ligne de commande, lisible par les autres programmes du Mac. | Adresse complète donnée en argument à psql et pg_dump. | Passer par une variable d'environnement du programme lancé. |
| E24 | MINEUR | supabase (tous les SQL lus) | Aucun bucket n'a de limite de taille ni de types permis dans la base. | Ni `file_size_limit` ni `allowed_mime_types`. Les limites sont seulement dans le code. | Les poser par SQL pour chaque bucket. |
| E25 | MINEUR | supabase/manual/execution/09_nettoyage.sql:89-96 | Les buckets publics `Documents`, `Logo`, `Videos`, `photos`, `blog-covers` et `property-images` ont été créés à la main, sans SQL. `Documents` et `documents` se distinguent par une seule majuscule. | `Documents` sert aux PDF publics (components/legal/LegalLayout.tsx:74) ; risque de déposer un mandat au mauvais endroit. | Écrire leur définition ; renommer à terme le bucket public. |
| E26 | MINEUR | app/admin/documents/actions.ts:51-57 ; app/admin/conformite/documents-actions.ts:69-73 ; app/admin/pages-villes/actions.ts ; app/admin/blog/actions.ts:180-234 | Fichiers orphelins : si l'écriture en base échoue après l'envoi, le fichier reste. Une couverture remplacée ou un article supprimé laisse aussi l'image. | Aucun effacement en cas d'échec, ni à la suppression de l'article. | Effacer en cas d'échec ; ajouter un contrôle qui liste les fichiers sans ligne. |
| E27 | MINEUR | app/admin/pages-villes/actions.ts:5-6 | Une photo de commune masquée reste publique, et rien ne permet de l'effacer. | Dit dans le commentaire ; aucun droit DELETE dans 46. | Effacement réel depuis l'admin. |
| E28 | MINEUR | app/admin/documents/actions.ts | Les photos déposées comme documents gardent leur position GPS. Le titre, qui peut être un nom de client, est écrit en clair dans le journal d'admin (63 et 100). | Fichier déposé tel quel ; `title` dans `diff`. | Reconvertir les images ; ne noter que l'identifiant. |
| E29 | MINEUR | lib/security/file-type.ts:86-90 | Un fichier Word et un fichier Excel sont distingués par leur nom seulement. | Même signature ZIP pour les deux. | Lire la liste interne du fichier. |
| E30 | MINEUR | lib/admin/property-photos-save.ts:19-21 | Une photo hébergée ailleurs est acceptée si son chemin ressemble à celui du bucket. | Seul le chemin est contrôlé, pas le nom du site. | Exiger l'adresse Supabase du projet. |
| E31 | MINEUR | lib/images/process-upload.ts:134-138 ; lib/images/enhance.ts ; lib/import-listing/zip.ts | Images HEIC, images améliorées et fichiers ZIP : pas de limite sur la taille une fois décompressés. | La limite de 120 millions de points vient après la conversion HEIC. | Poser la limite avant. |
| E32 | MINEUR | lib/import-listing/fetch-image.ts | La protection contre les adresses internes ne vérifie que le nom du site, pas l'adresse IP obtenue. | Aucune résolution DNS. | Vérifier l'adresse IP finale. |
| E33 | MINEUR | app/api/admin/upload-video/route.ts ; app/admin/properties/actions.ts | Le code permet 50 Mo, mais Vercel refuse un envoi de plus de 4,5 Mo. Une vidéo remplacée reste sur R2, et l'envoi n'est pas journalisé. | Vidéo reçue dans le corps de la requête ; `updatePropertyVideoUrl` n'efface rien. | Envoi direct vers R2 par lien signé court ; effacer l'ancienne vidéo. |
| E34 | MINEUR | lib/image-hosts.ts:11-13 ; next.config.ts:130 | Une image ouverte par lien signé et passée par l'optimiseur resterait 31 jours en cache, bien après la fin du lien. | Chemin `/object/sign/` autorisé et `minimumCacheTTL` de 31 jours. | Retirer ce chemin de la liste. |
| E35 | MINEUR | app/api/admin/exports/estimations/route.ts:65-70, leads/route.ts:96, mandats/route.ts:111, offmarket-requests/route.ts:91 | Si la lecture échoue, l'export donne un fichier vide au lieu d'une erreur. Il est aussi coupé à 100 ou 500 lignes sans le dire. | Erreur jamais lue, `?? []`, `limit(100)` ou `limit(500)`. | Rendre une erreur et indiquer la coupure. |
| E36 | MINEUR | app/admin/offmarket/actions.ts | Supprimer un bien off-market n'efface pas les fichiers cités ; le dupliquer copie le lien du mandat signé vers le nouveau bien. | `deleteOffmarket` efface la ligne seulement ; `duplicateOffmarket` copie `signed_mandate_url`. | Ne pas copier ce champ ; effacer les fichiers. |
| E37 | MINEUR | lib/conformite/ecrans/dossier.ts:956-957 | Une erreur de lecture passe pour « pas de pièce » et peut créer un doublon. Une pièce peut aussi être notée « reçue » sans fichier. | `pieceExistante` ignore l'erreur ; `modifierStatutPiece` ne vérifie pas le fichier. | Arrêter sur erreur ; prévenir quand aucun fichier n'est joint. |
| E38 | MINEUR | scripts/migrate-videos-supabase-to-r2.mjs | Les vidéos copiées vers R2 restent aussi dans les anciens buckets publics. | Aucun effacement après la copie. | Effacement par Julien après vérification. |

### Buckets et espaces

| Espace | Accès selon le code et le SQL | Contenu |
|---|---|---|
| `documents` (Supabase) | Déclaré privé, lecture ouverte à tous par règle (E1) | Mandats, pièces, documents admin, en clair |
| `conformite` (Supabase) | Privé, admin en double authentification ou serveur | Pièces KYC, extraits RBE, documents signés, tous chiffrés |
| `offmarket-photos` (Supabase) | Privé et sans règle après 02_bloc_A.sql:294-311, s'il a été lancé | Vide selon ce fichier |
| `property-images`, `blog-covers` (Supabase) | Publics | Photos des biens (même non publiés), des communes et du blog |
| `Documents`, `Logo`, `Videos`, `photos` (Supabase) | Publics, anciens | PDF légaux, logos, anciennes vidéos |
| Bucket vidéos (R2) | Public | Vidéos des biens et de l'accueil |
| Bucket des sauvegardes (R2) | Privé, clés séparées | `backups/nightly/` (30 copies) et `backups/` (manuelles) |

### Liens signés

Un seul endroit : `lib/storage-signed-url.ts:27-29`, 60 minutes, utilisé pour chaque ligne de `app/admin/documents/page.tsx:24-29`, reçu par l'admin connecté, non journalisé (E7). Les pièces KYC et documents signés n'ont pas de lien : ils passent par une route protégée. L'espace vendeur utilise un jeton personnel, dont seule l'empreinte est gardée, et ne donne accès à aucun fichier.

### Écritures

| Écriture | Garde admin | Type réel vérifié | Taille | Nom non devinable | Chiffré | GPS retiré |
|---|---|---|---|---|---|---|
| Documents admin | oui | oui, sauf Word/Excel (E29) | 20 Mo | oui | NON (E6) | NON (E28) |
| Pièces KYC, documents signés | oui | oui | 10 Mo | oui | oui | sans objet, chiffré |
| Extrait RBE | oui | oui | limite des documents signés | oui | oui | sans objet, chiffré |
| Photos des biens, des communes, du blog | oui | oui | 20 Mo | oui (horodatage et partie au hasard) | public voulu | oui |
| Vidéos | oui | oui | 50 Mo (E33) | oui | public voulu | NON (E14) |

Aucun écrasement (`upsert: false`), sauf la photo améliorée, qui remplace volontairement sa propre version.

### Suppressions

- Bon : pour `documents`, le fichier part avant la ligne, et la ligne reste si l'effacement échoue.
- Mauvais : pièces KYC (E9, E10, E11), biens et photos (E12, E13), vidéos (E33), blog et communes (E26, E27), off-market (E36).

### Sauvegardes

- Tables : la liste vient de la base elle-même. Aucune table du schéma public n'est donc oubliée, même les plus récentes (SQL 62 à 74). Manquent : `auth.users`, types, fonctions, déclencheurs, vues, droits, buckets et règles du stockage.
- Chiffrement : AES-256-GCM avant l'envoi. Seuls les nombres de lignes sont en clair.
- Rotation : 30 copies (E21, E22). Fichiers : non inclus (E2). Restauration : non faisable en l'état (E3).
- Copie KYC : 24 tables et cinq colonnes de fichiers. Les demandes, imports, fusions et l'historique du CRM n'y sont pas ; seuls l'historique, les fusions et les doublons sont annoncés comme exclus dans le commentaire.

### En-têtes des téléchargements

- Pièces KYC, documents signés, modèles, exports Excel et PDF : `attachment`, `private, no-store`. `nosniff` est posé sur tout le site (next.config.ts:39).
- Documents d'affaire : affichage dans le navigateur seulement en mode « voir ».
- Module Documents : servi directement par Supabase, donc sans aucun de ces en-têtes.

### Vérifié et bon

- Pièces KYC : garde, type par contenu, taille, chiffrement lié au chemin, journal écrit avant l'action et refus si le journal est indisponible.
- Exports des contacts et des registres : triple vérification, journal, POST seulement.
- Clé des sauvegardes et clé KYC distinctes, contrôlées sans jamais être affichées. Fiche piège exclue de la copie KYC.
- Restauration en production : phrase à taper.
- `.vercelignore` exclut docs, scripts, SQL, sauvegardes et `.env`.

### À vérifier sur la vraie base ou par Julien

- La règle `documents_storage_public_read` existe-t-elle encore (E1), et `documents` est-il en `public = false` ? Lignes 5, 6 et 7 du résultat de `lecture-structure.sql`. À faire en premier.
- 02_bloc_A et 09_nettoyage ont-ils été lancés ? `offmarket-photos` est-il vide ?
- Le bucket R2 des sauvegardes est-il fermé au public et en Europe ? Les anciens fichiers `.sql.gz` en clair sont-ils effacés (docs/sauvegarde.md:138-140 et 155-176) ?
- Y a-t-il des mandats ou pièces KYC dans `documents` aujourd'hui ? S'il y en a et que la règle E1 est active, évaluer si une violation de données doit être notée au registre.
- Exports des demandes, mandats et estimations : sans code à 6 chiffres ni Passkey de nouveau, contrairement aux contacts (à trancher avec le domaine C).

### Refus et commandes hors règle

Aucun refus. Aucune commande interdite : terminal utilisé seulement pour `git ls-files` et `git commit`. Aucun script lancé.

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
| J22 | IMPORTANT | app/[locale]/services/simulateurs/financement/page.tsx:46-55 | Titre et introduction en français sur les pages anglaise et allemande. Le texte dit aussi « selon le pays » alors que le simulateur ne couvre que le Luxembourg. | Texte écrit en dur dans la page, qui est au sitemap (lib/sitemaps.ts:55) et liée depuis le pied de page. | Passer par next-intl dans les 3 langues et corriger la phrase. |
| J23 | IMPORTANT | components/property/AcquisitionSimulator.tsx:268, 403, 426, 443-446, 509 ; lib/acquisition/countries/luxembourg.ts:54-108 ; lib/acquisition/country-rules.ts:64-74 | Sur chaque fiche anglaise ou allemande, le détail des frais d'achat est en français (libellés, notes, avertissements). | « Droits d'enregistrement (6 %) », « Frais de notaire », « Note importante » sont écrits en dur dans le calcul, qui ne reçoit pas la langue. Prix formatés avec `'fr'`. | Rendre des clés et des nombres, traduire à l'affichage. |
| J24 | IMPORTANT | components/property/AcquisitionSimulator.tsx:259, 293, 441, 469 | En mode jour, des textes du simulateur, dont le total des frais, sont presque illisibles. | Couleur cuivre posée en style direct : 1,6:1 sur fond crème (minimum 4,5:1). La règle qui remplace le cuivre en mode jour (app/globals.css:822-828) ne vise que les classes. | Utiliser la classe `text-gold-text`. |
| J25 | IMPORTANT | components/effects/FadeInOutSection.tsx:42-49 ; app/[locale]/page.tsx:99-135 | Accueil : une section plus haute que l'écran ne devient jamais tout à fait opaque. Son texte reste pâle, surtout sur téléphone. | Opacité = 0,3 + part visible x 0,7. Si l'écran ne montre que la moitié de la section, l'opacité est de 0,65 ; le texte secondaire (4,77:1 à pleine opacité) passe sous 4,5:1. | Opacité pleine dès que la section occupe l'écran, ou retirer l'effet. |
| J26 | IMPORTANT | components/forms/NDAForm.tsx:107-109, 209-213 ; components/forms/WaitlistForm.tsx:81-88, 193-197 | Après un premier échec, tout nouvel essai est refusé : le visiteur doit recharger la page. | Le jeton anti-robot ne sert qu'une fois et n'est pas renouvelé. ContactForm.tsx:150-161 le fait bien. | Même renouvellement que ContactForm. |
| J27 | IMPORTANT | lib/legal/rgpd.ts:75-80, 177-184, 272-276 ; app/api/lead/route.ts:172-205 ; lib/apimo/push-lead.ts:65-80 | Apimo n'est pas cité dans la politique RGPD, alors qu'il reçoit le nom, l'e-mail, le téléphone et le message des demandes sur un bien Apimo. | Liste des destinataires : Supabase, Vercel, Cloudflare, IONOS, Anthropic seulement. | Ajouter Apimo dans les 3 langues, ou arrêter cet envoi. Décision et texte de Julien. |
| J28 | IMPORTANT | components/property/fiche/FicheLocationMap.tsx:70-74 | La carte d'une fiche envoie l'adresse IP du visiteur et la page consultée à OpenStreetMap, sans accord et sans que la politique RGPD le dise. | Les images de carte viennent de `tile.openstreetmap.org`, chargées dès l'affichage (panneaux ouverts par défaut, FicheAccordion.tsx:23-26). | Charger la carte au clic avec une phrase d'information, et citer OpenStreetMap. |
| J29 | IMPORTANT | lib/legal/rgpd.ts:63, 171, 263 ; lib/pilotage/config.ts:73-92 | La politique promet 3 ans de conservation pour les demandes, mais rien ne les efface ni ne prévient. | `leads` et les autres tables de demandes sont absentes des règles de purge (voir A9). | Traiter avec A9. |
| J30 | IMPORTANT | components/simulators/BorrowingCapacitySimulator.tsx:92-100 ; app/api/track/route.ts | Les revenus, charges et apport saisis dans le simulateur sont gardés 13 mois avec l'identifiant du visiteur, au titre des « statistiques ». Rien ne le dit au visiteur. | `track("emprunt_simulate", ...)` ; la politique RGPD (section 2) ne parle de données patrimoniales que « sur sollicitation explicite ». | Ne plus envoyer les montants, ou seulement des tranches. |
| J31 | MINEUR | app/[locale]/off-market/arcova/page.tsx:57 ; app/[locale]/biens/[slug]/page.tsx:179, 357-359, 591 ; lib/taxonomy/property-types.ts:318-374 ; app/[locale]/qui-sommes-nous/page.tsx:100 ; app/[locale]/villes/[ville]/page.tsx:212, 380 | Restes de français ou d'anglais au milieu des autres langues. | « Retour à Off-Market », « / mois », message prérempli et type de vente en français dans les 3 langues ; « Real Estate Director » sur la page française ; codes pays bruts « FR », « DE ». | Clés next-intl. |
| J32 | MINEUR | components/property/FavoriteHeart.tsx:36 ; components/property/fiche/FicheLocationMap.tsx:125 ; components/home/FeaturedCarousel.tsx:355, 499 ; components/layout/LanguageSwitcher.tsx:124 | Textes lus par les lecteurs d'écran dans une seule langue. | « Ajouter aux favoris », « Carte : », « Bien N » en français partout ; « Language » en anglais partout. | Clés next-intl. |
| J33 | MINEUR | app/[locale]/mentions-acquisition/page.tsx:108-119 | Numéros RCS, TVA et d'autorisation publiés hors des mentions légales, contre la règle du projet. | AGENTS.md : uniquement dans legal/mentions-legales et lib/legal. | Remplacer par un lien vers les mentions légales. |
| J34 | IMPORTANT | app/[locale]/preferences-email/[token]/page.tsx:49 ; app/[locale]/garder-contact/[jeton]/page.tsx:34 ; components/email/EmailPreferencesForm.tsx:46, 50 ; components/email/ChoixContactForm.tsx:42 | En mode nuit, le bouton « Se désinscrire de tout » et les messages d'erreur sont presque illisibles. | `text-red-800` et `text-red-700` sur fond sapin : environ 1,7:1 et 2:1. | Couleur d'erreur propre à chaque mode, à 4,5:1 au moins. |
| J35 | MINEUR | components/simulators/BorrowingCapacitySimulator.tsx:103-110 ; components/simulators/FinancingSimulator.tsx:296 | Vert, rouge et ambre foncés peu lisibles en mode nuit. | `text-emerald-700`, `text-red-700`, `text-amber-700` sur sapin, sans variante nuit. | Variables de la palette. |
| J36 | MINEUR | components/home/SearchBar.tsx:198 ; components/property/AcquisitionSimulator.tsx:508 ; components/simulators/SimulatorTabs.tsx:242 ; components/ui/PhoneInput.tsx | Emojis dans l'interface, contre la règle du projet. | Étoiles, panneau d'alerte et drapeaux. | Icônes SVG ou texte. |
| J37 | MINEUR | components/home/FeaturedCarousel.tsx:308 | Le carrousel défile seul toutes les 4 secondes sur téléphone, sans bouton pause et sans respecter « réduire les animations ». Points de 8 px difficiles à toucher. | Aucun test de mouvement réduit à cet endroit. | Arrêter le défilement automatique, ou bouton pause ; zones de 24 px au moins. |
| J38 | MINEUR | app/[locale]/off-market/arcova/page.tsx:52 ; app/[locale]/villes/[ville]/page.tsx:202 | Deux balises `main` l'une dans l'autre. | Le gabarit en pose déjà une (app/[locale]/layout.tsx:248). | Remplacer par `div`. |
| J39 | MINEUR | components/layout/LanguageSwitcher.tsx:50-64, 78-88 | Changer de langue efface les filtres de recherche. Le menu fermé reste atteignable au clavier. | L'adresse est reconstruite sans ses paramètres ; menu caché par `opacity-0` seulement. | Garder les paramètres ; `inert` quand il est fermé. |
| J40 | MINEUR | components/forms/ContactForm.tsx:171-175, 273-277 ; NDAForm.tsx:215-225 ; WaitlistForm.tsx:199-203 ; components/home/SearchBar.tsx:203 | Erreurs et confirmations non annoncées aux lecteurs d'écran ; champs sans remplissage automatique ; bouton grisé sans dire qu'il faut cocher l'accord. | Pas de `role="alert"` ou `status`, pas de `autoComplete`. | Les ajouter, avec une phrase d'explication. |
| J41 | MINEUR | components/simulators/SimulatorTabs.tsx:32-47 ; components/home/SearchBar.tsx:212-232 | L'onglet choisi n'est indiqué que par la couleur. | Ni `aria-pressed` ni `aria-selected`. | Ajouter l'état. |
| J42 | MINEUR | components/chatbot/ChatbotPanel.tsx:211-215, 390-400, 417 | Fenêtre d'Eléna : reste atteignable au clavier une fois fermée, pas de fermeture par Échap, champ sans nom, réponses non annoncées, avertissement trop pâle. | Cachée par `opacity-0` seulement ; `placeholder` seul ; `opacity-70` sur un texte déjà à 4,77:1. | `inert`, `role="dialog"`, `aria-label`, `aria-live`, pleine opacité. |
| J43 | MINEUR | app/[locale]/services/louer/page.tsx:27-28 ; lib/intent-pages.ts:72 | Les liens `/contact?subject=...` ne préremplissent rien. | ContactForm ne lit pas ce paramètre. | Le lire dans une liste fermée de sujets. |
| J44 | MINEUR | app/api/lead/route.ts:95-96, 121-124 | L'accord RGPD n'est pas exigé par le serveur (vérifié dans le navigateur seulement). Un téléphone jugé faux est effacé sans prévenir le visiteur. | Lecture de la route. À traiter avec A14 et le domaine F. | Refuser sans accord ; signaler le champ. |
| J45 | MINEUR | app/[locale]/services/rendement-locatif/page.tsx ; lib/sitemaps.ts:57 | Une page « bientôt disponible » est proposée à Google, alors que le simulateur de rendement existe déjà ailleurs. | SimulatorTabs contient YieldSim. | Y placer ce simulateur, ou retirer la page du sitemap et la passer en noindex. |
| J46 | MINEUR | components/simulators/SimulatorTabs.tsx:287, 292 ; components/simulators/BorrowingCapacitySimulator.tsx:33 | Deux simulateurs donnent des résultats différents pour la même personne. | Endettement maximal de 35 % dans l'un et 40 % dans l'autre ; frais de 7 % au lieu de 8 %. | Une seule source de valeurs. Taux à fixer par Julien. |
| J47 | MINEUR | app/[locale]/preferences-email/[token]/page.tsx:27-31 | Si la base ne répond pas, la page de désinscription dit « lien invalide ». | L'erreur et l'absence de résultat sont traitées pareil. | Message « réessayez plus tard ». |
| J48 | MINEUR | components/property/PropertyVideo.tsx:136-174 ; components/property/PropertyLightbox.tsx:177-201 ; components/property/PropertyGallery.tsx:96-103 | Vidéo et photos en plein écran : le clavier peut sortir vers la page cachée. La fenêtre vidéo n'est pas annoncée. Une vidéo avec commandes est placée dans un bouton. | Pas de `role="dialog"` ni de focus dans PropertyVideo ; aucun piège à focus dans PropertyLightbox. | Élément `dialog` natif ; sortir la vidéo du bouton. |
| J49 | MINEUR | components/property/fiche/FicheAccordion.tsx:77, 126-139 | Un panneau refermé garde ses liens atteignables au clavier, alors qu'il est annoncé comme caché. | `aria-hidden` et hauteur zéro, sans `inert`. | Ajouter `inert`. |
| J50 | MINEUR | lib/legal/rgpd.ts:109, 202, 294 | Une copie de pièce d'identité est demandée pour toute demande RGPD, même sans doute sur la personne. | Section 8 dans les 3 langues ; l'article 12.6 du RGPD ne le prévoit qu'en cas de doute raisonnable. | « En cas de doute sur votre identité ». Texte à valider. |

<!-- PARTIE J SUITE -->
