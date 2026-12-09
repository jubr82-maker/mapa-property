# Chantier 2A : inventaire avant travaux (lecture seule, 9 décembre 2026)

Ce document décrit ce qui existe avant le chantier 2A. Rien n'a été modifié
pour l'écrire. « (PD) » signale une donnée personnelle.

Remarque générale : les fichiers SQL 01 à 22 sont dans
`supabase/manual/execution/`, les fichiers 23 à 48b dans `supabase/sql/`.
Plusieurs tables anciennes (leads, properties, property_images, reviews,
properties_offmarket, estimations) ont été créées à la main pour l'ancien
site : le dépôt ne contient pas leur création, seulement leurs ajouts.

## 1. Tables liées aux personnes et aux biens

| Table | Ce qu'elle contient | Données personnelles | Référence unique | Règles d'accès (RLS) |
|---|---|---|---|---|
| `leads` | demandes du site, liste d'attente (`type = 'waitlist'`) | email, first_name, last_name, name, phone, message, city (PD). phone et message chiffrés si la clé existe (`lib/security/lead-crypto.ts`) | non (`property_ref` = bien visé) | tout pour `is_mapa_admin()` ; ajout public borné `leads_insert_borne` ; lecture publique retirée |
| `estimation_requests` | demandes d'estimation | contact_email, contact_phone, contact_name, first_name, last_name, message (PD) | non | lecture et mise à jour `is_mapa_admin()` ; rien pour le public |
| `mandats` | mandats (vente, recherche, location) | client_name, client_email, client_phone, client_city, notes (PD) ; bien_adresse | non | tout pour `is_mapa_admin()` |
| `properties` | biens publiés et archivés | aucune connue | **non** : identifiant `uuid`, `apimo_id` (numéro Apimo), `slug` | tout pour `is_mapa_admin()` ; lecture publique (règle créée hors dépôt) |
| `property_images` | photos des biens | non | non | idem `properties` |
| `properties_offmarket` | biens hors marché | `city_real` sensible | **oui** : `reference` unique | `is_mapa_admin()` ; le public lit une vue |
| `offmarket_requests` | demandes sur un bien hors marché | prenom, nom, email, telephone (PD) | non | `is_mapa_admin()` |
| `property_searches` | recherches en cours publiées | non | **oui** : `R-AAAA-NNN` | lecture publique filtrée ; tout pour `is_mapa_admin()` |
| `property_search_private` | partie privée des recherches | client_name, client_email, client_phone, current_address (PD) | non | `is_mapa_admin()` |
| `mapa_historical_sales` | ventes réalisées | adresse du bien seulement, aucun acheteur ni vendeur | non | `is_mapa_admin()` |
| `arcova_waitlist` | liste d'attente ARCOVA | email, full_name, source_ip (PD) | non | `is_mapa_admin()` ; ajout public borné |
| `reviews` | avis clients | name (PD) | non | `is_mapa_admin()` ; lecture publique hors dépôt |

Autres tables avec des données personnelles : `nda_requests`,
`mandate_requests` et `mandates_requests`, dont le SQL 45 recommande la
suppression ; `chatbot_logs`, `email_preferences`, `admin_auth_log`,
`admin_connections` ; anciennes copies `*_backup_20261002`, que le
SQL 48b supprime.

**Fonction `public.is_mapa_admin()`**
- Version en service : `supabase/manual/execution/05_bloc_B.sql:65-73`.
- Ce qu'elle vérifie : l'adresse du compte est `admin@mapagroup.org` ou
  `j.brebion@mapagroup.org`, ET la session a la double authentification
  (`aal2`).
- Aucune fonction ne lit encore l'adresse du jeton pour un autre usage.

## 2. Conformité et KYC déjà présents

- **Base de données** : aucune table, colonne ni fonction de conformité ou
  de KYC. Le mot « Verifex » n'apparaît nulle part dans le projet : aucune
  fonction ni intégration Verifex n'existe.
- **Ce qui existe** :
  - `lib/security/field-crypto.ts`, le chiffrement des champs, prévu
    « pour les futures fiches KYC », mais utilisé seulement pour les leads ;
  - une catégorie « kyc » dans la table `documents`, en texte libre ;
  - les 9 modèles papier de `docs/conformite/modeles/` ;
  - une ligne de conservation de 5 ans dans
    `docs/securite/registre-traitements.md`.
- **Rien n'est en service.**
- **Point de vigilance trouvé** : la règle de stockage
  `documents_storage_public_read` du bucket `documents` n'est pas limitée
  à un rôle. Aucune pièce de conformité ne doit donc être déposée dans ce
  bucket. Le chantier 2A prévoit un bucket séparé, privé, nommé
  `conformite`.

## 3. Briques existantes réutilisées

### Chiffrement des champs : `lib/security/field-crypto.ts`
- Chiffrement AES-256-GCM, avec la clé `FIELD_ENCRYPTION_KEY`
  (32 octets).
- Vecteur aléatoire, et contexte facultatif lié au texte chiffré.
- Format stocké : `f1:` suivi du texte chiffré.
- Sans clé, le chiffrement lève une erreur.

### Envoi des mails : `lib/email/smtp.ts`
- Envoi par le serveur SMTP IONOS, avec une nouvelle tentative si le
  premier essai échoue.
- Limite d'envois par heure.
- Journal `email_log`, avec l'adresse masquée.
- Ne lève jamais d'erreur : renvoie `{ ok, error }`.
- En préversion, envoi seulement aux adresses internes.
- Aucune pièce jointe aujourd'hui : le chantier ajoute un champ
  `attachments` facultatif, sans rien changer aux envois existants.

### Connexion des administrateurs
- **Gardes** : `lib/admin/require-admin.ts`, avec `requireAdmin`,
  `requireAdminRoute` et `assertAdminAction`. Elles exigent un compte de la
  liste `lib/admin/admin-emails.ts` et une session `aal2`.
- **Code à 6 chiffres** : géré par Supabase (`auth.mfa`).
- **Passkeys** : `app/admin/passkey-actions.ts`, avec `supabase.auth.passkey`.
- **Méthodes de connexion utilisées** : le jeton signé par Supabase les
  contient (revendication `amr`, une date par méthode). Elles sont déjà
  lues dans `lib/admin/idle.ts`.

### Exports : `lib/admin/exports/`
- `excel.ts` produit les classeurs avec exceljs, en écriture seule.
- `pdf.ts` produit les PDF avec pdfkit.
- `theme.ts` contient les couleurs, et `http.ts` les réponses de
  téléchargement.

### Apimo : `lib/apimo/`
- Client en veille, sans clé.
- Aucune donnée client n'y passe aujourd'hui.

## 4. Envois de données vers une IA

Tous les appels passent par `lib/claude/client.ts`
(`callClaudeMessages`). Il n'y a plus d'appel à Mistral.

| Endroit | Ce qui est envoyé aujourd'hui | Protection existante |
|---|---|---|
| Elena, le chatbot (`app/api/chatbot/route.ts` vers `lib/elena/claude-answer.ts`) | question et historique du visiteur ; biens publiés (titre, type, lieu, prix affiché, surface, chambres, lien) ; FAQ et pages publiques | texte du visiteur masqué par `maskPii` (email, téléphone, adresse, IBAN, nom) |
| Recherche intelligente (`lib/search/claude-fallback.ts`) | phrase de recherche du visiteur | `maskPii` |
| Traduction d'une annonce (`app/admin/properties/claude-actions.ts` vers `lib/claude/translate-listing.ts`) | titre, description et accroche du bien | aucune donnée client par construction |
| Traduction automatique, biens et hors marché (`lib/claude/translate-fields.ts`, appelée par `app/admin/offmarket/actions.ts` et `app/admin/properties/actions.ts`) | champs texte de l'annonce (titre, description, accroche, points forts) | idem |
| Import d'une annonce (`app/admin/properties/import-actions.ts`) | texte collé de l'annonce | idem |

Aucune donnée du CRM ni de la conformité n'est envoyée aujourd'hui, car
ces tables n'existent pas encore.

## 5. Modèles de référence (docs/conformite/modeles)

| Modèle | Contenu |
|---|---|
| 01 | questionnaire personne physique |
| 02 | questionnaire société, et liste des documents à fournir |
| 03 | notice données personnelles |
| 04 | dossier de conformité, parties A à H, avec les 8 signaux de la partie F |
| 05 | checklist du dossier |
| 06 | alerte interne |
| 07 | politique anti-blanchiment |
| 08 | évaluation des risques |

Ces modèles sont la référence de contenu du chantier.

**Absent du projet** : le fichier 09 de Julien, qui donne les colonnes des
registres. Les colonnes des registres sont donc déduites des modèles 04 à
07 et sont à comparer avec le fichier 09 (voir le bilan).
