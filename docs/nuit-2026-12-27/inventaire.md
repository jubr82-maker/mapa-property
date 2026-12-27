# Inventaire avant travaux, nuit du 27 au 28 décembre 2026

Branche nuit-2026-12-27-admin. Lecture du code seulement : aucune base, aucun réseau, aucun fichier de secrets.

## Ce qui existe déjà

| Sujet | Où | État |
|---|---|---|
| Estimateur public | `app/[locale]/services/estimer/page.tsx`, `components/forms/EstimateQuestionnaire.tsx`, `estimate-questionnaire-logic.ts` | Une question par écran, 3 types de biens, affiche une fourchette de prix tout de suite |
| Calcul et enregistrement | `app/api/estimate/route.ts`, `lib/estimation/engine.ts` | Limite de fréquence, Turnstile, moteur calibré, enregistrement chiffré ; garde aussi une empreinte d'adresse IP (à arrêter) |
| Demandes dans l'admin | `/admin/estimations`, `/admin/estimations/[id]`, `parcours`, `prix-annonces` | Liste, fiche, 6 méthodes, statuts, notes |
| Tables | `estimation_requests`, `observatoire_prix_annonces` et `vendeurs_suivi` (SQL 65) | Conservées |
| PDF « avis de valeur » | `lib/estimation/value-opinion-pdf.ts`, `value-opinion-generate.ts` | fr, en, de ; pas de version lb |
| Prix officiels appartements | `lib/data/observatoire-appartements-affines.ts`, `observatoire-appartements.ts` | Prix de vente enregistrés, licence CC0, source et période connues |
| Prix maisons | `lib/data/luxembourg-prices.ts` | Prix ANNONCÉS seulement, aucun prix de vente officiel par commune |
| Prix des terrains | `lib/estimation/land-zones.ts` | Par zone, Rapport n° 26 |
| Indice officiel des prix | aucun | Emplacement à prévoir |
| E-mails clients | `lib/email/layout.ts`, `modeles-clients.ts`, `modeles-emails.json`, `/admin/emails` | 17 modèles, 4 langues dont lb, versions Personnel et Général |
| Signature | `signatureHtml` et `signatureTexte` dans `lib/email/layout.ts` | Déjà en tableau ; tiret long dans la ligne de l'agence, gris trop clairs |
| Envoi d'e-mails | `lib/email/smtp.ts` | SMTP IONOS par nodemailer, journal masqué |
| Réseaux sociaux | `lib/reseaux/*`, `/admin/reseaux`, table `reseaux_publications` (SQL 66) | Publications, images automatiques, liens à paramètres de campagne |
| Tableau de bord | `app/admin/page.tsx`, `lib/pilotage/dashboard.ts` | Alertes, points à traiter, dépenses |
| Pastilles et voyant | `lib/admin/pending-counts.ts`, `lib/admin/menu-securite.ts` | Comptes seulement |
| Chiffrement des champs | `lib/security/formulaires-crypto.ts`, `field-crypto.ts`, `lib/lead-insert.ts` | AES-256-GCM, nom, e-mail, téléphone, adresse du bien |
| Coordonnées publiques | `SIGNATURE` (`lib/email/layout.ts`), `lib/legal/ligne-legale.ts` | Reprises telles quelles |
| Photo et logos | `public/email/julien-brebion.png`, `logo-mapa-email.png`, `embleme-mapa.png`, `public/logos/` | Reprises telles quelles |
| Captures | `scripts/captures-2b/construire.tsx` et `capturer.mjs` | Données fictives, sans serveur |

## Phase par phase

### A. Estimation et avis de valeur
- Réutilisé : questionnaire, route, chiffrement, limite de fréquence, Turnstile, fiche de demande, PDF d'avis de valeur, prix officiels, lecture CSV et XLSX (exceljs), envoi SMTP.
- Ajouté : deux types de biens, nouvelles questions, langue de réponse, deux accords séparés et datés, champ piège, écran de confirmation sans prix, e-mail unique avec PDF « Le repère de votre commune », avis ligne par ligne, réglages des prix avec historique, propositions d'apprentissage, import des prix officiels.
- Limite : les fichiers .xls anciens ne sont pas lisibles avec les bibliothèques installées. Le fichier est à enregistrer en .xlsx.

### B. Aujourd'hui
- Réutilisé : pastilles, voyant, chargement du tableau de bord, publications du jour.
- Ajouté : salutation, tuiles, liste à faire, tâches manuelles, état coché. L'ancien contenu reste sous la liste.

### C. Signature et Outlook
- Réutilisé : la signature actuelle, les modèles, nodemailer (construction du message), imapflow (déjà installé).
- Ajouté : trois corrections, page de réglages avec aperçu, dépôt de brouillon éteint par défaut, copie mise en forme.

### D. Quiz et publications
- Réutilisé : `lib/reseaux/image.tsx` (polices, logos, tailles), `next/og`.
- Ajouté : table des quiz, écran de création, images, page publique, textes à copier, calendrier de la semaine.

### E. Liens suivis
- Réutilisé : paramètres de campagne et attribution déjà gardés avec la demande.
- Ajouté : adresse courte `/l/[code]`, compteur sans donnée personnelle, page « Réseaux et leads ».

## Numéros SQL
Le dernier fichier est `69_menu_admin.sql`. Les nouveaux commencent à 70. Tant qu'ils ne sont pas lancés, les écrans le disent et rien ne casse.
