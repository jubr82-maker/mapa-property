# Contrôle neutre, domaines B (IA) et C (accès)

Contrôle fait par lecture du code actuel. Aucun essai n'a été lancé : les phrases d'exemple ont été suivies à la main dans les règles du code. Elles sont inventées.

## 1. Compte

50 défauts : 1 bloquant, 22 importants, 27 mineurs.

| Verdict | Bloquant | Important | Mineur | Total |
|---|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 0 | 17 | 26 | 43 |
| CORRIGÉ, SANS CONTRÔLE | 0 | 0 | 0 | 0 |
| PRÉPARÉ POUR JULIEN | 0 | 2 | 0 | 2 |
| RESTANT | 0 | 1 | 0 | 1 |
| DOUBLON | 0 | 1 | 1 | 2 |
| NON CONFORME | 1 | 1 | 0 | 2 |

« Prouvé » veut dire ici : le code est lu et la faute n'y est plus. Quand le contrôle automatique n'a pas été lu, le tableau le dit. Défauts nouveaux : 5 (2 importants, 3 mineurs).

## 2. Tableau

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| B1 | BLOQUANT | NON CONFORME | Exemples de l'inventaire corrigés (lib/ia/barrieres.ts:427, lib/ia/nettoyage.ts:248, 430, 526). Des fixes de 6 chiffres passent encore : voir partie 3 |
| B2 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/barrieres.ts:109-176. Reste des formules rares : N5 |
| B3 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/barrieres.ts:46-88 |
| B4 | IMPORTANT | CORRIGÉ ET PROUVÉ | Exemples corrigés, lib/ia/barrieres.ts:384-417. Autre trou : N2 |
| B5 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/nettoyage.ts:185-199 |
| B6 | IMPORTANT | CORRIGÉ ET PROUVÉ | Exemples corrigés, lib/ia/telephones.ts:311, lib/ia/nombres-lettres.ts. Écritures proches qui passent : voir B1 |
| B7 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/contacts-base.ts:63-77 ; scripts/test-audit-3-contacts.mts:48-82. Réserve : N3 |
| B8 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/contacts-base.ts:156 ; même contrôle, l.93-123 |
| B9 | MINEUR | CORRIGÉ ET PROUVÉ | Tri : lib/ia/contacts-base.ts:138, contrôle l.124-141. La mémoire de 5 minutes reste ; je n'ai pas vu d'appel qui la vide à la création d'un contact |
| B10 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/passerelle.ts:134-182 |
| B11 | IMPORTANT | CORRIGÉ ET PROUVÉ | components/admin/OffmarketForm.tsx:606-641 ; app/admin/offmarket/actions.ts:171-199, 399-407. Contrôle non lu |
| B12 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/chatbot/route.ts:123 ; lib/elena/unanswered.ts:12-19. Contrôle non lu. Anciennes lignes : SQL 83, Julien |
| B13 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/elena-questions/page.tsx:41 ; app/admin/faq/new/page.tsx:19-32. Contrôle non lu |
| B14 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/consent/mesure.ts:12-36 ; components/consent/ConsentGatedAnalytics.tsx:144-153 ; app/api/track/route.ts:82-99. Contrôle non lu |
| B15 | IMPORTANT | PRÉPARÉ POUR JULIEN | docs/audit-20261228/textes-a-valider.md, 3 langues |
| B16 | IMPORTANT | PRÉPARÉ POUR JULIEN | Même fichier. Il manque les services de notification, demandés par B16 : à ajouter avant de valider |
| B17 | IMPORTANT | DOUBLON DE B1 | lib/legal/rgpd.ts:70. La promesse ne sera vraie qu'après B1 |
| B18 | MINEUR | CORRIGÉ ET PROUVÉ | components/property/fiche/FicheLocationMapLoader.tsx:35-49, carte au clic |
| B19 | MINEUR | CORRIGÉ ET PROUVÉ | lib/ia/barrieres.ts:253-315 |
| B20 | MINEUR | CORRIGÉ ET PROUVÉ | lib/ia/passerelle.ts:102-112, 282 |
| B21 | MINEUR | CORRIGÉ ET PROUVÉ | lib/elena/limits.ts:26-31 ; app/api/search-ia/route.ts:34 ; lib/claude/record.ts:44-57 |
| B22 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/contournements.ts ; scripts/test-passerelle-ia.mts:69-122 |
| B23 | MINEUR | DOUBLON DE B7 | Le nom du vendeur est couvert par la liste des contacts. L'adresse exacte du bien ne l'est que par les règles d'adresse (N2) |
| B24 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/seo/test-legacy.mts:12-25 lu ; test-rendu-build.mjs lu en partie ; test-host-redirect.mts pris dans l'état |
| B25 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/security/adresse-purge.mjs:4-14 ; scripts/purge-offmarket-isr.mjs:27-34 |
| B26 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/clear-contacts-from-descriptions.mjs:5-6, script retiré |
| C1 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/admin/signed-cookies.ts:12-30 ; proxy.ts:143-146, 185 ; lib/admin/idle.ts:86-105 ; scripts/test-audit-6-connexion.mts:81-119 |
| C2 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/passkey-actions.ts:68-81, 159 ; même contrôle, l.120-130 |
| C3 | IMPORTANT | CORRIGÉ ET PROUVÉ | scripts/test-etape1-portes.mts:209-285 |
| C4 | IMPORTANT | CORRIGÉ ET PROUVÉ | scripts/security/gardes.mjs:53-85 ; audit-inventory.mjs:560-561 ; scripts/test-audit-6-gardes.mts:28-47 |
| C5 | IMPORTANT | CORRIGÉ ET PROUVÉ | scripts/test-etape1-portes.mts:76-115 |
| C6 | IMPORTANT | RESTANT | app/api/admin/exports/leads/route.ts:63-65, toujours un simple GET. Accord de Julien et essai réel de la Passkey |
| C7 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/security/gardes.mjs:92-120 ; scripts/test-audit-6-gardes.mts:48-74 |
| C8 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/test-etape1-portes.mts:124-130 |
| C9 | MINEUR | CORRIGÉ ET PROUVÉ | Le fichier app/api/admin/performance/bundle/route.ts.disabled n'existe plus |
| C10 | MINEUR | CORRIGÉ ET PROUVÉ | app/api/garder-contact/route.ts:22 ; cms/content/route.ts:52 ; ventes-realisees/[id]/route.ts:29 ; scripts/test-etape1-portes.mts:392-395 |
| C11 | MINEUR | CORRIGÉ ET PROUVÉ | ventes-realisees/[id]/route.ts:54, 92, 117 ; lib/vendeur/gestion.ts:23. conformité, mandats et documents : pris dans l'état |
| C12 | MINEUR | CORRIGÉ ET PROUVÉ | app/l/[code]/route.ts:16-19. Contrôle non lu |
| C13 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/reviews/actions.ts:63, 85, 105 ; cms/content/route.ts:101 ; ventes-realisees/[id]/route.ts:18. Le reste (quiz, blog, e-mails, photos, estimations) : pris dans l'état |
| C14 | MINEUR | CORRIGÉ ET PROUVÉ | lib/pilotage/audit.ts:76, 102-104 : sans journal, l'export s'arrête |
| C15 | MINEUR | CORRIGÉ ET PROUVÉ | lib/vendeur/gestion.ts:187 ; lib/conformite/ppe.ts:33-35 ; app/admin/affaires/actions.ts:39-44, 150-157 |
| C16 | MINEUR | CORRIGÉ ET PROUVÉ | lib/admin/property-media.ts:22-48. Son appel n'est pas lu |
| C17 | MINEUR | CORRIGÉ ET PROUVÉ | app/api/offmarket-request/route.ts:117 ; app/api/nda-offmarket/route.ts:95 |
| C18 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/conformite/alertes/_components/serveur.ts:371-372 |
| C19 | MINEUR | CORRIGÉ ET PROUVÉ | scripts/test-fuites.mjs:165-190 |
| C20 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/properties/actions.ts:755 |
| C21 | IMPORTANT | CORRIGÉ ET PROUVÉ | affaires/[ref]/envoi/page.tsx:39-41 ; partie/page.tsx:36-38 ; emails/envoi/[id]/page.tsx:53-54 ; lib/crm/affaires.ts:127-151 |
| C22 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/recherches/page.tsx:40-42 |
| C23 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/forgot-password/page.tsx:10-19 ; reset-password/page.tsx:44-46 |
| C24 | IMPORTANT | NON CONFORME | supabase/manual/80c_vue_publique_off_market.sql:108 : voir partie 3 |

## 3. Non conformes

### B1, BLOQUANT : des téléphones fixes de 6 chiffres partent encore vers l'IA

L'état dit qu'aucun téléphone ne part. Ce n'est pas vrai pour ces écritures :

- Annonce : « Pour visiter, appelez le 512 345 ».
- Annonce : « appelez le 512345-1 » (poste d'un standard).
- Annonce : « 2 6 1 2 3 4 ». Plus rare.
- Visiteur (Eléna, recherche) : « appelez-moi au 512-345 », « 512/345 », « rappelez-moi au 512 300 ».

Preuve :
- lib/ia/telephones.ts:280 exige 8 chiffres après « appelez ». Le seuil de 6 n'existe qu'après « tél ».
- lib/ia/telephones.ts:172-191 et 312 : la forme 3 + 3 n'est pas connue. Seuls 6 chiffres collés, ou 2 + 4, le sont. Un tiret suivi d'un chiffre fait sortir de la règle.
- lib/ia/nettoyage.ts:277 : chez un visiteur, seuls l'espace et le point sont acceptés entre les deux groupes. La ligne 279 laisse passer un numéro qui finit par 00.
- Le dernier filtre, `resteDouteux`, ne regarde qu'à partir de 8 chiffres.
- Le contrôle n'essaie les fixes de 6 chiffres qu'en 2 + 2 + 2.

Correction :
1. Après un mot d'appel (appelez, rappelez, joindre, call, anrufen), seuil à 6 chiffres, sauf si une unité ou un mot de prix suit.
2. Ajouter la forme 3 + 3, avec espace, point, tiret ou barre, et le poste « -1 » à la fin.
3. Pas d'exception « finit par 00 » après un mot d'appel.
4. Ajouter les phrases ci-dessus à scripts/test-audit-3-telephones.mts, et garder les prix (« 512 000 € ») parmi les textes permis.

### C24, IMPORTANT : la vue publique laisse encore lire l'ancien prix exact

Le SQL 80c dit : « un montant que la page n'affiche pas n'y est plus ». C'est faux dans un cas.

Preuve :
- 80c, l.108 : `price_display` est vidé seulement si le bien est « prix sur demande » (`price_on_demand` ou mode `on_demand`). En fourchette, en texte libre ou en mode `on_request`, il sort tel quel.
- app/admin/offmarket/actions.ts:388-391 met le prix exact dans `price_display`. À la modification, l.474-478, l'ancienne valeur est gardée, car le formulaire n'a pas de champ de ce nom (voir N1).
- Donc un bien créé en prix exact, puis passé en fourchette, garde son prix exact lisible par tout visiteur avec la clé publique, avant et après le 80c.
- scripts/test-audit-6-sql.mts:210-218 met un montant dans `price_display` mais ne vérifie pas cette colonne. Les l.219-229 fixent même son affichage comme attendu. La vérification du SQL (l.143-144) ne regarde que les biens masqués.

Correction :
1. 80c, l.108 : rendre `price_display` seulement si le prix n'est pas sur demande et si `price_mode = 'exact'`, ou si `price_mode` est vide. Sinon NULL.
2. Ajouter à la vérification du SQL une ligne : biens en fourchette, en texte libre ou `on_request` avec un chiffre dans `price_display`, attendu 0.
3. Ajouter ces cas à scripts/test-audit-6-sql.mts et corriger les l.219-229.
4. Corriger aussi N1, sinon la table garde l'ancien prix.

Ne pas lancer le 80c actuel en pensant que tout est fermé. Il améliore déjà le reste et se relance sans risque.

## 4. Défauts nouveaux

### N1, IMPORTANT : un ancien prix exact peut s'afficher sur le site

- Où : app/admin/offmarket/actions.ts:454-481 ; components/property/PropertyPrice.tsx:92-116.
- Preuve : à la modification, `price_display` et `price_label` sont calculés, puis remplacés par l'ancienne valeur (l.477-478). Ils manquent dans `ALWAYS_FROM_NAIVE`. PropertyPrice se sert de `price_display` en dernier recours.
- Conséquence : un bien créé en prix exact, puis passé en mode `on_request` par la liste, en texte libre, ou en fourchette sans les deux bornes, montre encore l'ancien prix au public. La case « Prix sur demande », elle, le cache bien.
- Correction : ajouter `price_display` et `price_label` à `ALWAYS_FROM_NAIVE` quand `price_mode` est dans le formulaire. Préparer pour Julien un SQL qui vide `price_display` des biens dont le mode n'est pas `exact`. Contrôle : passer un bien de exact à fourchette, puis à `on_request`, et vérifier que la colonne est vide.

### N2, IMPORTANT : l'adresse « Grand-Rue » passe dans une annonce

- Où : lib/ia/barrieres.ts:400-401, 409 ; lib/ia/nettoyage.ts:330, 333.
- Preuve : « 12, Grand-Rue, L-7520 Mersch », « Grand-Rue 12 » et « 12 Grand-Rue, Mersch » ne sont arrêtées par aucune règle. Les règles veulent un mot après « grand-rue », ou « rue » juste après le numéro. La règle qui connaît ce nom (nettoyage.ts:174) ne sert que pour les visiteurs.
- Conséquence : l'adresse exacte d'un bien part vers l'IA. Ce nom de rue est très courant au Luxembourg.
- Correction : ajouter à `ADRESSES_LIBRES` les formes numéro puis « grand-rue » (ou « grand rue »), et « grand-rue » puis numéro, avec ou sans « n° ». Ajouter les trois phrases au contrôle.

### N3, MINEUR : une colonne absente vide toute une liste de noms, sans alerte

- Où : lib/ia/contacts-base.ts:139 (sources l.63-77).
- Preuve : si une seule colonne demandée manque (42703, PGRST204) dans une table non indispensable, la liste de cette table est vide et l'envoi continue. Pour `arcova_waitlist`, le code demande `full_name`, `first_name` et `last_name` ensemble. Or supabase/migrations/20260510_night_run.sql:55-63 ne crée que `full_name`, et app/api/arcova-waitlist/route.ts:48-59 écrit les deux autres. Même risque pour `estimation_requests`.
- Limite : les colonnes réelles ne se lisent que dans la base. Si elles existent toutes, il n'y a pas de fuite aujourd'hui.
- Correction : si une colonne manque, relire la table colonne par colonne. Si aucune n'est lisible, refuser et alerter. Julien vérifie les colonnes avec la requête de lecture déjà prête.

### N4, MINEUR : abréviations et noms de lieux non reconnus dans une annonce

- Où : lib/ia/barrieres.ts:384-417.
- Preuve : « rte d'Arlon 12 », « bvd Royal 12 », « blvd Royal 12 », « 5 Beim Weiher » et « 5 Zum Wald » ne correspondent à aucune règle.
- Correction : ajouter rte, bvd, blvd, et le numéro devant « beim », « zum », « zur ».

### N5, MINEUR : un nom qui est aussi un mot courant passe après « succession »

- Où : lib/ia/barrieres.ts:109-123.
- Preuve : « succession », « héritiers », « veuve », « consorts », « indivision » et « Erbengemeinschaft » manquent dans la liste. « Succession Blanc » passe donc si le nom est aussi un mot courant.
- Correction : ajouter ces mots à la liste.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle n'a été lancé. Les phrases de B1, N2, N4 et N5 sont à écrire d'abord en essais, qui doivent échouer avant la correction.
- L'état de la vraie base : vue actuelle, contenu de `price_display`, colonnes des tables de noms, SQL déjà lancés.
- Les fichiers de différences (`diff-*.txt`) n'ont pas été lus : j'ai lu le code actuel directement.
- Les contrôles cités « non lu » dans le tableau.
- Pris en partie dans l'état des correcteurs : B24, C11, C13. L'appel de C16 n'est pas lu.
- Limite connue : une liste de nombres à virgules qui ne fait que monter (« 26, 27, 34, 56 »), sans mot qui annonce un numéro, n'est pas vue comme un téléphone.
- Aucune fuite trouvée pour les IBAN ni pour les e-mails déguisés.
- Aucun refus d'outil. Un écart à ma consigne : une commande de terminal vide (`true`) a été lancée par erreur. Elle n'a rien lu ni changé.
